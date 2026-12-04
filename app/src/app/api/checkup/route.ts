/**
 * POST /api/checkup
 * 공개 홈페이지 간이 진단. 로그인 없음.
 *
 * body: { url, email, company?, consent: true, marketingOptIn?, website? (honeypot) }
 * 응답: { summary, kind, saved }
 *
 * Supabase/CHECKUP_IP_SALT 누락 또는 테이블 오류(미리보기 배포 등)면 진단만 하고 저장하지 않음 → saved:false
 * (이때는 인스턴스 메모리 기준 요청 제한만 적용)
 *
 * - 요청 제한(Supabase 기준): 같은 접속지 1시간 5회, 같은 사이트 24시간 10회, 전체 24시간 300회
 * - 같은 사이트 24시간 내 결과가 있으면 재사용 (남의 사이트를 두드리는 도구로 쓰이지 않게)
 * - 자동 메일 없음. 강사가 확인 후 수동 발송.
 */
import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { checkupBodySchema, CHECKUP_CONSENT_VERSION } from "@/server/checkup/schema";
import { cacheHost, runCheckup } from "@/server/checkup/run";
import { canPersist, memoryRateLimit } from "@/server/checkup/limits";
import { buildSummary } from "@/server/checkup/summary";
import type { CheckupResult } from "@/server/checkup/rules";
import type { Json } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const preferredRegion = "icn1";
export const maxDuration = 30;

const HOUR = 3600_000;
const LIMIT_PER_IP_HOUR = 5;
const LIMIT_PER_HOST_DAY = 10;
const LIMIT_GLOBAL_DAY = 300;
const CHECK_BUDGET_MS = 20_000;

function clientIp(req: NextRequest): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || "unknown";
}

const rateLimited = () =>
  NextResponse.json(
    {
      error: "rate_limited",
      message: "지금은 신청이 많아 잠시 쉬고 있습니다. 조금 뒤에 다시 시도해 주세요.",
    },
    { status: 429 },
  );

async function runSafely(url: string, host: string): Promise<CheckupResult> {
  try {
    return await runCheckup(url, { budgetMs: CHECK_BUDGET_MS });
  } catch {
    return {
      kind: "unreachable",
      version: 1,
      checkedAt: new Date().toISOString(),
      url,
      host,
      reason: "network",
      status: null,
    };
  }
}

const respond = (result: CheckupResult, company: string | undefined, saved: boolean) =>
  NextResponse.json({ summary: buildSummary(result, company), kind: result.kind, saved });

export async function POST(req: NextRequest) {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const parsed = checkupBodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_input", details: parsed.error.flatten() },
      { status: 400 },
    );
  }
  const input = parsed.data;
  const host = cacheHost(input.url);
  const ip = clientIp(req);
  const salt = process.env.CHECKUP_IP_SALT ?? "";

  // ── degraded mode (e.g. Vercel preview): run the check, save nothing
  const degraded = async (why: string) => {
    console.warn(`[checkup] not saving request (${why}); running check without persistence`);
    if (!memoryRateLimit(`ip:${ip}`) || !memoryRateLimit(`host:${host}`)) return rateLimited();
    return respond(await runSafely(input.url, host), input.company, false);
  };
  if (
    !canPersist({
      supabaseConfigured: env.supabase.isConfigured,
      serviceRoleKey: env.supabase.serviceRoleKey,
      salt,
    })
  ) {
    return degraded("missing Supabase env or CHECKUP_IP_SALT");
  }

  const ipHash = createHash("sha256").update(salt + ip).digest("hex");
  const db = createAdminClient();
  const now = Date.now();
  const hourAgo = new Date(now - HOUR).toISOString();
  const dayAgo = new Date(now - 24 * HOUR).toISOString();

  // ── rate limits (DB-counted so they hold across serverless instances)
  const countSince = (col: "ip_hash" | "host" | null, val: string | null, since: string) => {
    let q = db.from("checkup_requests").select("id", { count: "exact", head: true }).gte("created_at", since);
    if (col && val) q = q.eq(col, val);
    return q;
  };
  const [byIp, byHost, global] = await Promise.all([
    countSince("ip_hash", ipHash, hourAgo),
    countSince("host", host, dayAgo),
    countSince(null, null, dayAgo),
  ]);
  const countErr = byIp.error ?? byHost.error ?? global.error;
  if (countErr) return degraded(`count query failed: ${countErr.message}`);
  if (
    (byIp.count ?? 0) >= LIMIT_PER_IP_HOUR ||
    (byHost.count ?? 0) >= LIMIT_PER_HOST_DAY ||
    (global.count ?? 0) >= LIMIT_GLOBAL_DAY
  ) {
    return rateLimited();
  }

  // ── insert first (result null) so concurrent bursts are counted by the limits above
  const { data: row, error: insErr } = await db
    .from("checkup_requests")
    .insert({
      url: input.url,
      host,
      email: input.email,
      company: input.company ?? null,
      consent_version: CHECKUP_CONSENT_VERSION,
      consent_at: new Date(now).toISOString(),
      marketing_opt_in: input.marketingOptIn ?? false,
      ip_hash: ipHash,
    })
    .select("id")
    .single();
  if (insErr || !row) return degraded(`insert failed: ${insErr?.message ?? "no row"}`);

  // ── 24h cache per host (unreachable results are not reused: often transient)
  const { data: cached } = await db
    .from("checkup_requests")
    .select("result")
    .eq("host", host)
    .gte("created_at", dayAgo)
    .not("result", "is", null)
    .order("created_at", { ascending: false })
    .limit(5);
  const reusable = (cached ?? [])
    .map((r) => r.result as unknown as CheckupResult | null)
    .find((r) => r && (r.kind === "ok" || r.kind === "blocked"));
  const result = reusable ?? (await runSafely(input.url, host));

  const { error: updErr } = await db
    .from("checkup_requests")
    .update({
      result: result as unknown as Json,
      final_url: result.kind === "ok" ? result.finalUrl : null,
    })
    .eq("id", row.id);
  if (updErr) console.warn(`[checkup] result update failed for ${row.id}: ${updErr.message}`);

  // The request row (email + consent) is stored, so the instructor can follow up.
  return respond(result, input.company, true);
}

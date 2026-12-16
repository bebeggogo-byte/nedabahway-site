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
 * - 행을 먼저 저장한 뒤, 자기 행까지의 행 수로 요청 제한을 판정(초과 시 자기 행 삭제 후 429)
 *   · 같은 접속지(IPv4 주소 / IPv6 /64) 1시간 5회 — 모든 요청
 *   · 같은 사이트 24시간 10회, 전체 24시간 300회 — 실제로 사이트를 읽은 요청(fetched)만
 * - 같은 페이지(host+path) 24시간 내 결과가 있으면 재사용 (외부 요청 없음)
 * - 자동 메일 없음. 강사가 확인 후 수동 발송.
 */
import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { checkupBodySchema, CHECKUP_CONSENT_VERSION } from "@/server/checkup/schema";
import { cacheHost, cacheKey, runCheckup } from "@/server/checkup/run";
import { canPersist, ipBucket, memoryRateLimit } from "@/server/checkup/limits";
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
  const bucket = ipBucket(clientIp(req));
  const salt = process.env.CHECKUP_IP_SALT ?? "";

  // ── degraded mode (e.g. Vercel preview): run the check, save nothing
  const degraded = async (why: string) => {
    console.warn(`[checkup] not saving request (${why}); running check without persistence`);
    if (!memoryRateLimit(`ip:${bucket}`) || !memoryRateLimit(`host:${host}`)) return rateLimited();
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

  const ipHash = createHash("sha256").update(salt + bucket).digest("hex");
  const key = cacheKey(input.url);
  const db = createAdminClient();

  // ── 1. insert our own row first (result null, fetched false). Every limit below
  //       counts rows up to and including our own created_at, so concurrent requests
  //       see each other's rows and cannot all slip past (no check-then-insert race).
  const { data: row, error: insErr } = await db
    .from("checkup_requests")
    .insert({
      url: input.url,
      host,
      cache_key: key,
      email: input.email,
      company: input.company ?? null,
      consent_version: CHECKUP_CONSENT_VERSION,
      consent_at: new Date().toISOString(),
      marketing_opt_in: input.marketingOptIn ?? false,
      ip_hash: ipHash,
    })
    .select("id, created_at")
    .single();
  if (insErr || !row) return degraded(`insert failed: ${insErr?.message ?? "no row"}`);

  const own = new Date(row.created_at).getTime();
  const ownIso = new Date(own).toISOString();
  const hourBefore = new Date(own - HOUR).toISOString();
  const dayBefore = new Date(own - 24 * HOUR).toISOString();
  const dropOwnRow = () => db.from("checkup_requests").delete().eq("id", row.id);
  /** Rows in (since, own created_at], optionally filtered. Includes our own row. */
  const countUpToOwn = (since: string, filter: { ip_hash?: string; host?: string; fetched?: boolean }) => {
    let q = db
      .from("checkup_requests")
      .select("id", { count: "exact", head: true })
      .gt("created_at", since)
      .lte("created_at", ownIso);
    if (filter.ip_hash !== undefined) q = q.eq("ip_hash", filter.ip_hash);
    if (filter.host !== undefined) q = q.eq("host", filter.host);
    if (filter.fetched !== undefined) q = q.eq("fetched", filter.fetched);
    return q;
  };

  // ── 2. per-IP limit (applies to every request, cached or not)
  const byIp = await countUpToOwn(hourBefore, { ip_hash: ipHash });
  if (byIp.error) {
    await dropOwnRow();
    return degraded(`count query failed: ${byIp.error.message}`);
  }
  if ((byIp.count ?? 0) > LIMIT_PER_IP_HOUR) {
    await dropOwnRow();
    return rateLimited();
  }

  // ── 3. 24h result reuse per page (unreachable results are not reused: often transient).
  //       A reuse costs no outbound request, so host/global limits do not apply.
  const { data: cached } = await db
    .from("checkup_requests")
    .select("result")
    .eq("cache_key", key)
    .gte("created_at", dayBefore)
    .not("result", "is", null)
    .order("created_at", { ascending: false })
    .limit(5);
  const reusable = (cached ?? [])
    .map((r) => r.result as unknown as CheckupResult | null)
    .find((r) => r && (r.kind === "ok" || r.kind === "blocked"));

  let result: CheckupResult;
  if (reusable) {
    result = reusable;
  } else {
    // ── 4. fresh run: claim it (fetched = true) first, then count fetched rows up to ours
    const { error: claimErr } = await db.from("checkup_requests").update({ fetched: true }).eq("id", row.id);
    const [byHost, global] = claimErr
      ? [null, null]
      : await Promise.all([
          countUpToOwn(dayBefore, { host, fetched: true }),
          countUpToOwn(dayBefore, { fetched: true }),
        ]);
    const err = claimErr ?? byHost?.error ?? global?.error;
    if (err || !byHost || !global) {
      await dropOwnRow();
      return degraded(`limit query failed: ${err?.message ?? "unknown"}`);
    }
    if ((byHost.count ?? 0) > LIMIT_PER_HOST_DAY || (global.count ?? 0) > LIMIT_GLOBAL_DAY) {
      await dropOwnRow();
      return rateLimited();
    }
    result = await runSafely(input.url, host);
  }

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

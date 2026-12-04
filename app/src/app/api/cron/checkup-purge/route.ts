/**
 * Daily cron — 간이 진단 신청(checkup_requests) 보유기간 경과분 파기.
 *
 * 보유기간: 보고서 발송 후 6개월 또는 신청일로부터 1년 중 이른 날.
 * Vercel Cron: vercel.json "/api/cron/checkup-purge" schedule "30 18 * * *" (KST 03:30)
 * 인증: Authorization: Bearer $CRON_SECRET (또는 수동 호출 시 service_role 키)
 */
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isAuthorized(req: NextRequest): boolean {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && token === cronSecret) return true;
  if (token === env.supabase.serviceRoleKey && token !== "") return true;
  return false;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = createAdminClient();
  const now = new Date();
  const sentBefore = new Date(now);
  sentBefore.setMonth(sentBefore.getMonth() - 6);
  const createdBefore = new Date(now);
  createdBefore.setFullYear(createdBefore.getFullYear() - 1);

  const { count, error } = await sb
    .from("checkup_requests")
    .delete({ count: "exact" })
    .or(`sent_at.lt.${sentBefore.toISOString()},created_at.lt.${createdBefore.toISOString()}`);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    timestamp: now.toISOString(),
    sentBefore: sentBefore.toISOString(),
    createdBefore: createdBefore.toISOString(),
    deleted: count ?? 0,
  });
}

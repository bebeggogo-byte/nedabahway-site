"use client";

import { useState, type FormEvent } from "react";
import type { OwnerSummary } from "@/server/checkup/summary";

type LightColor = "red" | "amber" | "green";

const DOT: Record<LightColor, string> = {
  red: "bg-[#d6453d]",
  amber: "bg-[#d99a12]",
  green: "bg-[#2f8f5b]",
};
const DOT_LABEL: Record<LightColor, string> = { red: "빨간불", amber: "노란불", green: "초록불" };

const labelCls = "mb-1.5 block font-semibold";

export function CheckupForm() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<OwnerSummary | null>(null);
  const [saved, setSaved] = useState(true);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setSubmitting(true);
    setError(null);
    setSummary(null);
    try {
      const res = await fetch("/api/checkup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: String(f.get("url") ?? ""),
          email: String(f.get("email") ?? ""),
          company: String(f.get("company") ?? "") || undefined,
          consent: f.get("consent") === "on",
          marketingOptIn: f.get("marketing") === "on",
          website: String(f.get("website") ?? ""),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        summary?: OwnerSummary;
        saved?: boolean;
        error?: string;
        message?: string;
        details?: { fieldErrors?: Record<string, string[] | undefined> };
      };
      if (!res.ok || !data.summary) {
        const fieldMsg = Object.values(data.details?.fieldErrors ?? {}).flat().find(Boolean);
        setError(data.message ?? fieldMsg ?? "진단을 진행하지 못했습니다. 입력을 확인하고 다시 시도해 주세요.");
        return;
      }
      setSaved(data.saved !== false);
      setSummary(data.summary);
    } catch {
      setError("연결이 끊겼습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <form onSubmit={onSubmit} className="mt-8 grid grid-cols-1 gap-4">
        <label>
          <span className={labelCls}>홈페이지 주소</span>
          <input
            name="url"
            type="text"
            inputMode="url"
            autoComplete="url"
            required
            maxLength={2048}
            placeholder="예: www.우리가게.kr"
          />
        </label>
        <label>
          <span className={labelCls}>이메일 (정밀 보고서 받을 곳)</span>
          <input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
        <label>
          <span className={labelCls}>회사명 (선택)</span>
          <input name="company" type="text" autoComplete="organization" maxLength={80} />
        </label>

        {/* honeypot: hidden from people, bots tend to fill it */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            웹사이트
            <input name="website" type="text" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <label className="flex items-start gap-2.5 rounded-lg border border-[var(--color-line)] p-3 text-[.92rem]">
          <input name="consent" type="checkbox" required className="mt-1 shrink-0" />
          <span>
            <b>[필수] 개인정보 수집·이용 동의</b>
            <span className="mt-1 block text-[var(--color-ink-soft)]">
              목적: 홈페이지 진단 정밀 보고서 이메일 발송
              <br />
              항목: 이메일, 홈페이지 주소, 회사명(선택), 접속 정보(암호화 저장)
              <br />
              보유기간: 보고서 발송 후 6개월 또는 신청일로부터 1년 중 이른 날까지, 이후 파기
              <br />
              거부권: 동의하지 않을 수 있으며 이 경우 진단을 진행할 수 없습니다.
              <br />
              <a href="/privacy#checkup" target="_blank" rel="noopener">
                개인정보처리방침 보기
              </a>
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2.5 text-[.92rem]">
          <input name="marketing" type="checkbox" className="mt-1 shrink-0" />
          <span>[선택] 수업·교육 안내 수신에 동의합니다.</span>
        </label>

        {error && (
          <p role="alert" className="text-[.92rem] text-[var(--color-danger)]">
            {error}
          </p>
        )}

        <button
          className="btn btn--primary"
          // inline: tokens.css .btn is unlayered and would win over utilities
          style={{ width: "100%", padding: "16px 20px", fontSize: "1.1rem" }}
          type="submit"
          disabled={submitting}
        >
          {submitting ? "진단 중..." : "간이 진단 받기"}
        </button>
        {submitting && (
          <p role="status" className="text-center text-[.92rem] text-[var(--color-ink-soft)]">
            홈페이지를 읽고 있습니다… 최대 20초
          </p>
        )}
      </form>

      {summary && <SummaryCard summary={summary} saved={saved} />}
    </>
  );
}

function SummaryCard({ summary: s, saved }: { summary: OwnerSummary; saved: boolean }) {
  return (
    <section
      aria-live="polite"
      className="mt-10 rounded-[28px] border border-[var(--color-line)] bg-[var(--color-paper)] px-[18px] py-[22px] shadow-[0_8px_30px_rgba(0,0,0,.06)]"
    >
      <div className="text-[13px] text-[var(--color-ink-soft)]">{s.siteLabel} · 간이 진단</div>

      {s.kind === "ok" ? (
        <>
          <h2 className="mt-1.5 mb-2.5 text-[17px] font-bold">{s.siteLabel} 진단 결과</h2>
          <div className="rounded-md border-l-[5px] border-[#d6453d] bg-[#fbf7e6] p-3.5 text-[17px] font-bold leading-normal">
            {s.verdict}
          </div>
          <ul className="mt-3.5 mb-1 flex flex-wrap gap-1.5" aria-label="영역별 상태">
            {s.lights.map((l) => (
              <li
                key={l.label}
                className="flex items-center gap-1.5 rounded-full border border-[var(--color-line)] px-2.5 py-1 text-[13px]"
              >
                <span className={`h-2.5 w-2.5 rounded-full ${DOT[l.color]}`} aria-hidden="true" />
                <span className="sr-only">{DOT_LABEL[l.color]}</span>
                {l.label}
              </li>
            ))}
          </ul>
          {s.fixCount > 0 && (
            <div className="text-[13px] text-[var(--color-ink-soft)]">
              고칠 것 {s.fixCount}개 발견 · 아래 {Math.min(3, s.topFixes.length)}개부터
            </div>
          )}

          <div className="my-4 rounded-[10px] border border-dashed border-[var(--color-ink)] p-3">
            <b className="mb-1 block">지금 휴대폰으로 확인해 보세요</b>
            {s.tryNow}
          </div>

          {s.topFixes.length > 0 && (
            <>
              <b>먼저 고칠 {s.topFixes.length}가지</b>
              <ol className="my-1.5 list-decimal pl-5">
                {s.topFixes.map((f) => (
                  <li key={f.title} className="my-2">
                    {f.title}
                    <span className="block text-sm text-[var(--color-ink-soft)]">{f.why}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
          <div className="mt-3 text-[13px] text-[var(--color-ink-soft)]">잘하고 있는 점: {s.strength}</div>
        </>
      ) : (
        <>
          <h2 className="mt-1.5 mb-2.5 text-[17px] font-bold">{s.title}</h2>
          <div className="rounded-md border-l-[5px] border-[#d99a12] bg-[#fbf7e6] p-3.5 leading-normal">
            {s.message}
          </div>
          <p className="mt-3">{s.advice}</p>
        </>
      )}

      {saved ? (
        <div className="mt-4 rounded-[10px] bg-[var(--color-ink)] p-3 text-center font-bold text-[var(--color-paper)]">
          정밀 보고서는 강사 확인 후 이메일로 보내드립니다
        </div>
      ) : (
        <div className="mt-4 text-center text-[13px] text-[var(--color-ink-soft)]">
          이번 접수는 저장되지 않았습니다(미리보기 환경)
        </div>
      )}
      <div className="mt-2 text-[13px] text-[var(--color-ink-soft)]">{s.note}</div>
    </section>
  );
}

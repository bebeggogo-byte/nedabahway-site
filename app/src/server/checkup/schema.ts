/**
 * Request body schema for POST /api/checkup.
 * Lives outside route.ts because Next.js route files may only export handlers/config.
 */
import { z } from "zod";
import { assertSafeUrl } from "@/server/net/safe-fetch";

export const CHECKUP_CONSENT_VERSION = "checkup-2026-12";

/** Accept "example.com" as well as full URLs; returns a guarded absolute URL string. */
export function normalizeTargetUrl(input: string): string {
  const s = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  return assertSafeUrl(withScheme).toString();
}

const CONTROL = /[\u0000-\u001f\u007f]/g;

export const checkupBodySchema = z.object({
  url: z
    .string()
    .max(2048)
    .transform((s, ctx) => {
      try {
        return normalizeTargetUrl(s);
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "홈페이지 주소를 확인해 주세요." });
        return z.NEVER;
      }
    }),
  email: z
    .string()
    .max(320)
    .refine((s) => !/[\r\n]/.test(s), { message: "이메일 형식이 올바르지 않습니다." })
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.string().email("이메일 형식이 올바르지 않습니다.").max(254)),
  company: z
    .string()
    .max(200)
    .optional()
    .transform((s) => (s ?? "").replace(CONTROL, " ").trim())
    .pipe(z.string().max(80))
    .transform((s) => s || undefined),
  consent: z.literal(true, { errorMap: () => ({ message: "개인정보 수집·이용에 동의해 주세요." }) }),
  marketingOptIn: z.boolean().optional(),
  // honeypot: humans never see or fill it
  website: z.literal("").optional(),
});

export type CheckupBody = z.infer<typeof checkupBodySchema>;

/**
 * Checkup runner: performs at most 4 outbound requests (home, robots, sitemap,
 * llms) through safeFetch, then hands the data to the pure rules.
 * No bot user-agent probes, no headless rendering.
 */
import { safeFetch, SafeFetchError, type SafeFetchResponse } from "@/server/net/safe-fetch";
import {
  evaluate,
  isAccessBlockPage,
  robotsSitemaps,
  type CheckupResult,
  type FailureReason,
  type FetchedDoc,
} from "./rules";

export interface RunOptions {
  /** Overall budget for the whole check. Default 20s. */
  budgetMs?: number;
  /** Per-request timeout. Default 8s. */
  requestTimeoutMs?: number;
  now?: Date;
}

const toDoc = (r: SafeFetchResponse): FetchedDoc => ({
  status: r.status,
  headers: r.headers,
  finalUrl: r.finalUrl,
  body: r.body,
});

/** Normalize the host for caching / rate limiting (lowercase, no leading www.). */
export function cacheHost(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}

/**
 * Result-cache key: host without www + path (trailing slashes collapsed),
 * no scheme/query/hash, so different pages of one site do not share a result.
 */
export function cacheKey(url: string): string {
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, "") || "/";
  return `${cacheHost(url)}${path}`;
}

// @MX:WARN: [AUTO] Parallel outbound requests sharing one abort budget
// @MX:REASON: Secondary fetches must never throw; only the home fetch decides ok/unreachable
export async function runCheckup(url: string, opts: RunOptions = {}): Promise<CheckupResult> {
  const now = opts.now ?? new Date();
  const budget = AbortSignal.timeout(opts.budgetMs ?? 20_000);
  const timeoutMs = opts.requestTimeoutMs ?? 8_000;
  const origin = new URL(url).origin;
  const host = new URL(url).hostname.toLowerCase();

  const get = (u: string, maxBytes?: number) =>
    safeFetch(u, { timeoutMs, signal: budget, ...(maxBytes ? { maxBytes } : {}) });
  const optional = (u: string, maxBytes: number) =>
    get(u, maxBytes).then(toDoc, () => null as FetchedDoc | null);

  const robotsAndSitemap = (async () => {
    const robots = await optional(`${origin}/robots.txt`, 512 * 1024);
    const declared = robots && robots.status === 200 ? robotsSitemaps(robots.body) : [];
    // Only follow a declared sitemap on the same host; otherwise the default path.
    const sameHost = declared.find((s) => {
      try {
        return new URL(s).hostname.toLowerCase() === new URL(robots!.finalUrl).hostname.toLowerCase();
      } catch {
        return false;
      }
    });
    const sitemap = await optional(sameHost ?? `${origin}/sitemap.xml`, 2 * 1024 * 1024);
    return { robots, sitemap, declared: declared.length > 0 };
  })();

  const [homeRes, rs, llms] = await Promise.all([
    get(url).then(
      (r) => ({ ok: true as const, doc: toDoc(r) }),
      (e: unknown) => ({ ok: false as const, error: e }),
    ),
    robotsAndSitemap,
    optional(`${origin}/llms.txt`, 256 * 1024),
  ]);

  const base = { version: 1 as const, checkedAt: now.toISOString(), url, host };
  if (!homeRes.ok) {
    const code = homeRes.error instanceof SafeFetchError ? homeRes.error.code : "network";
    const reason: FailureReason =
      code === "invalid_url" || code === "too_many_redirects" ? "network" : code;
    return { ...base, kind: "unreachable", reason, status: null };
  }
  const home = homeRes.doc;
  if (isAccessBlockPage(home)) {
    return { ...base, kind: "blocked", status: home.status };
  }
  if (home.status >= 400 || home.status < 200) {
    return { ...base, kind: "unreachable", reason: "http_error", status: home.status };
  }

  return evaluate({
    url,
    home,
    robots: rs.robots,
    sitemap: rs.sitemap,
    sitemapDeclared: rs.declared,
    llms,
    now,
  });
}

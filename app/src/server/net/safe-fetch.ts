/**
 * SSRF-safe outbound fetch for user-supplied URLs.
 *
 * - URL guard: http/https only, ports 80/443 only, no credentials,
 *   no IP-literal hosts, no dotless hosts, no localhost.
 * - Address guard at CONNECT time: a custom `lookup` is handed to
 *   node:http/https, so every resolved A/AAAA record is checked right before
 *   the socket connects (DNS rebinding cannot swap in a private address
 *   between "validate" and "connect").
 * - Manual redirects (max 5), each hop re-validated.
 * - One overall AbortSignal timeout across all hops.
 * - Body is streamed; reading stops once maxBytes is exceeded.
 */
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import zlib from "node:zlib";
import type { Readable } from "node:stream";

export type SafeFetchErrorCode =
  | "invalid_url"
  | "blocked_address"
  | "too_many_redirects"
  | "timeout"
  | "dns"
  | "tls"
  | "tls_hostname"
  | "network";

export class SafeFetchError extends Error {
  readonly code: SafeFetchErrorCode;
  constructor(code: SafeFetchErrorCode, message?: string) {
    super(message ?? code);
    this.name = "SafeFetchError";
    this.code = code;
  }
}

export interface SafeFetchOptions {
  /** Overall timeout across all redirect hops. Default 8s. */
  timeoutMs?: number;
  /** Stop reading the body after this many (decoded) bytes. Default 2 MB. */
  maxBytes?: number;
  /** Extra abort signal (e.g. a caller-wide budget). */
  signal?: AbortSignal;
  headers?: Record<string, string>;
  maxRedirects?: number;
}

export interface SafeFetchResponse {
  status: number;
  headers: Record<string, string>;
  finalUrl: string;
  body: string;
  /** True when the body was cut at maxBytes. */
  truncated: boolean;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_UA =
  "Mozilla/5.0 (compatible; NedabahCheckup/1.0; +https://nedabahway.com/checkup)";

// ---------------------------------------------------------------- address guard

const blockedV4 = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24], // 6to4 relay anycast
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blockedV4.addSubnet(addr, prefix, "ipv4");
}

const globalUnicastV6 = new net.BlockList();
globalUnicastV6.addSubnet("2000::", 3, "ipv6");

const blockedV6 = new net.BlockList();
for (const [addr, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["::ffff:0:0", 96], // IPv4-mapped (never legitimate in public DNS)
  ["64:ff9b::", 96], // NAT64
  ["2001::", 32], // Teredo
  ["2001:db8::", 32], // documentation
  ["2002::", 16], // 6to4
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link local
] as const) {
  blockedV6.addSubnet(addr, prefix, "ipv6");
}

/**
 * True only for public unicast addresses.
 * Pure helper (no I/O); exported for tests.
 */
export function isPublicAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return !blockedV4.check(ip, "ipv4");
  if (family === 6) {
    if (blockedV6.check(ip, "ipv6")) return false;
    // Only the global unicast range 2000::/3 is reachable on the public internet.
    return globalUnicastV6.check(ip, "ipv6");
  }
  return false;
}

// ---------------------------------------------------------------- URL guard

/**
 * Validate a URL for outbound use. Throws SafeFetchError("invalid_url").
 * The WHATWG parser normalizes tricks like http://2130706433 → 127.0.0.1,
 * which the IP-literal rule then rejects.
 */
export function assertSafeUrl(input: string | URL): URL {
  let url: URL;
  try {
    url = new URL(String(input));
  } catch {
    throw new SafeFetchError("invalid_url", "malformed URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SafeFetchError("invalid_url", "only http/https allowed");
  }
  if (url.username || url.password) {
    throw new SafeFetchError("invalid_url", "credentials not allowed");
  }
  if (url.port !== "" && url.port !== "80" && url.port !== "443") {
    throw new SafeFetchError("invalid_url", "only ports 80/443 allowed");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("[") || net.isIP(host) !== 0) {
    throw new SafeFetchError("invalid_url", "IP literal hosts not allowed");
  }
  if (host === "localhost" || host.endsWith(".localhost")) {
    throw new SafeFetchError("invalid_url", "localhost not allowed");
  }
  if (!host.includes(".")) {
    throw new SafeFetchError("invalid_url", "host must contain a dot");
  }
  return url;
}

// ---------------------------------------------------------------- connect-time lookup

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | dns.LookupAddress[],
  family?: number,
) => void;

/** dns.lookup replacement that refuses non-public addresses. */
function guardedLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: LookupCallback,
): void {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as dns.LookupAddress[];
    if (list.length === 0 || list.some((a) => !isPublicAddress(a.address))) {
      const e = new Error(`blocked address for ${hostname}`) as NodeJS.ErrnoException;
      e.code = "EBLOCKEDADDR";
      return callback(e, "", 0);
    }
    if (options.all) return callback(null, list);
    const first = list[0]!;
    return callback(null, first.address, first.family);
  });
}

// ---------------------------------------------------------------- error mapping

const TLS_CODES = new Set([
  "CERT_HAS_EXPIRED",
  "CERT_NOT_YET_VALID",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "CERT_UNTRUSTED",
  "CERT_REVOKED",
  "ERR_SSL_WRONG_VERSION_NUMBER",
  "EPROTO",
]);

function mapError(err: unknown, signal: AbortSignal): SafeFetchError {
  if (err instanceof SafeFetchError) return err;
  if (signal.aborted) return new SafeFetchError("timeout");
  const code = (err as NodeJS.ErrnoException | undefined)?.code ?? "";
  if (code === "EBLOCKEDADDR") return new SafeFetchError("blocked_address");
  if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ENODATA") {
    return new SafeFetchError("dns");
  }
  if (code === "ERR_TLS_CERT_ALTNAME_INVALID") return new SafeFetchError("tls_hostname");
  if (TLS_CODES.has(code) || code.startsWith("ERR_SSL") || code.startsWith("ERR_TLS")) {
    return new SafeFetchError("tls", code);
  }
  if (code === "ABORT_ERR" || (err as Error | undefined)?.name === "AbortError") {
    return new SafeFetchError("timeout");
  }
  return new SafeFetchError("network", code || (err as Error | undefined)?.message);
}

// ---------------------------------------------------------------- body decoding

/** Declared charset from the Content-Type header or a <meta> in the first 8 KB; null if none. */
function declaredCharset(contentType: string, head: Buffer): string | null {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const sniff = head.subarray(0, 8192).toString("latin1");
  const fromMeta = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(sniff)?.[1];
  return fromMeta ? fromMeta.toLowerCase() : null;
}

/**
 * Decode a body to a string. Honors a declared charset (e.g. euc-kr); when none is
 * declared and UTF-8 produces many replacement characters, retries as euc-kr
 * (common on older Korean sites). Exported for tests.
 */
export function decodeBody(buf: Buffer, contentType: string): string {
  const charset = declaredCharset(contentType, buf);
  if (charset) {
    try {
      return new TextDecoder(charset).decode(buf);
    } catch {
      // unknown label: fall through to UTF-8
    }
  }
  const utf8 = new TextDecoder("utf-8").decode(buf);
  if (charset) return utf8;
  let bad = 0;
  for (const ch of utf8) if (ch === "\uFFFD") bad++;
  if (bad > 20 || (utf8.length > 0 && bad / utf8.length > 0.01)) {
    try {
      return new TextDecoder("euc-kr").decode(buf);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

// ---------------------------------------------------------------- one hop

interface HopResult {
  status: number;
  headers: Record<string, string>;
  location: string | null;
  body: Buffer;
  truncated: boolean;
}

function flattenHeaders(h: http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    if (v === undefined) continue;
    out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
  }
  return out;
}

// @MX:WARN: [AUTO] Callback/stream based request with manual abort and size cutoff
// @MX:REASON: Every exit path must settle the promise exactly once and destroy the socket
function requestOnce(
  url: URL,
  headers: Record<string, string>,
  maxBytes: number,
  signal: AbortSignal,
): Promise<HopResult> {
  return new Promise<HopResult>((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        headers,
        lookup: guardedLookup as unknown as typeof dns.lookup,
        agent: false,
        signal,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const resHeaders = flattenHeaders(res.headers);
        const location = status >= 300 && status < 400 ? resHeaders.location ?? null : null;
        if (location) {
          res.destroy();
          resolve({ status, headers: resHeaders, location, body: Buffer.alloc(0), truncated: false });
          return;
        }

        let stream: Readable = res;
        const enc = (resHeaders["content-encoding"] ?? "").toLowerCase();
        if (enc === "gzip" || enc === "x-gzip") stream = res.pipe(zlib.createGunzip());
        else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
        else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());

        const chunks: Buffer[] = [];
        let size = 0;
        let settled = false;
        const finish = (truncated: boolean) => {
          if (settled) return;
          settled = true;
          resolve({
            status,
            headers: resHeaders,
            location: null,
            body: Buffer.concat(chunks, Math.min(size, maxBytes)).subarray(0, maxBytes),
            truncated,
          });
        };
        stream.on("data", (chunk: Buffer) => {
          if (settled) return;
          chunks.push(chunk);
          size += chunk.length;
          if (size > maxBytes) {
            finish(true);
            res.destroy();
            stream.destroy();
          }
        });
        stream.on("end", () => finish(false));
        stream.on("error", (err) => {
          if (settled) return;
          settled = true;
          reject(err);
        });
        res.on("error", (err) => {
          if (settled) return;
          settled = true;
          reject(err);
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

// ---------------------------------------------------------------- public API

// @MX:ANCHOR: [AUTO] Single gateway for all outbound requests to user-supplied URLs
// @MX:REASON: Used by /api/wall/og and the checkup runner; SSRF guarantees live here only
export async function safeFetch(
  input: string | URL,
  opts: SafeFetchOptions = {},
): Promise<SafeFetchResponse> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = opts.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout;
  const headers: Record<string, string> = {
    "user-agent": DEFAULT_UA,
    accept: "text/html,application/xhtml+xml,*/*;q=0.8",
    "accept-language": "ko-KR,ko;q=0.9,en;q=0.5",
    "accept-encoding": "gzip, deflate, br",
    ...opts.headers,
  };

  let url = assertSafeUrl(input);
  for (let hop = 0; ; hop++) {
    let res: HopResult;
    try {
      res = await requestOnce(url, headers, maxBytes, signal);
    } catch (err) {
      throw mapError(err, signal);
    }
    if (res.location) {
      if (hop >= maxRedirects) throw new SafeFetchError("too_many_redirects");
      let next: URL;
      try {
        next = new URL(res.location, url);
      } catch {
        throw new SafeFetchError("invalid_url", "bad redirect location");
      }
      url = assertSafeUrl(next);
      continue;
    }
    return {
      status: res.status,
      headers: res.headers,
      finalUrl: url.toString(),
      body: decodeBody(res.body, res.headers["content-type"] ?? ""),
      truncated: res.truncated,
    };
  }
}

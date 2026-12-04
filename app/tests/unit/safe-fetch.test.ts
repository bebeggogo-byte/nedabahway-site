/**
 * SSRF guard: address classification + URL guard (no network).
 */
import dns from "node:dns";
import { describe, it, expect, vi, afterEach } from "vitest";
import { assertSafeUrl, decodeBody, isPublicAddress, safeFetch, SafeFetchError } from "@/server/net/safe-fetch";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "::ffff:127.0.0.1",
    "::ffff:8.8.8.8",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::1",
    "192.88.99.1",
    "not-an-ip",
  ])("rejects %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it.each(["8.8.8.8", "1.1.1.1", "211.234.10.5", "2001:4860::8888", "2606:4700:4700::1111"])(
    "accepts %s",
    (ip) => {
      expect(isPublicAddress(ip)).toBe(true);
    },
  );
});

describe("assertSafeUrl", () => {
  it.each([
    "http://2130706433/",
    "http://0x7f.0.0.1/",
    "http://127.0.0.1/",
    "http://[::1]/",
    "https://user:pass@example.com/",
    "https://example.com:8080/",
    "http://localhost/",
    "http://foo.localhost/",
    "http://intranet/",
    "ftp://example.com/",
    "file:///etc/passwd",
    "not a url",
  ])("rejects %s", (u) => {
    expect(() => assertSafeUrl(u)).toThrow(SafeFetchError);
  });

  it.each(["https://example.com/", "http://www.example.co.kr/path?q=1", "https://example.com:443/"])(
    "accepts %s",
    (u) => {
      expect(assertSafeUrl(u).hostname).toContain("example");
    },
  );

  it("safeFetch refuses a guarded URL before any network I/O", async () => {
    await expect(safeFetch("http://169.254.169.254/latest/meta-data/")).rejects.toMatchObject({
      code: "invalid_url",
    });
  });
});

describe("connect-time DNS guard", () => {
  afterEach(() => vi.restoreAllMocks());

  it("blocks a public-looking host that resolves to a private address (rebinding)", async () => {
    vi.spyOn(dns, "lookup").mockImplementation(((
      _host: string,
      _opts: unknown,
      cb: (err: null, addrs: Array<{ address: string; family: number }>) => void,
    ) => cb(null, [{ address: "169.254.169.254", family: 4 }])) as unknown as typeof dns.lookup);
    await expect(safeFetch("http://rebind.example.com/", { timeoutMs: 2000 })).rejects.toMatchObject({
      code: "blocked_address",
    });
  });

  it("blocks when any one of several records is private", async () => {
    vi.spyOn(dns, "lookup").mockImplementation(((
      _host: string,
      _opts: unknown,
      cb: (err: null, addrs: Array<{ address: string; family: number }>) => void,
    ) =>
      cb(null, [
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.5", family: 4 },
      ])) as unknown as typeof dns.lookup);
    await expect(safeFetch("https://mixed.example.com/", { timeoutMs: 2000 })).rejects.toMatchObject({
      code: "blocked_address",
    });
  });
});

describe("decodeBody charset handling", () => {
  const korean = "제주 서귀포 감귤 체험농장 운영시간 안내 ".repeat(5);
  const eucKr = (s: string) => {
    // TextEncoder is UTF-8 only; build EUC-KR bytes by brute-force lookup over the decoder.
    const dec = new TextDecoder("euc-kr");
    const map = new Map<string, number[]>();
    for (let a = 0xb0; a <= 0xc8; a++)
      for (let b = 0xa1; b <= 0xfe; b++) map.set(dec.decode(new Uint8Array([a, b])), [a, b]);
    const out: number[] = [];
    for (const ch of s) out.push(...(ch.charCodeAt(0) < 0x80 ? [ch.charCodeAt(0)] : map.get(ch)!));
    return Buffer.from(out);
  };

  it("honors a meta charset declared within the first 8 KB", () => {
    const head = Buffer.from(`<html><head>${" ".repeat(4000)}<meta charset="euc-kr"></head><body>`);
    expect(decodeBody(Buffer.concat([head, eucKr(korean)]), "text/html")).toContain("감귤 체험농장");
  });

  it("falls back to euc-kr when nothing is declared and UTF-8 yields many U+FFFD", () => {
    const buf = Buffer.concat([Buffer.from("<html><body>"), eucKr(korean)]);
    expect(decodeBody(buf, "text/html")).toContain("운영시간 안내");
  });

  it("keeps clean UTF-8 as is", () => {
    expect(decodeBody(Buffer.from(`<p>${korean}</p>`), "text/html")).toContain("감귤 체험농장");
  });
});

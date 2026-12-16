/**
 * Checkup rules / summary / request schema (pure, no network).
 */
import { describe, it, expect } from "vitest";
import {
  detectStale,
  evaluate,
  isAccessBlockPage,
  parseRobots,
  robotsAllowed,
  type FetchedDoc,
} from "@/server/checkup/rules";
import { buildSummary } from "@/server/checkup/summary";
import { checkupBodySchema } from "@/server/checkup/schema";

const NOW = new Date("2026-12-04T03:00:00Z");

const doc = (body: string, status = 200, finalUrl = "https://www.example.co.kr/"): FetchedDoc => ({
  status,
  headers: { "content-type": "text/html; charset=utf-8" },
  finalUrl,
  body,
});

// An old frameset/script site: nothing readable in the raw HTML.
const EMPTY_PAGE = `<html><head><meta charset="euc-kr"></head>
<frameset rows="100%,*"><frame src="/main.html"></frameset>
<script>document.write('<div>환영합니다</div>')</script></html>`;

const GOOD_PAGE = `<!doctype html><html lang="ko"><head>
<title>제주 서귀포 감귤체험농장 | 귤빛농원</title>
<meta name="description" content="서귀포 남원읍 감귤 따기 체험농장. 가족 단위 체험, 단체 예약 가능, 주차 무료. 11월~1월 운영합니다.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta property="og:title" content="귤빛농원"><meta property="og:image" content="https://www.example.co.kr/og.jpg">
<meta property="og:site_name" content="귤빛농원">
<link rel="canonical" href="https://www.example.co.kr/">
<link rel="alternate" hreflang="en" href="https://www.example.co.kr/en/">
<link rel="alternate" hreflang="zh-Hans" href="https://www.example.co.kr/zh/">
<link rel="alternate" hreflang="ko" href="https://www.example.co.kr/">
<link rel="alternate" hreflang="x-default" href="https://www.example.co.kr/">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"LocalBusiness","name":"귤빛농원","telephone":"064-123-4567"}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}</script>
</head><body>
<h1>서귀포 감귤 따기 체험, 귤빛농원</h1>
<p>제주특별자치도 서귀포시 남원읍 감귤로 12에 있는 가족 농장입니다. 직접 딴 귤은 1kg까지 가져가실 수 있습니다.</p>
<h2>체험 요금은 얼마인가요?</h2><p>어른 12,000원, 어린이 8,000원입니다.</p>
<h2>운영시간은 어떻게 되나요?</h2><p>운영시간 09:00 ~ 17:00, 매주 화요일 휴무.</p>
<p>2026년 12월 감귤 체험 예약을 받고 있습니다. 2025.11.02 개장 소식도 확인하세요.</p>
<a href="tel:0641234567">전화 걸기</a>
<a href="https://www.instagram.com/gyulbit">인스타그램</a>
<a href="https://blog.naver.com/gyulbit">블로그</a>
<p>귤빛농원은 3대째 감귤을 키워 온 농가로, 체험 후 귤청 만들기와 사진 찍기 좋은 돌담길 산책도 함께 즐기실 수 있습니다.
비 오는 날에는 비닐하우스 체험장으로 옮겨 진행하니 걱정하지 않으셔도 됩니다. 단체는 하루 전까지 전화로 예약해 주세요.</p>
<footer>© 2014 귤빛농원</footer>
</body></html>`;

const ROBOTS_OK = "User-agent: *\nAllow: /\nSitemap: https://www.example.co.kr/sitemap.xml\n";
const SITEMAP = `<?xml version="1.0"?><urlset><url><loc>https://www.example.co.kr/</loc></url></urlset>`;

function run(body: string, robots = ROBOTS_OK) {
  return evaluate({
    url: "https://www.example.co.kr/",
    home: doc(body),
    robots: doc(robots, 200, "https://www.example.co.kr/robots.txt"),
    sitemap: doc(SITEMAP, 200, "https://www.example.co.kr/sitemap.xml"),
    sitemapDeclared: true,
    llms: doc("", 404),
    now: NOW,
  });
}

const status = (r: ReturnType<typeof run>, id: string) => r.items.find((i) => i.id === id)?.status;

describe("rules on fixture pages", () => {
  it("near-empty frameset/script page fails text, title, description", () => {
    const r = run(EMPTY_PAGE);
    expect(r.facts.textChars).toBeLessThan(50);
    expect(status(r, "B1")).toBe("fail");
    expect(status(r, "C1")).toBe("fail");
    expect(status(r, "C2")).toBe("fail");
    expect(status(r, "D1")).toBe("fail");
    expect(status(r, "F1")).toBe("fail");
    expect(Object.values(r.lenses).every((l) => l.color === "red")).toBe(true);
  });

  it("good page passes the main checks", () => {
    const r = run(GOOD_PAGE);
    for (const id of ["R1S", "R1A", "R3", "R4", "B1", "B2", "C1", "C2", "C3", "C4", "D1", "Q1", "H1", "H2", "F1", "F2"]) {
      expect([id, status(r, id)]).toEqual([id, "pass"]);
    }
    expect(r.facts.jsonldTypes).toEqual(["FAQPage", "LocalBusiness"]);
    expect(r.facts.telLink).toBe(true);
    expect(r.facts.priceMentions).toBeGreaterThan(0);
    expect(r.facts.hoursMention).toBe(true);
    expect(r.facts.addressWord).toBe(true);
    expect(r.facts.channels).toEqual(["인스타그램", "네이버 블로그"]);
    expect(r.facts.languages).toEqual(["영어", "중국어"]);
    expect(r.facts.stale.flagged).toBe(false); // © 2014 footer ignored
    expect(r.lenses.search.color).toBe("green");
  });

  it("noindex turns every lens red", () => {
    const r = run(GOOD_PAGE.replace("<head>", '<head><meta name="robots" content="noindex,follow">'));
    expect(status(r, "R4")).toBe("fail");
    expect(Object.values(r.lenses).every((l) => l.color === "red")).toBe(true);
  });

  it("evidence strings are capped and free of control characters", () => {
    const longTitle = "가".repeat(500) + "\u0007";
    const r = run(GOOD_PAGE.replace(/<title>[^<]*<\/title>/, `<title>${longTitle}</title>`));
    for (const i of r.items) {
      expect(i.evidence.length).toBeLessThanOrEqual(200);
      expect(i.evidence).not.toMatch(/[\u0000-\u001f]/);
    }
  });

  it("detects an access-block page", () => {
    expect(isAccessBlockPage(doc("<h1>접근이 제한되었습니다</h1>", 403))).toBe(true);
    expect(isAccessBlockPage(doc("<p>Access is restricted</p>", 403))).toBe(true);
    expect(isAccessBlockPage(doc("<p>Not found</p>", 404))).toBe(false);
  });
});

describe("robots group matching", () => {
  it("Disallow for GPTBot only does not block OAI-SearchBot", () => {
    const g = parseRobots("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n");
    expect(robotsAllowed(g, "GPTBot")).toBe(false);
    expect(robotsAllowed(g, "OAI-SearchBot")).toBe(true);
    expect(robotsAllowed(g, "Googlebot")).toBe(true);
  });

  it("longest match wins; Allow wins ties", () => {
    const g = parseRobots("User-agent: *\nDisallow: /\nAllow: /$\n");
    expect(robotsAllowed(g, "Googlebot", "/")).toBe(true);
    expect(robotsAllowed(g, "Googlebot", "/admin")).toBe(false);
    const tie = parseRobots("User-agent: *\nDisallow: /a\nAllow: /a\n");
    expect(robotsAllowed(tie, "Yeti", "/a")).toBe(true);
  });

  it("consecutive user-agent lines share a group; specific group overrides *", () => {
    const g = parseRobots("User-agent: Yeti\nUser-agent: Bingbot\nDisallow: /\n\nUser-agent: *\nDisallow:\n");
    expect(robotsAllowed(g, "Yeti")).toBe(false);
    expect(robotsAllowed(g, "bingbot")).toBe(false);
    expect(robotsAllowed(g, "Googlebot")).toBe(true);
  });

  it("search-bot block marks the search lens red", () => {
    const r = run(GOOD_PAGE, "User-agent: Googlebot\nDisallow: /\n");
    expect(status(r, "R1S")).toBe("fail");
    expect(r.lenses.search.color).toBe("red");
  });
});

describe("stale content detection", () => {
  it("flags 2024/2021 content when now is 2026", () => {
    const s = detectStale("공지 2024 중문데이 행사 안내 · 정원일기 2021.07.06 수국이 피었습니다", 2026);
    expect(s.flagged).toBe(true);
    expect(s.latestYear).toBe(2024);
    expect(s.snippets.length).toBeGreaterThan(0);
    expect(s.snippets.length).toBeLessThanOrEqual(2);
    expect(s.snippets[0]).toContain("2024 중문데이");
    for (const sn of s.snippets) expect(sn.length).toBeLessThanOrEqual(40);
  });

  it("does not flag current content", () => {
    expect(detectStale("2026년 12월 소식, 2025.11.02 개장", 2026).flagged).toBe(false);
  });

  it("flags dated posts when none are recent even if a recent bare year exists", () => {
    expect(detectStale("2026 시즌 안내 / 공지 2023.03.01 / 2022.05.05", 2026).flagged).toBe(true);
  });

  it("ignores business registration numbers and copyright ranges", () => {
    expect(detectStale("통신판매업신고번호: 제2019-제주애월-0018", 2026).latestYear).toBeNull();
    expect(detectStale("COPYRIGHT (C) 2003- 서귀포잠수함.", 2026).latestYear).toBeNull();
  });

  it("ignores prices and copyright years", () => {
    expect(detectStale("입장료 2,000원 © 2015 회사", 2026).latestYear).toBeNull();
  });
});

const BANNED = ["SEO", "AEO", "GEO", "JSON-LD", "viewport", "robots.txt", "llms.txt", "canonical", "og:"];

describe("owner summary", () => {
  function allText(v: unknown): string {
    return JSON.stringify(v);
  }

  it("contains no jargon and no lens scores, for empty and good pages", () => {
    for (const body of [EMPTY_PAGE, GOOD_PAGE]) {
      const s = buildSummary(run(body));
      const text = allText(s);
      for (const b of BANNED) expect(text).not.toContain(b);
      expect(text).not.toMatch(/"score"/);
    }
  });

  it("empty page: three red lights, up to 3 fixes, text-empty before name tags", () => {
    const s = buildSummary(run(EMPTY_PAGE), "여미지식물원");
    if (s.kind !== "ok") throw new Error("expected ok");
    expect(s.lights.map((l) => l.color)).toEqual(["red", "red", "red"]);
    expect(s.lights.map((l) => l.label)).toEqual(["검색에 잘 나오기", "손님 질문에 답하기", "AI 추천에 나오기"]);
    expect(s.topFixes).toHaveLength(3);
    expect(s.topFixes[0]!.title).toContain("글이 거의 없습니다");
    expect(s.topFixes[1]!.title).toContain("제목과 설명");
    expect(s.fixCount).toBeGreaterThanOrEqual(3);
    expect(s.tryNow).toContain('"여미지식물원"을');
    expect(s.strength.length).toBeGreaterThan(0);
  });

  it("stale content comes first", () => {
    const stale = GOOD_PAGE.replace("2026년 12월 감귤 체험 예약을 받고 있습니다. 2025.11.02", "2024 중문데이 소식. 2021.07.06");
    const s = buildSummary(run(stale));
    if (s.kind !== "ok") throw new Error("expected ok");
    expect(s.topFixes[0]!.title).toContain("2년 전 소식");
    expect(s.topFixes[0]!.why).toContain('"2024 중문데이');
  });

  it("blocked and unreachable results produce plain messages", () => {
    const blocked = buildSummary({
      kind: "blocked", version: 1, checkedAt: NOW.toISOString(), url: "https://x.kr/", host: "x.kr", status: 403,
    });
    expect(blocked.kind).toBe("blocked");
    const tls = buildSummary({
      kind: "unreachable", version: 1, checkedAt: NOW.toISOString(), url: "https://x.kr/", host: "x.kr",
      reason: "tls_hostname", status: null,
    });
    if (tls.kind === "ok") throw new Error("expected problem");
    expect(tls.message).toContain("실제 문제");
    for (const b of BANNED) expect(allText([blocked, tls])).not.toContain(b);
  });
});

describe("checkup request schema", () => {
  const base = { url: "example.co.kr", email: " Owner@Example.CO.kr ", consent: true };

  it("accepts a valid body and normalizes url/email", () => {
    const r = checkupBodySchema.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.url).toBe("https://example.co.kr/");
      expect(r.data.email).toBe("owner@example.co.kr");
    }
  });

  it("rejects consent=false", () => {
    expect(checkupBodySchema.safeParse({ ...base, consent: false }).success).toBe(false);
  });

  it("rejects a non-empty honeypot", () => {
    expect(checkupBodySchema.safeParse({ ...base, website: "http://spam.example" }).success).toBe(false);
    expect(checkupBodySchema.safeParse({ ...base, website: "" }).success).toBe(true);
  });

  it("rejects CR/LF in email and private/odd URLs", () => {
    expect(checkupBodySchema.safeParse({ ...base, email: "a@b.kr\r\nBcc: x@y.kr" }).success).toBe(false);
    expect(checkupBodySchema.safeParse({ ...base, url: "http://127.0.0.1/" }).success).toBe(false);
    expect(checkupBodySchema.safeParse({ ...base, url: "http://localhost:3000" }).success).toBe(false);
  });
});

describe("persistence decision (preview degrade)", () => {
  it("saves only when Supabase and salt are all configured", async () => {
    const { canPersist } = await import("@/server/checkup/limits");
    const full = { supabaseConfigured: true, serviceRoleKey: "k", salt: "s" };
    expect(canPersist(full)).toBe(true);
    expect(canPersist({ ...full, salt: "" })).toBe(false);
    expect(canPersist({ ...full, serviceRoleKey: "" })).toBe(false);
    expect(canPersist({ ...full, supabaseConfigured: false })).toBe(false);
  });

  it("in-memory fallback limit allows 5 per key per hour", async () => {
    const { memoryRateLimit } = await import("@/server/checkup/limits");
    const t = 1_000_000;
    for (let i = 0; i < 5; i++) expect(memoryRateLimit("test-key", t + i)).toBe(true);
    expect(memoryRateLimit("test-key", t + 10)).toBe(false);
    expect(memoryRateLimit("test-key", t + 3600_001 + 10)).toBe(true);
  });
});

describe("ip bucket and cache key", () => {
  it("buckets IPv6 by /64 and keeps IPv4 whole", async () => {
    const { ipBucket } = await import("@/server/checkup/limits");
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("2001:db8:1:2::5")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:DB8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:db8::1")).toBe("2001:db8:0:0::/64");
  });

  it("cache key is host without www + path, ignoring scheme/query/hash/trailing slash", async () => {
    const { cacheKey } = await import("@/server/checkup/run");
    expect(cacheKey("https://www.Example.co.kr/")).toBe("example.co.kr/");
    expect(cacheKey("http://example.co.kr")).toBe("example.co.kr/");
    expect(cacheKey("https://example.co.kr/menu/?a=1#x")).toBe("example.co.kr/menu");
    expect(cacheKey("https://example.co.kr/menu")).not.toBe(cacheKey("https://example.co.kr/about"));
  });
});

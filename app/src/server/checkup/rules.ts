/**
 * Checkup rules: pure functions over already-fetched data (raw HTML only).
 * Rule meanings are ported from skills/seo-aeo-geo-checkup/scripts/checkup.py.
 * Nothing here performs I/O; see run.ts for fetching.
 */

// ---------------------------------------------------------------- types

export type ItemStatus = "pass" | "partial" | "fail" | "unknown";
export type LightColor = "red" | "amber" | "green";
export type LensKey = "search" | "answer" | "ai";

/** Rule ids (kept close to checkup.py ids so the instructor can cross-reference). */
export type RuleId =
  | "R1S" // search bots allowed by robots rules
  | "R1A" // AI search bots allowed by robots rules
  | "R3" // sitemap exists
  | "R4" // no noindex
  | "B1" // readable text in raw HTML
  | "B2" // exactly one H1
  | "C1" // title
  | "C2" // meta description
  | "C3" // canonical
  | "C4" // share preview (og:title / og:image)
  | "D1" // structured data (business identity)
  | "Q1" // question/answer content
  | "E1" // AI guide file
  | "H1" // https
  | "H2" // mobile viewport
  | "F1" // key facts (price / hours / phone / address)
  | "F2"; // stale content

export interface CheckItem {
  id: RuleId;
  status: ItemStatus;
  evidence: string;
}

export interface FetchedDoc {
  status: number;
  headers: Record<string, string>;
  finalUrl: string;
  body: string;
}

export interface StaleInfo {
  flagged: boolean;
  latestYear: number | null;
  snippets: string[];
}

export interface CheckFacts {
  title: string;
  description: string;
  siteName: string;
  textChars: number;
  h1Count: number;
  telLink: boolean;
  phones: string[];
  priceMentions: number;
  hoursMention: boolean;
  addressWord: boolean;
  channels: string[];
  languages: string[];
  jsonldTypes: string[];
  jsonldErrors: number;
  stale: StaleInfo;
  searchBotsBlocked: string[];
  aiBotsBlocked: string[];
  robotsStatus: number | null;
  sitemapFound: boolean;
  llmsFound: boolean;
}

export interface LensResult {
  score: number;
  color: LightColor;
}

export interface CheckupOkResult {
  kind: "ok";
  version: 1;
  checkedAt: string;
  url: string;
  finalUrl: string;
  host: string;
  items: CheckItem[];
  facts: CheckFacts;
  lenses: Record<LensKey, LensResult>;
}

export type FailureReason =
  | "dns"
  | "timeout"
  | "tls"
  | "tls_hostname"
  | "blocked_address"
  | "http_error"
  | "network";

export interface CheckupBlockedResult {
  kind: "blocked";
  version: 1;
  checkedAt: string;
  url: string;
  host: string;
  status: number;
}

export interface CheckupUnreachableResult {
  kind: "unreachable";
  version: 1;
  checkedAt: string;
  url: string;
  host: string;
  reason: FailureReason;
  status: number | null;
}

export type CheckupResult = CheckupOkResult | CheckupBlockedResult | CheckupUnreachableResult;

// ---------------------------------------------------------------- small helpers

const EVIDENCE_MAX = 200;

/** Strip control chars, collapse whitespace, cap length. Used for everything stored. */
export function clean(s: string, max = EVIDENCE_MAX): string {
  const t = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029]/g, " ");
  const collapsed = t.replace(/\s+/g, " ").trim();
  return collapsed.length > max ? collapsed.slice(0, max - 1) + "…" : collapsed;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  middot: "·",
  copy: "©",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, g: string) => {
    if (g[0] === "#") {
      const code = g[1] === "x" || g[1] === "X" ? parseInt(g.slice(2), 16) : parseInt(g.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    }
    return NAMED_ENTITIES[g.toLowerCase()] ?? m;
  });
}

/** Approximate rendered width: East Asian characters count double. */
export function displayWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += (ch.codePointAt(0) ?? 0) >= 0x1100 ? 2 : 1;
  return w;
}

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([^\s"'<>/=]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const key = m[1]!.toLowerCase();
    if (!(key in out)) out[key] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

function tags(html: string, name: string): Record<string, string>[] {
  const re = new RegExp(`<${name}\\b([^>]*)>`, "gi");
  const out: Record<string, string>[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) out.push(parseAttrs(m[1] ?? ""));
  return out;
}

// ---------------------------------------------------------------- HTML page facts

export interface ParsedPage {
  title: string;
  meta: Record<string, string>;
  links: Record<string, string>[];
  hrefs: string[];
  h1: string[];
  subheads: string[];
  jsonld: string[];
  text: string;
}

function stripToText(fragment: string): string {
  return decodeEntities(fragment.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

export function parseHtml(html: string): ParsedPage {
  const noComments = html.replace(/<!--[\s\S]*?-->/g, " ");

  const titleRaw = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(noComments)?.[1] ?? "";
  const meta: Record<string, string> = {};
  for (const a of tags(noComments, "meta")) {
    const key = (a.name || a.property || "").toLowerCase();
    if (key && !(key in meta)) meta[key] = a.content ?? "";
    if (a["http-equiv"]?.toLowerCase() === "x-robots-tag") {
      meta["x-robots-tag"] = a.content ?? "";
    }
  }
  const links = tags(noComments, "link");
  const hrefs = tags(noComments, "a")
    .map((a) => (a.href ?? "").trim())
    .filter(Boolean);

  const headings = (lvl: string) =>
    [...noComments.matchAll(new RegExp(`<${lvl}\\b[^>]*>([\\s\\S]*?)<\\/${lvl}>`, "gi"))].map((m) =>
      stripToText(m[1] ?? ""),
    );
  const h1 = headings("h1");
  const subheads = [...headings("h2"), ...headings("h3")];

  const jsonld: string[] = [];
  for (const m of noComments.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const attrs = parseAttrs(m[1] ?? "");
    if ((attrs.type ?? "").toLowerCase().trim() === "application/ld+json") jsonld.push(m[2] ?? "");
  }

  const bodyPart = /<body\b[^>]*>([\s\S]*)/i.exec(noComments)?.[1] ?? noComments.replace(/<head\b[\s\S]*?<\/head>/i, " ");
  const visible = bodyPart
    .replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<title\b[\s\S]*?<\/title>/gi, " ");
  const text = stripToText(visible);

  return { title: stripToText(titleRaw), meta, links, hrefs, h1, subheads, jsonld, text };
}

// ---------------------------------------------------------------- robots.txt (RFC 9309 subset)

export type RobotsGroups = Map<string, Array<{ allow: boolean; path: string }>>;

/** Parse robots.txt into agent → rules; consecutive user-agent lines share one group. */
export function parseRobots(txt: string): RobotsGroups {
  const groups: RobotsGroups = new Map();
  let agents: string[] = [];
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n|\r/)) {
    const line = raw.split("#", 1)[0]!.trim();
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (key === "user-agent") {
      if (!lastWasAgent) agents = [];
      const agent = val.toLowerCase();
      agents.push(agent);
      if (!groups.has(agent)) groups.set(agent, []);
      lastWasAgent = true;
    } else if (key === "allow" || key === "disallow") {
      for (const a of agents) groups.get(a)!.push({ allow: key === "allow", path: val });
      lastWasAgent = false;
    } else {
      lastWasAgent = false;
    }
  }
  return groups;
}

function ruleMatches(rulePath: string, path: string): boolean {
  const anchored = rulePath.endsWith("$");
  const body = anchored ? rulePath.slice(0, -1) : rulePath;
  const pattern = body
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(path);
}

/** Longest matching rule wins; Allow wins ties; no matching rule means allowed. */
export function robotsAllowed(groups: RobotsGroups, bot: string, path = "/"): boolean {
  const rules = groups.get(bot.toLowerCase()) ?? groups.get("*") ?? [];
  let best: { len: number; allow: boolean } | null = null;
  for (const r of rules) {
    if (!r.path || !ruleMatches(r.path, path)) continue;
    const cand = { len: r.path.length, allow: r.allow };
    if (!best || cand.len > best.len || (cand.len === best.len && cand.allow && !best.allow)) {
      best = cand;
    }
  }
  return best ? best.allow : true;
}

export const SEARCH_BOTS = ["Googlebot", "Yeti", "Bingbot"] as const;
export const AI_SEARCH_BOTS = ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "PerplexityBot"] as const;

/** Sitemap: URLs declared in robots.txt. */
export function robotsSitemaps(txt: string): string[] {
  return [...txt.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]!);
}

// ---------------------------------------------------------------- stale content

/**
 * Detect old news on the first screen.
 * Flagged when the latest year mentioned is <= currentYear - 2, or when the
 * page shows full dates but none of them is in the current or previous year.
 */
export function detectStale(text: string, currentYear: number): StaleInfo {
  const mentions: Array<{ year: number; index: number }> = [];
  const yearRe = /(?<![\d,.])(20\d{2})(?![\d,])(?!\s*원)/g;
  let m: RegExpExecArray | null;
  while ((m = yearRe.exec(text))) {
    const year = Number(m[1]);
    if (year > currentYear + 1) continue;
    const before = text.slice(Math.max(0, m.index - 16), m.index).toLowerCase();
    // copyright footers and business registration numbers are not news
    if (/(©|copyright|\(c\)|신고|번호|등록|since)/.test(before) || before.endsWith("제")) continue;
    if (text.slice(m.index + 4, m.index + 6) === "-제") continue;
    mentions.push({ year, index: m.index });
  }
  if (mentions.length === 0) return { flagged: false, latestYear: null, snippets: [] };

  const dateRe = /(?<!\d)(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?!\d)/g;
  const dateYears = [...text.matchAll(dateRe)].map((d) => Number(d[1]));

  const latestYear = Math.max(...mentions.map((x) => x.year));
  const oldByYear = latestYear <= currentYear - 2;
  const oldByDates = dateYears.length > 0 && !dateYears.some((y) => y >= currentYear - 1);
  const flagged = oldByYear || oldByDates;
  if (!flagged) return { flagged, latestYear, snippets: [] };

  const snippets: string[] = [];
  const sorted = [...mentions].filter((x) => x.year <= currentYear - 1).sort((a, b) => b.year - a.year || a.index - b.index);
  for (const x of sorted) {
    if (snippets.length >= 2) break;
    const raw = text.slice(x.index, x.index + 40);
    // cut at a natural break so the quote reads like a headline
    let snip = raw.split(/\s{2,}|[|·•▶>]/)[0]!.trim();
    const words = snip.split(" ");
    if (words.length > 4) snip = words.slice(0, 4).join(" ");
    snip = clean(snip, 40);
    if (snip && !snippets.some((s) => s.includes(snip) || snip.includes(s))) snippets.push(snip);
  }
  return { flagged, latestYear, snippets };
}

// ---------------------------------------------------------------- marketing facts

const CHANNELS: Array<[string, RegExp]> = [
  ["인스타그램", /instagram\.com\//i],
  ["네이버 블로그", /blog\.naver\.com\//i],
  ["네이버 플레이스·지도", /(map|m\.place|place)\.naver\.com\/|naver\.me\//i],
  ["네이버 예약", /booking\.naver\.com\//i],
  ["네이버 스마트스토어", /smartstore\.naver\.com\//i],
  ["유튜브", /youtube\.com\/|youtu\.be\//i],
  ["페이스북", /facebook\.com\//i],
  ["카카오톡 채널", /pf\.kakao\.com\//i],
];

const HREFLANG_NAMES: Array<[RegExp, string]> = [
  [/^en\b/i, "영어"],
  [/^zh/i, "중국어"],
  [/^ja\b/i, "일본어"],
];

export function otherLanguages(links: Record<string, string>[]): string[] {
  const out = new Set<string>();
  for (const l of links) {
    if (!(l.rel ?? "").toLowerCase().split(/\s+/).includes("alternate")) continue;
    const lang = (l.hreflang ?? "").trim();
    if (!lang || /^ko\b/i.test(lang) || lang.toLowerCase() === "x-default") continue;
    const named = HREFLANG_NAMES.find(([re]) => re.test(lang))?.[1];
    out.add(named ?? clean(lang, 20));
  }
  return [...out];
}

export function jsonldTypes(blobs: string[]): { types: string[]; errors: number } {
  const types = new Set<string>();
  let errors = 0;
  for (const blob of blobs) {
    let data: unknown;
    try {
      data = JSON.parse(blob.trim());
    } catch {
      errors++;
      continue;
    }
    const stack: unknown[] = [data];
    while (stack.length) {
      const n = stack.pop();
      if (Array.isArray(n)) stack.push(...n);
      else if (n && typeof n === "object") {
        const t = (n as Record<string, unknown>)["@type"];
        for (const x of Array.isArray(t) ? t : t ? [t] : []) types.add(clean(String(x), 60));
        for (const v of Object.values(n)) if (v && typeof v === "object") stack.push(v);
      }
    }
  }
  return { types: [...types].sort(), errors };
}

const ORG_TYPE =
  /Organization|LocalBusiness|Store|Restaurant|School|NGO|Clinic|Physician|Dentist|Hospital|Hotel|Corporation|TouristAttraction|LodgingBusiness|FoodEstablishment/;

// ---------------------------------------------------------------- scoring

const LENS_WEIGHTS: Record<LensKey, Partial<Record<RuleId, number>>> = {
  search: { R1S: 3, R4: 3, R3: 2, H1: 2, H2: 1, B2: 1, C1: 1, C2: 1, C3: 1, C4: 1, F2: 1 },
  answer: { R4: 3, B1: 3, F1: 2, D1: 2, F2: 2, C2: 1, B2: 1, Q1: 1, H2: 1 },
  ai: { R1A: 3, R4: 3, B1: 3, D1: 2, F1: 1, F2: 1, H1: 1, E1: 0.5 },
};

const POINTS: Record<ItemStatus, number | null> = { pass: 1, partial: 0.5, fail: 0, unknown: null };

export function scoreLenses(items: CheckItem[], textChars: number): Record<LensKey, LensResult> {
  const status = new Map(items.map((i) => [i.id, i.status]));
  const out = {} as Record<LensKey, LensResult>;
  for (const lens of Object.keys(LENS_WEIGHTS) as LensKey[]) {
    let got = 0;
    let total = 0;
    for (const [id, w] of Object.entries(LENS_WEIGHTS[lens]) as Array<[RuleId, number]>) {
      const p = POINTS[status.get(id) ?? "unknown"];
      if (p === null) continue;
      got += w * p;
      total += w;
    }
    const score = total ? Math.round((100 * got) / total) : 0;
    const forcedRed =
      status.get("R4") === "fail" ||
      textChars < 50 ||
      (lens === "search" && status.get("R1S") === "fail") ||
      (lens === "ai" && status.get("R1A") === "fail");
    const color: LightColor = forcedRed || score < 60 ? "red" : score < 85 ? "amber" : "green";
    out[lens] = { score, color };
  }
  return out;
}

// ---------------------------------------------------------------- the checks

export interface RuleInput {
  url: string;
  home: FetchedDoc;
  robots: FetchedDoc | null;
  sitemap: FetchedDoc | null;
  sitemapDeclared: boolean;
  llms: FetchedDoc | null;
  now: Date;
}

function hostOf(u: string): string {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return "";
  }
}

const looksLikeHtml = (s: string) => /^\s*(<!doctype|<html|<head|<body)/i.test(s);

// @MX:WARN: [AUTO] Many independent rule branches in one function (complexity > 15)
// @MX:REASON: Each branch maps to a rule id in checkup.py; keep ids/semantics aligned when editing
export function evaluate(input: RuleInput): CheckupOkResult {
  const { home, robots, sitemap, llms, now } = input;
  const page = parseHtml(home.body);
  const items: CheckItem[] = [];
  const add = (id: RuleId, status: ItemStatus, evidence: string) =>
    items.push({ id, status, evidence: clean(evidence) });

  // robots rules
  const robotsOk = robots && robots.status === 200 && !looksLikeHtml(robots.body);
  const groups = robotsOk ? parseRobots(robots.body) : new Map();
  const blockedS = SEARCH_BOTS.filter((b) => !robotsAllowed(groups, b));
  const blockedA = AI_SEARCH_BOTS.filter((b) => !robotsAllowed(groups, b));
  const rnote = `robots ${robots ? robots.status : "응답 없음"}`;
  add("R1S", blockedS.length ? "fail" : "pass", `${rnote}; 막힌 검색 로봇: ${blockedS.join(", ") || "없음"}`);
  add("R1A", blockedA.length ? "fail" : "pass", `${rnote}; 막힌 AI 검색 로봇: ${blockedA.join(", ") || "없음"}`);

  // sitemap
  const smBody = sitemap && sitemap.status === 200 ? sitemap.body : "";
  const sitemapFound = /<(urlset|sitemapindex)\b/i.test(smBody);
  add(
    "R3",
    sitemapFound && input.sitemapDeclared ? "pass" : sitemapFound ? "partial" : "fail",
    `sitemap ${sitemap ? sitemap.status : "응답 없음"}, robots 연결 ${input.sitemapDeclared ? "예" : "아니오"}`,
  );

  // noindex
  const directives = [page.meta.robots, page.meta.googlebot, page.meta["x-robots-tag"], home.headers["x-robots-tag"]]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const noindex = ["noindex", "nosnippet", "max-snippet:0"].filter((d) => directives.includes(d));
  add("R4", noindex.length ? "fail" : "pass", `robots 지시어: ${directives || "없음"}`);

  // readable text
  const chars = page.text.length;
  add("B1", chars < 100 ? "fail" : chars < 300 ? "partial" : "pass", `원본 HTML 보이는 글자 ${chars}자`);
  add(
    "B2",
    page.h1.length === 1 ? "pass" : page.h1.length === 0 ? "fail" : "partial",
    `H1 ${page.h1.length}개: ${page.h1.slice(0, 3).join(" | ") || "없음"}`,
  );

  // name tags
  const title = page.title;
  const desc = (page.meta.description ?? "").trim();
  add("C1", title && displayWidth(title) <= 60 ? "pass" : title ? "partial" : "fail", `title(${displayWidth(title)}): ${title || "없음"}`);
  add(
    "C2",
    desc && displayWidth(desc) >= 50 && displayWidth(desc) <= 160 ? "pass" : desc ? "partial" : "fail",
    `description(${displayWidth(desc)}): ${desc || "없음"}`,
  );
  const canon = page.links.find((l) => (l.rel ?? "").toLowerCase().split(/\s+/).includes("canonical"))?.href;
  add("C3", canon ? "pass" : "fail", `canonical: ${canon || "없음"}`);
  const ogTitle = page.meta["og:title"] ?? "";
  const ogImage = page.meta["og:image"] ?? "";
  add("C4", ogImage && ogTitle ? "pass" : ogImage || ogTitle ? "partial" : "fail", `og:title ${ogTitle ? "있음" : "없음"}, og:image ${ogImage ? "있음" : "없음"}`);

  // structured data
  const { types, errors } = jsonldTypes(page.jsonld);
  const org = types.filter((t) => ORG_TYPE.test(t));
  add(
    "D1",
    org.length && !errors ? "pass" : org.length ? "partial" : "fail",
    `JSON-LD ${page.jsonld.length}개, 오류 ${errors}개, 타입: ${types.slice(0, 8).join(", ") || "없음"}`,
  );
  const questions = page.subheads.filter((h) => /\?\s*$|(나요|까요|인가요|있나요|되나요)\s*\??$/.test(h));
  const hasFaq = types.some((t) => t === "FAQPage" || t === "QAPage");
  add("Q1", hasFaq || questions.length >= 2 ? "pass" : questions.length ? "partial" : "fail", `FAQ ${hasFaq ? "있음" : "없음"}, 질문형 소제목 ${questions.length}개`);

  // AI guide file
  const llmsFound = !!llms && llms.status === 200 && llms.body.trim().length > 0 && !looksLikeHtml(llms.body);
  add("E1", llmsFound ? "pass" : "fail", `llms ${llms ? llms.status : "응답 없음"}`);

  // https / mobile
  add("H1", home.finalUrl.startsWith("https://") ? "pass" : "fail", `최종 주소 ${home.finalUrl}`);
  add("H2", "viewport" in page.meta ? "pass" : "fail", `viewport ${"viewport" in page.meta ? "있음" : "없음"}`);

  // key facts
  const text = page.text;
  const telLink = page.hrefs.some((h) => h.toLowerCase().startsWith("tel:"));
  const phones = [...new Set(text.match(/(?<!\d)0\d{1,2}[-. )]\d{3,4}[-. ]\d{4}(?!\d)|(?<!\d)1[5-9]\d{2}-\d{4}(?!\d)/g) ?? [])].slice(0, 3);
  const priceMentions = (text.match(/\d[\d,]*\s*원|₩\s*\d[\d,]*/g) ?? []).length;
  const hoursMention = /운영\s*시간|영업\s*시간|이용\s*시간|오픈|open|\d{1,2}:\d{2}\s*[~\-–]/i.test(text);
  const addressWord =
    /(특별자치도|특별자치시|특별시|광역시|[가-힣]+도\s[가-힣]+[시군])|[가-힣]+[시군구]\s[가-힣0-9]+[읍면동]|[가-힣0-9]+[로길]\s?\d+/.test(text);
  const facts = [priceMentions > 0, hoursMention, telLink || phones.length > 0, addressWord];
  const factCount = facts.filter(Boolean).length;
  add(
    "F1",
    factCount >= 3 ? "pass" : factCount > 0 ? "partial" : "fail",
    `요금 ${priceMentions ? "있음" : "없음"}, 시간 ${hoursMention ? "있음" : "없음"}, 전화 ${telLink || phones.length ? "있음" : "없음"}, 주소 ${addressWord ? "있음" : "없음"}`,
  );

  // stale content
  const stale = detectStale(text, now.getFullYear());
  add(
    "F2",
    stale.latestYear === null ? "unknown" : stale.flagged ? "fail" : "pass",
    stale.latestYear === null ? "연도 표기 없음" : `가장 최근 연도 ${stale.latestYear}${stale.snippets.length ? `: ${stale.snippets.join(" / ")}` : ""}`,
  );

  const channels = CHANNELS.filter(([, re]) => page.hrefs.some((h) => re.test(h))).map(([n]) => n);
  const siteName = clean(page.meta["og:site_name"] ?? "", 60);

  return {
    kind: "ok",
    version: 1,
    checkedAt: now.toISOString(),
    url: input.url,
    finalUrl: clean(home.finalUrl, 300),
    host: hostOf(home.finalUrl),
    items,
    facts: {
      title: clean(title),
      description: clean(desc),
      siteName,
      textChars: chars,
      h1Count: page.h1.length,
      telLink,
      phones: phones.map((p) => clean(p, 20)),
      priceMentions,
      hoursMention,
      addressWord,
      channels,
      languages: otherLanguages(page.links),
      jsonldTypes: types.slice(0, 12),
      jsonldErrors: errors,
      stale,
      searchBotsBlocked: blockedS,
      aiBotsBlocked: blockedA,
      robotsStatus: robots ? robots.status : null,
      sitemapFound,
      llmsFound,
    },
    lenses: scoreLenses(items, chars),
  };
}

/** Access-block page (overseas / robot blocking) instead of the real home page. */
export function isAccessBlockPage(doc: FetchedDoc): boolean {
  if (doc.headers["cf-mitigated"]) return true;
  if (![401, 403, 429, 451, 503].includes(doc.status)) return false;
  return /접근이?\s*(제한|차단|거부)|차단되었습니다|Access (is )?(restricted|denied)|has been blocked|Forbidden|Just a moment\.\.\.|Attention Required|challenge-platform/i.test(
    doc.body.slice(0, 200_000),
  );
}

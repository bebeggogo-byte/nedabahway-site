/**
 * Owner-facing on-screen summary (총평). Pure: stored result → plain Korean.
 *
 * Wording rules (see sample-v2 "설계 원칙"):
 * - no scores/numbers for lenses, no jargon (SEO/AEO/GEO, file names, tag names)
 * - polite, hedged ("~할 수 있습니다"), never claims rankings or AI citation
 * - always one strength, one thing to try right now
 */
import type { CheckItem, CheckupResult, CheckupOkResult, LensKey, LightColor, RuleId } from "./rules";

export const LENS_LABELS: Record<LensKey, string> = {
  search: "검색에 잘 나오기",
  answer: "손님 질문에 답하기",
  ai: "AI 추천에 나오기",
};

export const SUMMARY_NOTE = "간이 진단은 첫 화면 원본만 읽습니다. 정밀 보고서에서 실제 화면을 열어 다시 확인합니다.";

export interface Fix {
  title: string;
  why: string;
}

export interface OkSummary {
  kind: "ok";
  siteLabel: string;
  verdict: string;
  lights: Array<{ label: string; color: LightColor }>;
  fixCount: number;
  topFixes: Fix[];
  strength: string;
  tryNow: string;
  note: string;
}

export interface ProblemSummary {
  kind: "blocked" | "unreachable";
  siteLabel: string;
  title: string;
  message: string;
  advice: string;
  note: string;
}

export type OwnerSummary = OkSummary | ProblemSummary;

// ---------------------------------------------------------------- helpers

/** Pick a Korean particle by the final syllable; non-Hangul endings get "A(B)". */
function particle(word: string, withFinal: string, withoutFinal: string): string {
  const code = word.trim().slice(-1).charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 === 0 ? withoutFinal : withFinal;
  return `${withFinal}(${withoutFinal})`;
}
const objectParticle = (w: string) => particle(w, "을", "를");
const subjectParticle = (w: string) => particle(w, "이", "가");

function siteNameFrom(result: CheckupOkResult): string {
  if (result.facts.siteName) return result.facts.siteName;
  const first = result.facts.title.split(/\s[|\-–—:·]\s|[|]/)[0]?.trim() ?? "";
  if (first && first.length <= 30) return first;
  return result.host.replace(/^www\./, "");
}

function listKo(words: string[]): string {
  return words.join("·");
}

// ---------------------------------------------------------------- fixes

function staleFix(r: CheckupOkResult): Fix {
  const { latestYear, snippets } = r.facts.stale;
  const yearsAgo = latestYear !== null ? new Date(r.checkedAt).getFullYear() - latestYear : 0;
  const title =
    yearsAgo >= 2 ? `첫 화면에 ${yearsAgo}년 전 소식이 걸려 있습니다` : "첫 화면 소식이 오래되어 보입니다";
  const quoted = snippets.map((s) => `"${s}"`).join(", ");
  return {
    title,
    why: `${quoted ? `${quoted} 소식이 그대로입니다. ` : ""}손님과 AI가 지금 정보로 받아들일 수 있습니다.`,
  };
}

function nameTagFix(st: Map<RuleId, CheckItem["status"]>): Fix {
  const t = st.get("C1");
  const d = st.get("C2");
  if (t === "fail" && d === "fail") {
    return { title: "검색결과에 쓰일 제목과 설명이 비어 있습니다", why: "검색엔진이 아무 글이나 골라 대신 보여 줄 수 있습니다." };
  }
  if (t === "fail") {
    return { title: "검색결과에 쓰일 제목이 비어 있습니다", why: "무엇을 하는 곳인지 검색결과에서 한눈에 보이지 않을 수 있습니다." };
  }
  if (d === "fail") {
    return { title: "검색결과에 쓰일 설명 문구가 비어 있습니다", why: "검색엔진이 아무 글이나 골라 대신 보여 줄 수 있습니다." };
  }
  if (t === "partial") {
    return { title: "검색결과 제목이 길어 잘릴 수 있습니다", why: "'지역 + 하는 일 + 상호' 순서로 짧게 줄이면 한눈에 들어옵니다." };
  }
  return { title: "검색결과 설명 문구의 길이가 맞지 않습니다", why: "너무 짧거나 길면 검색엔진이 다른 글로 바꿔 보여 줄 수 있습니다." };
}

function keyFactsFix(r: CheckupOkResult): Fix {
  const f = r.facts;
  const missing = [
    f.priceMentions === 0 ? "요금" : null,
    !f.hoursMention ? "운영시간" : null,
    !f.telLink && f.phones.length === 0 ? "전화" : null,
    !f.addressWord ? "주소" : null,
  ].filter((x): x is string => !!x);
  const list = missing.length ? listKo(missing) : "요금·운영시간·전화";
  return {
    title: `${list}${subjectParticle(list)} 첫 화면 글로 적혀 있지 않습니다`,
    why: "메뉴에 따로 있더라도 첫 화면 글에 없으면 손님과 AI가 다른 사이트의 정보를 볼 수 있습니다.",
  };
}

const OTHER_FIXES: Partial<Record<RuleId, (s: CheckItem["status"]) => Fix>> = {
  R4: () => ({
    title: "첫 화면에 '검색에 내보내지 말라'는 표시가 붙어 있습니다",
    why: "이 표시가 있으면 네이버·구글 검색결과에서 빠질 수 있습니다. 가장 먼저 제작사에 확인해 보세요.",
  }),
  R1S: () => ({
    title: "검색 로봇이 들어오지 못하게 막혀 있습니다",
    why: "네이버·구글이 홈페이지를 읽지 못하면 검색에 잘 나오지 않을 수 있습니다.",
  }),
  R1A: () => ({
    title: "AI 검색 로봇이 들어오지 못하게 막혀 있습니다",
    why: "ChatGPT·Perplexity 같은 AI가 홈페이지 내용을 참고하지 못할 수 있습니다.",
  }),
  B2: () => ({
    title: "첫 화면의 대표 제목이 없거나 여러 개입니다",
    why: "무엇을 하는 곳인지 한 줄로 전달되지 않을 수 있습니다.",
  }),
  D1: () => ({
    title: "상호·주소·전화를 기계가 읽는 업체 정보표가 없습니다",
    why: "검색엔진과 AI가 업체 정보를 다른 곳에서 가져올 수 있습니다.",
  }),
  H1: () => ({
    title: "보안 연결(자물쇠 표시)이 되어 있지 않습니다",
    why: "브라우저에 '안전하지 않음' 표시가 떠 손님이 나갈 수 있습니다.",
  }),
  H2: () => ({
    title: "휴대폰 화면 맞춤 설정이 없습니다",
    why: "휴대폰에서 글씨가 작게 보일 수 있습니다. 휴대폰으로 직접 열어 확인해 보세요.",
  }),
  C4: () => ({
    title: "카카오톡으로 공유할 때 쓸 대표 사진·제목이 지정돼 있지 않습니다",
    why: "링크를 보내면 사진 없이 뜰 수 있습니다.",
  }),
  R3: () => ({
    title: "검색엔진에 건네는 페이지 목록이 없습니다",
    why: "새 소식이 검색에 늦게 반영될 수 있습니다.",
  }),
  Q1: () => ({
    title: "손님이 자주 묻는 질문과 답이 없습니다",
    why: "질문에 바로 답하는 문장이 있으면 검색과 AI가 뽑아 쓰기 쉬워질 수 있습니다.",
  }),
  C3: () => ({
    title: "대표 주소 표시가 없습니다",
    why: "같은 페이지가 여러 주소로 나뉘어 보일 수 있습니다.",
  }),
  E1: () => ({
    title: "AI용 사이트 안내 파일이 없습니다",
    why: "아직 효과가 검증되지 않아 가장 나중에 해도 됩니다.",
  }),
};

/** Order of "other" fixes: most damaging first. */
const OTHER_ORDER: RuleId[] = ["R1A", "D1", "H1", "H2", "C4", "B2", "R3", "Q1", "C3", "E1"];

const isProblem = (s: CheckItem["status"] | undefined) => s === "fail" || s === "partial";

// @MX:NOTE: [AUTO] Fix priority: hard blockers (noindex, search bots blocked) → stale → empty text → name tags → key facts → others
export function orderedFixes(r: CheckupOkResult): Fix[] {
  const st = new Map(r.items.map((i) => [i.id, i.status]));
  const fixes: Fix[] = [];
  // Hard blockers make every other fix pointless, so they go first (deviation noted in report).
  if (st.get("R4") === "fail") fixes.push(OTHER_FIXES.R4!("fail"));
  if (st.get("R1S") === "fail") fixes.push(OTHER_FIXES.R1S!("fail"));
  if (st.get("F2") === "fail") fixes.push(staleFix(r));
  if (st.get("B1") === "fail") {
    fixes.push({
      title: "네이버·구글·AI가 읽어 갈 글이 거의 없습니다",
      why: "첫 화면 원본에서 읽을 수 있는 글이 거의 없습니다. 화면을 그리는 방식 때문일 수 있어 제작사 확인이 필요합니다.",
    });
  } else if (st.get("B1") === "partial") {
    fixes.push({
      title: "첫 화면 글이 적습니다",
      why: "검색과 AI가 무엇을 하는 곳인지 알아보기 어려울 수 있습니다.",
    });
  }
  if (isProblem(st.get("C1")) || isProblem(st.get("C2"))) fixes.push(nameTagFix(st));
  if (isProblem(st.get("F1"))) fixes.push(keyFactsFix(r));
  for (const id of OTHER_ORDER) {
    if (isProblem(st.get(id))) fixes.push(OTHER_FIXES[id]!(st.get(id)!));
  }
  return fixes;
}

function countFixes(r: CheckupOkResult): number {
  return r.items.filter((i) => isProblem(i.status)).length;
}

// ---------------------------------------------------------------- verdict / strength

function verdictFor(r: CheckupOkResult): string {
  const st = new Map(r.items.map((i) => [i.id, i.status]));
  const colors = Object.values(r.lenses).map((l) => l.color);
  if (st.get("R4") === "fail") {
    return "홈페이지에 '검색에 내보내지 말라'는 표시가 있어 검색결과에서 빠질 수 있습니다.";
  }
  if (r.facts.textChars < 50) {
    return "사람 눈에는 홈페이지가 보일 수 있지만, 네이버·구글·AI가 읽어 가는 글은 거의 비어 있습니다.";
  }
  if (st.get("R1S") === "fail") {
    return "검색 로봇이 막혀 있어 네이버·구글에 홈페이지가 잘 나오지 않을 수 있습니다.";
  }
  if (colors.filter((c) => c === "red").length >= 2) {
    return "기본 바탕이 약해 검색과 AI가 홈페이지를 제대로 소개하기 어려울 수 있습니다.";
  }
  if (st.get("F2") === "fail") {
    return "홈페이지는 읽히지만, 첫 화면 소식이 오래되어 손님과 AI가 지난 정보를 지금 정보로 받아들일 수 있습니다.";
  }
  if (colors.every((c) => c === "green")) {
    return "기본은 잘 갖춰져 있습니다. 몇 가지만 다듬으면 됩니다.";
  }
  return "기본은 갖춰져 있고, 고치면 더 잘 보일 수 있는 곳이 몇 군데 있습니다.";
}

function strengthFor(r: CheckupOkResult): string {
  const st = new Map(r.items.map((i) => [i.id, i.status]));
  const f = r.facts;
  if (st.get("R1S") === "pass" && st.get("R1A") === "pass" && f.textChars >= 50) {
    return "네이버·구글·ChatGPT·Perplexity가 모두 들어올 수 있게 열려 있습니다. 기본 문은 열려 있으니, 안을 채우면 됩니다.";
  }
  if (f.channels.length > 0) {
    const ch = listKo(f.channels.slice(0, 3));
    return `${ch}${subjectParticle(ch)} 홈페이지에 연결돼 있습니다. 손님이 다른 채널로 이어질 길이 있습니다.`;
  }
  if (f.languages.length > 0) {
    return `${listKo(f.languages)} 안내가 있어 외국인 손님도 찾아올 수 있습니다.`;
  }
  if (st.get("D1") === "pass") {
    return "업체 정보표가 들어 있어 검색엔진이 업체를 알아보기 쉬울 수 있습니다.";
  }
  if (st.get("C1") === "pass") {
    return "검색결과에 쓰일 제목이 지정돼 있습니다. 이 제목을 기준으로 나머지를 채우면 됩니다.";
  }
  if (st.get("H1") === "pass") {
    return "보안 연결(자물쇠 표시)이 되어 있어 손님이 안심하고 들어올 수 있습니다.";
  }
  return "홈페이지가 정상적으로 열립니다. 고칠 곳을 하나씩 채우면 됩니다.";
}

// ---------------------------------------------------------------- blocked / unreachable

const UNREACHABLE_MESSAGES: Record<string, { title: string; message: string; advice: string }> = {
  dns: {
    title: "홈페이지 주소를 찾지 못했습니다",
    message: "입력하신 주소로 연결되는 홈페이지를 찾지 못했습니다.",
    advice: "주소에 오타가 없는지, 도메인 기간이 끝나지 않았는지 확인해 주세요.",
  },
  timeout: {
    title: "홈페이지가 제때 응답하지 않았습니다",
    message: "정해진 시간 안에 홈페이지 첫 화면을 받지 못했습니다. 손님에게도 느리게 열릴 수 있습니다.",
    advice: "잠시 뒤 다시 시도해 보시고, 계속 같으면 호스팅 업체에 속도를 확인해 달라고 요청해 보세요.",
  },
  tls_hostname: {
    title: "보안 인증서가 이 주소와 맞지 않습니다",
    message:
      "홈페이지의 보안 인증서가 입력하신 주소용이 아닙니다. 방문하는 손님의 브라우저에도 '안전하지 않음' 경고가 뜨는 실제 문제입니다.",
    advice: "제작사나 호스팅 업체에 '보안 인증서가 이 주소와 맞지 않는다'고 그대로 전달해 주세요.",
  },
  tls: {
    title: "보안 인증서에 문제가 있어 연결하지 못했습니다",
    message: "보안 연결을 확인하지 못했습니다. 일부 휴대폰이나 브라우저에서 경고가 뜰 수 있습니다.",
    advice: "제작사나 호스팅 업체에 보안 인증서(만료·설치 상태)를 확인해 달라고 요청해 주세요.",
  },
  http_error: {
    title: "홈페이지가 오류 화면을 돌려주었습니다",
    message: "첫 화면 대신 오류 응답을 받았습니다. 손님에게도 같은 오류가 보일 수 있습니다.",
    advice: "휴대폰으로 직접 열어 보시고, 오류가 보이면 제작사에 확인해 주세요.",
  },
  blocked_address: {
    title: "이 주소는 진단할 수 없습니다",
    message: "공개된 인터넷 주소가 아니어서 진단하지 않았습니다.",
    advice: "누구나 접속할 수 있는 홈페이지 주소를 입력해 주세요.",
  },
  network: {
    title: "홈페이지에 연결하지 못했습니다",
    message: "홈페이지 서버와 연결이 되지 않았습니다.",
    advice: "주소가 맞는지 확인하시고, 잠시 뒤 다시 시도해 주세요.",
  },
};

// ---------------------------------------------------------------- entry point

// @MX:ANCHOR: [AUTO] Converts any stored result into the owner-facing summary
// @MX:REASON: Used by the checkup API for fresh and cached results; output wording is a product contract
export function buildSummary(result: CheckupResult, company?: string | null): OwnerSummary {
  const label = (company ?? "").trim();
  if (result.kind === "blocked") {
    return {
      kind: "blocked",
      siteLabel: label || result.host,
      title: "홈페이지가 진단 접속을 막았습니다",
      message:
        "홈페이지가 '접근이 제한되었습니다' 같은 화면을 돌려주었습니다. 해외에서 들어오는 접속이나 자동 접속을 막아 두었을 수 있습니다. 같은 설정 때문에 검색엔진과 AI도 막힐 수 있습니다.",
      advice: "홈페이지 제작사나 관리 업체에 '해외·로봇 접속 차단 설정이 있는지' 물어봐 주세요.",
      note: SUMMARY_NOTE,
    };
  }
  if (result.kind === "unreachable") {
    const m = UNREACHABLE_MESSAGES[result.reason] ?? UNREACHABLE_MESSAGES.network!;
    return { kind: "unreachable", siteLabel: label || result.host, ...m, note: SUMMARY_NOTE };
  }

  const name = label || siteNameFrom(result);
  return {
    kind: "ok",
    siteLabel: name,
    verdict: verdictFor(result),
    lights: (Object.keys(LENS_LABELS) as LensKey[]).map((k) => ({
      label: LENS_LABELS[k],
      color: result.lenses[k].color,
    })),
    fixCount: countFixes(result),
    topFixes: orderedFixes(result).slice(0, 3),
    strength: strengthFor(result),
    tryNow: `휴대폰으로 네이버와 구글에서 "${name}"${objectParticle(name)} 검색해 보세요. 검색결과의 제목과 설명이 대표님이 원하는 문구인지 보시면 됩니다.`,
    note: SUMMARY_NOTE,
  };
}

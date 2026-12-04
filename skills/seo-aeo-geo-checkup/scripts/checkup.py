#!/usr/bin/env python3
"""SEO / AEO / GEO checkup for a public website.

Reads only what any visitor can see (home page, robots.txt, sitemap, llms.txt,
response headers) and writes three files:

  owner-summary.md   one page for the business owner, in plain Korean
  handoff.md         technical diagnosis to attach when requesting work
  raw.json           every measurement behind the verdicts

Usage:
  python3 checkup.py example.co.kr
  python3 checkup.py example.co.kr --out ./results
  python3 checkup.py example.co.kr --no-render     (skip the headless browser)

Standard library only. The JavaScript-rendering comparison uses Playwright
when it is installed (Node or Python) and is skipped otherwise.
"""
import argparse
import datetime
import json
import os
import re
import shutil
import ssl
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser

VERSION = "1.0.0"
BROWSER_UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/131.0 Safari/537.36")
SEARCH_BOTS = {
    "Googlebot": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Yeti": "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
    "Bingbot": "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
}
AI_BOTS = {
    "OAI-SearchBot": "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
    "ChatGPT-User": "Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
    "Claude-SearchBot": "Mozilla/5.0 (compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)",
    "PerplexityBot": "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
}
# Blocking training-only bots is a legitimate owner choice: reported, never penalised.
TRAINING_BOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Applebot-Extended"]

# rule: (severity, owner, lenses, weight, plain explanation, how to ask, done when, how to verify)
# severity S1 = disappears from search/AI, S2 = large loss, S3 = quality, S4 = polish
OWNER_STAFF, OWNER_DEV, OWNER_HOST, OWNER_CEO = "직원(콘텐츠 담당)", "제작사·개발자", "호스팅·서버 관리자", "대표님 직접"
RULES = {
    "R1S": ("S1", OWNER_DEV, ("SEO",), 3,
            "구글·네이버 검색 로봇이 사이트에 들어오지 못하게 막혀 있습니다.",
            "robots.txt에서 구글(Googlebot)·네이버(Yeti)·빙(Bingbot) 차단을 풀어 주세요.",
            "robots.txt에서 세 검색 로봇 모두 첫 화면('/') 접근 허용", "curl {o}/robots.txt"),
    "R1A": ("S1", OWNER_DEV, ("GEO",), 3,
            "ChatGPT·Claude·Perplexity 같은 AI 검색 로봇이 막혀 있습니다.",
            "robots.txt에서 AI 검색 로봇(OAI-SearchBot, ChatGPT-User, Claude-SearchBot, PerplexityBot) 차단을 풀어 주세요. "
            "학습용 로봇(GPTBot 등)은 그대로 막아 둬도 됩니다.",
            "robots.txt에서 AI 검색 로봇 4종 모두 '/' 허용", "curl {o}/robots.txt"),
    "R2S": ("S1", OWNER_HOST, ("SEO",), 3,
            "설정 파일은 열려 있는데, 서버 방화벽이 검색 로봇을 문 앞에서 돌려보냅니다.",
            "호스팅이나 Cloudflare의 봇 차단 설정에서 구글·네이버·빙 검색 로봇을 허용해 주세요.",
            "검색 로봇 User-Agent 요청이 200 응답",
            "curl -A 'Mozilla/5.0 (compatible; Googlebot/2.1)' -o /dev/null -w '%{{http_code}}' {u}"),
    "R2A": ("S1", OWNER_HOST, ("GEO",), 3,
            "설정 파일은 열려 있는데, 서버 방화벽이 AI 검색 로봇을 문 앞에서 돌려보냅니다.",
            "호스팅이나 Cloudflare의 'AI 봇 차단' 설정에서 AI 검색 로봇(OAI-SearchBot 등)을 허용해 주세요.",
            "AI 검색 로봇 User-Agent 요청이 200 응답",
            "curl -A 'Mozilla/5.0 (compatible; OAI-SearchBot/1.0)' -o /dev/null -w '%{{http_code}}' {u}"),
    "R3": ("S2", OWNER_DEV, ("SEO",), 2,
           "검색엔진에 건네는 페이지 목록(사이트맵)이 없거나 연결되지 않았습니다.",
           "sitemap.xml을 만들고 robots.txt에 'Sitemap: 주소' 한 줄을 넣어 주세요.",
           "sitemap.xml 200 응답, robots.txt에 Sitemap 줄 존재", "curl -I {o}/sitemap.xml"),
    "R5": ("S2", OWNER_DEV, ("SEO",), 2,
           "페이지 목록(사이트맵)에 열리지 않거나 막혀 있는 주소가 섞여 있습니다.",
           "사이트맵에서 열리지 않거나 robots.txt로 막힌 주소를 정리해 주세요.",
           "사이트맵 표본 주소가 모두 200이고 robots.txt에 막히지 않음", "이 점검을 다시 실행해 R5 통과 확인"),
    "R4": ("S1", OWNER_DEV, ("SEO", "AEO", "GEO"), 3,
           "첫 화면에 '검색에 내보내지 말라'는 표시(noindex)가 붙어 있습니다. 가장 급합니다.",
           "첫 화면의 noindex·nosnippet 표시를 지워 주세요. 사이트 개편 때 남은 경우가 많습니다.",
           "페이지 소스와 X-Robots-Tag 헤더에 noindex·nosnippet 없음", "curl -sI {u} 및 페이지 소스 확인"),
    "B1": ("S1", OWNER_DEV, ("AEO", "GEO"), 3,
           "AI 로봇이 보면 화면이 거의 비어 있습니다. 내용이 브라우저에서만 그려지기 때문입니다.",
           "본문과 대표 제목이 원본 HTML에 바로 나오도록 서버 렌더링(SSR)이나 정적 생성으로 바꿔 주세요.",
           "자바스크립트를 끈 상태에서도 대표 제목과 본문 첫 단락이 보임", "curl -s {u} 결과에 본문 문장이 그대로 보임"),
    "B2": ("S3", OWNER_STAFF, ("SEO", "AEO"), 1,
           "첫 화면의 대표 제목(H1)이 없거나 여러 개입니다.",
           "첫 화면 대표 제목(H1)을 '무엇을 하는 곳인지'가 드러나게 하나만 두세요.",
           "페이지당 H1 1개", "이 점검을 다시 실행해 B2 통과 확인"),
    "C1": ("S3", OWNER_STAFF, ("SEO",), 1,
           "검색 결과에 나오는 제목이 없거나 너무 길어 잘립니다.",
           "페이지 제목을 '지역 + 서비스 + 상호' 순서로 한글 30자 안쪽으로 바꿔 주세요.",
           "title 표시 폭 60 이하(한글 30자 안팎)", "이 점검을 다시 실행해 C1 통과 확인"),
    "C2": ("S3", OWNER_STAFF, ("SEO", "AEO"), 1,
           "검색 결과 제목 아래 설명 문구가 없거나 길이가 맞지 않습니다.",
           "설명 문구(meta description)를 한글 40~80자로, 지역·서비스·강점이 앞에 오게 다시 써 주세요.",
           "description 표시 폭 50~160", "이 점검을 다시 실행해 C2 통과 확인"),
    "C3": ("S2", OWNER_DEV, ("SEO",), 1,
           "같은 페이지가 여러 주소로 보일 때 쓰는 '대표 주소' 표시가 없습니다.",
           "각 페이지에 자기 주소를 가리키는 canonical 태그를 넣어 주세요.",
           "rel=canonical이 현재 주소를 가리킴", "페이지 소스의 rel=canonical 확인"),
    "C4": ("S3", OWNER_STAFF, ("SEO",), 1,
           "카카오톡·SNS에 링크를 붙이면 대표 이미지가 나오지 않습니다.",
           "공유용 대표 이미지(og:image, 1200×630 이상)를 지정해 주세요.",
           "og:image 지정", "카카오톡에 링크를 붙여 미리보기 확인"),
    "D1": ("S2", OWNER_DEV, ("AEO", "GEO"), 2,
           "검색엔진과 AI에 '우리가 누구인지'(상호·주소·전화) 알려 주는 정보표가 없거나 오류가 있습니다.",
           "Organization(매장이면 LocalBusiness) 구조화 데이터(JSON-LD)를 넣고 상호·주소·전화를 화면과 똑같이 맞춰 주세요.",
           "JSON-LD가 오류 없이 읽히고 Organization 계열 타입 존재", "Google 리치 결과 테스트에 주소 입력"),
    "Q1": ("S3", OWNER_STAFF, ("AEO",), 1,
           "손님이 자주 묻는 질문에 바로 답하는 구성이 없습니다. 답변 엔진이 뽑아 갈 문장이 부족합니다.",
           "자주 묻는 질문 5개와 짧은 답을 질문형 소제목으로 넣어 주세요(가격, 위치, 시간, 대상, 차별점).",
           "질문형 소제목 2개 이상 또는 FAQPage 구조화 데이터", "이 점검을 다시 실행해 Q1 통과 확인"),
    "E1": ("S4", OWNER_DEV, ("GEO",), 0.5,
           "AI용 사이트 안내문(llms.txt)이 없습니다. 아직 신생 관례라 급하지 않습니다.",
           "사이트 소개와 핵심 페이지 링크를 담은 llms.txt를 사이트 맨 위 경로에 올려 주세요.",
           "/llms.txt 200 응답", "curl {o}/llms.txt"),
    "H1": ("S1", OWNER_HOST, ("SEO", "AEO", "GEO"), 2,
           "보안 연결(HTTPS)이나 모바일 화면 설정에 문제가 있습니다.",
           "HTTPS 인증서와 모바일 viewport 설정을 확인해 주세요.",
           "HTTPS 정상, viewport 존재", "휴대폰으로 접속해 자물쇠 표시와 화면 맞춤 확인"),
    "H3": ("S3", OWNER_HOST, (), 1,
           "보안 설정(보안 헤더) 일부가 빠져 있거나 서버 정보가 드러납니다.",
           "보안 헤더 5종(HSTS, CSP, nosniff, X-Frame-Options, Referrer-Policy)을 넣고 서버 버전 노출을 꺼 주세요.",
           "보안 헤더 5종 존재, 버전 노출 없음", "curl -sI {u}"),
    "H4": ("S4", OWNER_STAFF, ("SEO",), 0.5,
           "사진 설명(alt)이 빠진 이미지가 있습니다.",
           "정보를 담은 사진마다 무엇을 보여 주는지 짧은 설명(alt)을 넣어 주세요.",
           "정보 이미지 전부 alt 있음", "이 점검을 다시 실행해 H4 통과 확인"),
}
TITLES = {
    "R1S": "robots.txt가 검색 로봇을 막지 않는다", "R1A": "robots.txt가 AI 검색 로봇을 막지 않는다",
    "R2S": "검색 로봇이 실제로 접속된다(방화벽·CDN)", "R2A": "AI 검색 로봇이 실제로 접속된다(방화벽·CDN)",
    "R3": "사이트맵이 있고 robots.txt에 연결돼 있다", "R5": "사이트맵 주소가 열리고 막혀 있지 않다",
    "R4": "noindex·nosnippet이 없다", "B1": "자바스크립트 없이 본문이 읽힌다", "B2": "대표 제목(H1)이 하나다",
    "C1": "title이 있고 잘리지 않는다", "C2": "meta description이 적절하다", "C3": "canonical이 있다",
    "C4": "공유 이미지(og:image)가 있다", "D1": "기관·업체 구조화 데이터가 올바르다",
    "Q1": "질문과 답 구성이 있다", "E1": "llms.txt가 있다", "H1": "HTTPS와 모바일 설정",
    "H3": "보안 헤더와 버전 노출", "H4": "이미지 설명(alt)",
}
LENS_INFO = {
    "SEO": ("검색엔진 최적화", "검색 결과 목록에 우리 링크가 나오는가"),
    "AEO": ("답변 엔진 최적화", "질문하면 바로 나오는 답에 우리 내용이 뽑히는가"),
    "GEO": ("생성형 AI 최적화", "ChatGPT·Gemini·Perplexity 답변에 우리 이름이 출처로 나오는가"),
}
SEV_LABEL = {"S1": "치명", "S2": "높음", "S3": "보통", "S4": "낮음"}


# ---------------------------------------------------------------- fetching

def _ssl_context():
    cafile = os.environ.get("SSL_CERT_FILE") or os.environ.get("REQUESTS_CA_BUNDLE")
    return ssl.create_default_context(cafile=cafile) if cafile else ssl.create_default_context()


CTX = _ssl_context()


def fetch(url, ua=BROWSER_UA, method="GET", limit=3_000_000):
    """Return (status or None, headers, text, final_url). Network errors never raise."""
    req = urllib.request.Request(url, method=method, headers={
        "User-Agent": ua, "Accept": "text/html,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.5"})
    try:
        with urllib.request.urlopen(req, timeout=20, context=CTX) as r:
            body = r.read(limit) if method == "GET" else b""
            return r.status, dict(r.headers), body.decode("utf-8", "replace"), r.geturl()
    except urllib.error.HTTPError as e:
        try:
            body = e.read(200_000).decode("utf-8", "replace")
        except Exception:
            body = ""
        return e.code, dict(e.headers or {}), body, url
    except Exception as e:
        return None, {}, "{}: {}".format(type(e).__name__, e), url


class Page(HTMLParser):
    """Collects the head metadata, headings, JSON-LD and visible text of one HTML page."""

    SKIP = {"script", "style", "noscript", "template", "svg"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self.h1, self.subheads = "", [], []
        self.meta, self.links, self.jsonld = {}, [], []
        self.anchors, self.lang = [], ""
        self.imgs = self.imgs_noalt = 0
        self._stack, self._buf, self._ld, self._text = [], [], False, []

    def handle_starttag(self, tag, attrs):
        a = {k: (v or "") for k, v in attrs}
        if tag not in ("meta", "link", "img", "br", "hr", "input", "source"):
            self._stack.append(tag)
        if tag == "meta":
            key = (a.get("name") or a.get("property") or "").lower()
            if key:
                self.meta[key] = a.get("content", "")
        elif tag == "link":
            self.links.append(a)
        elif tag == "a" and a.get("href"):
            self.anchors.append(a["href"].strip())
        elif tag == "html":
            self.lang = a.get("lang", "")
        elif tag == "img":
            self.imgs += 1
            if not a.get("alt", "").strip():
                self.imgs_noalt += 1
        if tag in ("title", "h1", "h2", "h3", "script"):
            self._buf = []
        if tag == "script":
            self._ld = a.get("type", "").lower() == "application/ld+json"

    def handle_endtag(self, tag):
        text = re.sub(r"\s+", " ", "".join(self._buf)).strip()
        if tag == "title" and not self.title:
            self.title = text
        elif tag == "h1":
            self.h1.append(text)
        elif tag in ("h2", "h3"):
            self.subheads.append(text)
        elif tag == "script" and self._ld:
            self.jsonld.append("".join(self._buf))
            self._ld = False
        if tag in self._stack:
            while self._stack and self._stack.pop() != tag:
                pass

    def handle_data(self, data):
        self._buf.append(data)
        if not self.SKIP.intersection(self._stack) and "head" not in self._stack:
            self._text.append(data)

    def visible_text(self):
        return re.sub(r"\s+", " ", " ".join(self._text)).strip()


# ---------------------------------------------------------------- marketing facts

CHANNELS = {
    "인스타그램": r"instagram\.com/",
    "페이스북": r"facebook\.com/",
    "유튜브": r"youtube\.com/|youtu\.be/",
    "네이버 블로그": r"blog\.naver\.com/",
    "카카오톡 채널": r"pf\.kakao\.com/|kakao\.com/_",
    "틱톡": r"tiktok\.com/",
    "네이버 플레이스·지도": r"(map|m\.place|place)\.naver\.com/|naver\.me/",
    "네이버 예약": r"booking\.naver\.com/",
    "네이버 스마트스토어": r"smartstore\.naver\.com/",
    "구글 지도": r"google\.[a-z.]+/maps|goo\.gl/maps|maps\.app\.goo\.gl",
    "트립어드바이저": r"tripadvisor\.",
    "클룩·KKday·마이리얼트립": r"klook\.com|kkday\.com|myrealtrip\.com",
}
LANG_HINTS = {"영어": r"/en(/|$)|[?&]lang=en|english", "중국어": r"/(zh|cn)(/|$)|lang=(zh|cn)|chinese|中文",
              "일본어": r"/(ja|jp)(/|$)|lang=(ja|jp)|japanese|日本語"}


def marketing_facts(page, final, raw_text, rtext):
    """Facts a marketer needs from the home page; no judgement, only what is visibly there."""
    hrefs = page.anchors
    channels = {}
    for name, pat in CHANNELS.items():
        hit = next((h for h in hrefs if re.search(pat, h, re.I)), None)
        if hit:
            channels[name] = hit
    hreflang_names = {"en": "영어", "zh": "중국어", "ja": "일본어"}
    alt = {hreflang_names.get(l["hreflang"].lower().split("-")[0]) for l in page.links
           if l.get("rel", "").lower() == "alternate" and l.get("hreflang")} - {None}
    text = rtext or raw_text
    langs = sorted({n for n, pat in LANG_HINTS.items()
                    if any(re.search(pat, h, re.I) for h in hrefs) or re.search(pat, text[-3000:], re.I)} | alt)
    phones = sorted(set(re.findall(r"0\d{1,2}[-. )]\d{3,4}[-. ]\d{4}", text)))[:3]
    return {
        "title": page.title, "description": page.meta.get("description", ""),
        "og_title": page.meta.get("og:title", ""), "og_image": bool(page.meta.get("og:image")),
        "h1": page.h1[:3], "subheads": page.subheads[:15], "html_lang": page.lang,
        "channels": channels, "other_languages": langs,
        "tel_link": any(h.lower().startswith("tel:") for h in hrefs), "phones_in_text": phones,
        "has_address_word": bool(re.search(r"제주(특별자치도|시|도)|서귀포시|[읍면동]\s*\S+[로길]\s*\d", text)),
        "price_mentions": len(re.findall(r"\d[\d,]*\s*원", text)),
        "hours_mention": bool(re.search(r"운영\s*시간|영업\s*시간|오픈|OPEN|\d{1,2}:\d{2}\s*[~-]", text)),
        "text_chars": len(text), "text_excerpt": text[:1500],
    }


# ---------------------------------------------------------------- robots.txt (RFC 9309)

def robots_groups(txt):
    """Parse robots.txt into {agent_lower: [(directive, path)]}; consecutive user-agent lines share a group."""
    groups, agents, last_agent = {}, [], False
    for raw in txt.splitlines():
        line = raw.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        key, val = [p.strip() for p in line.split(":", 1)]
        key = key.lower()
        if key == "user-agent":
            if not last_agent:
                agents = []
            agents.append(val.lower())
            groups.setdefault(val.lower(), [])
            last_agent = True
        elif key in ("allow", "disallow"):
            for a in agents:
                groups[a].append((key, val))
            last_agent = False
        else:
            last_agent = False
    return groups


def _rule_regex(path):
    pat = re.escape(path).replace(r"\*", ".*")
    if pat.endswith(r"\$"):
        pat = pat[:-2] + "$"
    return re.compile(pat)


def robots_allowed(groups, bot, path="/"):
    """Most specific (longest) matching rule wins; Allow wins ties; no match means allowed."""
    rules = groups.get(bot.lower())
    if rules is None:
        rules = groups.get("*", [])
    best = None
    for kind, val in rules:
        if val and _rule_regex(val).match(path):
            cand = (len(val), kind == "allow")
            if best is None or cand > best:
                best = cand
    return True if best is None else best[1]


# ---------------------------------------------------------------- helpers

def display_width(s):
    """Approximate rendered width: East Asian characters count double."""
    return sum(2 if ord(c) >= 0x1100 else 1 for c in s)


def is_challenge(status, headers, body):
    h = {k.lower(): v for k, v in headers.items()}
    if status in (401, 403, 429, 503) or "cf-mitigated" in h:
        return True
    return re.search(r"challenge-platform|Just a moment\.\.\.|Attention Required", body or "") is not None


def rendered_text(url):
    """Body innerText after JavaScript runs, or None when no headless browser is available."""
    js = ("const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();"
          "const p=await b.newPage();await p.goto(process.argv[1],{waitUntil:'networkidle',timeout:30000});"
          "process.stdout.write(await p.innerText('body'));await b.close();})().catch(()=>process.exit(2));")
    if shutil.which("node"):
        try:
            env = dict(os.environ)
            if shutil.which("npm"):
                root = subprocess.run(["npm", "root", "-g"], capture_output=True, text=True, timeout=20).stdout.strip()
                env["NODE_PATH"] = os.pathsep.join(p for p in (env.get("NODE_PATH", ""), root) if p)
            r = subprocess.run(["node", "-e", js, url], capture_output=True, text=True, timeout=90, env=env)
            if r.returncode == 0:
                return re.sub(r"\s+", " ", r.stdout).strip()
        except Exception:
            pass
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page()
            pg.goto(url, wait_until="networkidle", timeout=30000)
            t = pg.inner_text("body")
            b.close()
            return re.sub(r"\s+", " ", t).strip()
    except Exception:
        return None


def jsonld_types(blobs):
    types, errors = [], 0
    for blob in blobs:
        try:
            data = json.loads(blob)
        except ValueError:
            errors += 1
            continue
        stack = [data]
        while stack:
            n = stack.pop()
            if isinstance(n, dict):
                t = n.get("@type")
                types += t if isinstance(t, list) else ([t] if t else [])
                stack += [v for v in n.values() if isinstance(v, (dict, list))]
            elif isinstance(n, list):
                stack += n
    return sorted(set(map(str, types))), errors


# ---------------------------------------------------------------- the checkup

def check(target, render=True):
    url = target if re.match(r"^https?://", target) else "https://" + target
    res = {"tool": "seo-aeo-geo-checkup", "version": VERSION, "input": target, "url": url,
           "checked_at": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
           "items": [], "info": [], "owner_checks": []}

    def add(rule, status, evidence):
        res["items"].append({"rule": rule, "title": TITLES[rule], "status": status, "evidence": evidence})

    status, headers, html, final = fetch(url)
    if status is None or status >= 400:
        res["error"] = "사이트를 열 수 없습니다: {}".format(status if status else html)
        return res
    res["final_url"] = final
    parts = urllib.parse.urlsplit(final)
    origin = "{}://{}".format(parts.scheme, parts.netloc)
    page = Page()
    page.feed(html)
    raw_text = page.visible_text()

    # robots.txt
    rst, _, rtxt, _ = fetch(origin + "/robots.txt")
    groups = robots_groups(rtxt) if rst == 200 else {}
    blocked_s = [b for b in SEARCH_BOTS if not robots_allowed(groups, b)]
    blocked_a = [b for b in AI_BOTS if not robots_allowed(groups, b)]
    rnote = "robots.txt {}".format(rst if rst else "응답 없음")
    add("R1S", "fail" if blocked_s else "pass", "{}; 막힌 검색 로봇: {}".format(rnote, ", ".join(blocked_s) or "없음"))
    add("R1A", "fail" if blocked_a else "pass", "{}; 막힌 AI 검색 로봇: {}".format(rnote, ", ".join(blocked_a) or "없음"))
    trained = [b for b in TRAINING_BOTS if not robots_allowed(groups, b)]
    res["info"].append("학습 전용 로봇 차단(감점 없음, 운영자 선택): {}".format(", ".join(trained) or "없음"))

    # real reachability with crawler user agents
    def probe(bots):
        out = {}
        for name, ua in bots.items():
            s, h, b, _ = fetch(final, ua=ua, limit=200_000)
            out[name] = "응답 없음" if s is None else ("차단" if is_challenge(s, h, b) else str(s))
        return out
    for rule, bots in (("R2S", SEARCH_BOTS), ("R2A", AI_BOTS)):
        got = probe(bots)
        bad = [k for k, v in got.items() if v == "차단"]
        unknown = all(v == "응답 없음" for v in got.values())
        add(rule, "unknown" if unknown else ("fail" if bad else "pass"),
            ", ".join("{} {}".format(k, v) for k, v in got.items()))

    # sitemap
    declared = re.findall(r"(?im)^\s*sitemap:\s*(\S+)", rtxt) if rst == 200 else []
    sm_url = declared[0] if declared else origin + "/sitemap.xml"
    sst, _, stxt, _ = fetch(sm_url)
    locs = re.findall(r"<loc>\s*([^<\s]+)", stxt) if sst == 200 else []
    if locs and re.search(r"<sitemapindex", stxt):
        cst, _, ctxt, _ = fetch(locs[0])
        locs = re.findall(r"<loc>\s*([^<\s]+)", ctxt) if cst == 200 else []
    add("R3", "pass" if locs and declared else ("partial" if locs else "fail"),
        "{} → {}, 주소 {}개, robots.txt 연결 {}".format(sm_url, sst, len(locs), "예" if declared else "아니오"))
    if locs:
        sample = locs[:12]
        blocked = [u for u in sample if not robots_allowed(groups, "Googlebot", urllib.parse.urlsplit(u).path or "/")]
        broken = []
        for u in sample:
            s, _, _, _ = fetch(u, method="HEAD")
            if s is not None and s != 200:
                broken.append("{} ({})".format(u, s))
        add("R5", "fail" if blocked else ("partial" if broken else "pass"),
            "표본 {}개 중 robots 차단 {}개, 200 아닌 응답 {}개{}".format(
                len(sample), len(blocked), len(broken), ": " + "; ".join((blocked + broken)[:3]) if blocked or broken else ""))

    # indexability
    directives = (page.meta.get("robots", "") + " " + page.meta.get("googlebot", "") + " " +
                  {k.lower(): v for k, v in headers.items()}.get("x-robots-tag", "")).lower()
    found = [d for d in ("noindex", "nosnippet", "max-snippet:0") if d in directives]
    add("R4", "fail" if found else "pass", "robots 지시어: {}".format(directives.strip() or "없음"))

    # JavaScript dependence
    rtext = rendered_text(final) if render else None
    h1_in_raw = bool(page.h1 and page.h1[0])
    if rtext:
        ratio = len(raw_text) / max(len(rtext), 1)
        if ratio >= 0.7:
            st = "pass"
        elif h1_in_raw and len(raw_text) >= 300:
            st = "partial"
        else:
            st = "fail"
        add("B1", st, "원본 HTML 글자 {} / 브라우저 렌더링 {} = {:.0%}{}".format(
            len(raw_text), len(rtext), ratio, " (대표 제목은 원본에 있음)" if st == "partial" else ""))
    elif len(raw_text) >= 300 and h1_in_raw:
        add("B1", "pass", "원본 HTML 글자 {}, 대표 제목 있음(렌더링 비교는 생략)".format(len(raw_text)))
    elif len(raw_text) < 100:
        add("B1", "fail", "원본 HTML의 보이는 글자가 {}자뿐입니다".format(len(raw_text)))
    else:
        add("B1", "unknown", "원본 HTML 글자 {}. 브라우저가 없어 렌더링 비교를 못 했습니다".format(len(raw_text)))

    add("B2", "pass" if len(page.h1) == 1 else ("fail" if not page.h1 else "partial"),
        "H1 {}개: {}".format(len(page.h1), " | ".join(page.h1[:3]) or "없음"))
    t, d = page.title, page.meta.get("description", "")
    add("C1", "pass" if t and display_width(t) <= 60 else ("partial" if t else "fail"),
        "title 표시 폭 {}: {}".format(display_width(t), t or "없음"))
    add("C2", "pass" if d and 50 <= display_width(d) <= 160 else ("partial" if d else "fail"),
        "description 표시 폭 {}: {}".format(display_width(d), (d[:70] + "…") if len(d) > 70 else (d or "없음")))
    canon = [l.get("href", "") for l in page.links if "canonical" in l.get("rel", "").lower().split()]
    if canon:
        same = urllib.parse.urljoin(final, canon[0]).rstrip("/") == final.rstrip("/")
        add("C3", "pass" if same else "partial", "canonical: {}".format(canon[0]))
    else:
        add("C3", "fail", "canonical 없음")
    og = page.meta.get("og:image", "")
    add("C4", "pass" if og else "fail", "og:image: {}".format(og or "없음"))

    types, errors = jsonld_types(page.jsonld)
    org = [x for x in types if re.search(r"Organization|LocalBusiness|Store|Restaurant|School|NGO|Clinic|"
                                         r"Physician|Dentist|Hospital|Hotel|Corporation", x)]
    add("D1", "fail" if errors and not org else ("pass" if org and not errors else ("partial" if org else "fail")),
        "JSON-LD {}개, 문법 오류 {}개, 타입: {}".format(len(page.jsonld), errors, ", ".join(types[:8]) or "없음"))

    questions = [h for h in page.subheads if h.rstrip().endswith("?") or re.search(r"(나요|까요|인가요|있나요|되나요)\s*\??$", h)]
    has_faq = any("FAQPage" in x or "QAPage" in x for x in types)
    add("Q1", "pass" if has_faq or len(questions) >= 2 else ("partial" if questions else "fail"),
        "FAQ 구조화 데이터 {}, 질문형 소제목 {}개{}".format(
            "있음" if has_faq else "없음", len(questions), ": " + " | ".join(questions[:2]) if questions else ""))

    lst, _, ltxt, _ = fetch(origin + "/llms.txt")
    add("E1", "pass" if lst == 200 and not ltxt.lstrip().lower().startswith(("<!doctype", "<html")) else "fail",
        "/llms.txt → {}".format(lst))

    add("H1", "pass" if final.startswith("https://") and "viewport" in page.meta else "fail",
        "주소 {}, viewport {}".format(final, "있음" if "viewport" in page.meta else "없음"))
    h = {k.lower(): v for k, v in headers.items()}
    names = ("strict-transport-security", "content-security-policy", "x-content-type-options",
             "x-frame-options", "referrer-policy")
    missing = [n for n in names if n not in h]
    leak = ["{}: {}".format(k, h[k]) for k in ("server", "x-powered-by")
            if k in h and re.search(r"\d|PHP|Express|Next\.js|ASP", h[k])]
    add("H3", "pass" if not missing and not leak else "partial",
        "빠진 헤더: {}; 버전 노출: {}".format(", ".join(missing) or "없음", ", ".join(leak) or "없음"))
    add("H4", "pass" if page.imgs_noalt == 0 else "partial",
        "이미지 {}개 중 alt 없음 {}개".format(page.imgs, page.imgs_noalt))

    res["marketing"] = marketing_facts(page, final, raw_text, rtext)

    # Things only the owner can confirm (need an account), never scored
    verif = [k for k in ("naver-site-verification", "google-site-verification", "msvalidate.01") if k in page.meta]
    res["owner_checks"] = [
        "네이버 서치어드바이저에 사이트가 등록돼 있는지 (소유 확인 태그 {})".format(
            "발견" if "naver-site-verification" in verif else "못 찾음, 파일 방식일 수도 있음"),
        "Bing 웹마스터 도구에 등록돼 있는지 (ChatGPT 검색이 Bing 색인을 많이 씁니다; 확인 태그 {})".format(
            "발견" if "msvalidate.01" in verif else "못 찾음"),
        "구글 서치 콘솔에 등록돼 있는지 (확인 태그 {})".format(
            "발견" if "google-site-verification" in verif else "못 찾음"),
        "네이버 플레이스·지도 정보(상호, 주소, 전화)가 홈페이지와 똑같은지",
    ]
    score(res)
    return res


def score(res):
    pts = {"pass": 1.0, "partial": 0.5, "fail": 0.0}
    known = [i for i in res["items"] if i["status"] in pts]
    total = sum(RULES[i["rule"]][3] for i in known)
    overall = round(100 * sum(RULES[i["rule"]][3] * pts[i["status"]] for i in known) / total) if total else None
    gate = [i["rule"] for i in known if RULES[i["rule"]][0] == "S1" and i["status"] == "fail"]
    if gate and overall is not None:
        overall = min(overall, 40)
    lenses = {}
    for lens in ("SEO", "AEO", "GEO"):
        mine = [i for i in known if lens in RULES[i["rule"]][2]]
        w = sum(RULES[i["rule"]][3] for i in mine)
        sc = round(100 * sum(RULES[i["rule"]][3] * pts[i["status"]] for i in mine) / w) if w else None
        critical = [i["rule"] for i in mine if i["rule"] in gate]
        if critical:
            sc = min(sc, 40)
        state = "위험" if critical or (sc is not None and sc < 60) else ("주의" if sc is not None and sc < 85 else "좋음")
        lenses[lens] = {"score": sc, "state": state, "critical": critical}
    res.update(score=overall, gate_failures=gate, lenses=lenses,
               unknown=[i["rule"] for i in res["items"] if i["status"] == "unknown"])


# ---------------------------------------------------------------- reports

def _issues(res):
    out = [i for i in res["items"] if i["status"] in ("fail", "partial")]
    out.sort(key=lambda i: (RULES[i["rule"]][0], i["status"] != "fail", -RULES[i["rule"]][3]))
    return out


def _host(res):
    return urllib.parse.urlsplit(res.get("final_url", res["url"])).netloc


def _ids(res):
    tag = re.sub(r"^www\.", "", _host(res)).split(".")[0].upper()
    return {i["rule"]: "{}-{:02d}".format(tag, n) for n, i in enumerate(_issues(res), 1)}


def owner_summary(res):
    host, issues, ids = _host(res), _issues(res), _ids(res)
    day = res["checked_at"][:10]
    L = ["# {} 검색·AI 노출 건강검진".format(host), "",
         "점검일 {} · 공개된 첫 화면과 설정 파일만 읽었습니다. 순위나 AI 노출을 보장하는 점수가 아닙니다.".format(day), ""]
    if res.get("error"):
        return "\n".join(L + ["## 점검하지 못했습니다", "", res["error"],
                              "", "주소가 맞는지, 사이트가 열리는지 확인한 뒤 다시 실행해 주세요."])
    s1 = [i for i in issues if RULES[i["rule"]][0] == "S1"]
    if s1:
        head = "급한 문제가 {}건 있습니다. 이것부터 고치지 않으면 다른 노력이 효과를 내기 어렵습니다.".format(len(s1))
    elif issues:
        head = "기본은 갖춰져 있고, 고치면 좋은 것이 {}건 있습니다.".format(len(issues))
    else:
        head = "점검한 범위에서는 고칠 것이 없습니다. 아래 '대표님이 직접 확인할 것'만 챙기시면 됩니다."
    L += ["## 한 줄 결론", "", head, "", "## 세 가지 노출 경로", "",
          "| 경로 | 무엇을 보나 | 상태 | 점수 |", "|---|---|---|---|"]
    for lens, (ko, what) in LENS_INFO.items():
        v = res["lenses"][lens]
        L.append("| {} {} | {} | **{}** | {} |".format(lens, ko, what, v["state"],
                                                        "-" if v["score"] is None else v["score"]))
    L += ["", "점수는 이 점검이 본 항목 안에서의 준비 정도입니다. 상태가 '위험'이면 그 경로에서 사이트가 빠질 수 있다는 뜻입니다.", ""]

    L += ["## 지금 할 일", ""]
    if not issues:
        L.append("고칠 항목이 없습니다.")
    for n, i in enumerate(issues[:3], 1):
        r = RULES[i["rule"]]
        L += ["{}. **{}** ({}, 담당: {})".format(n, r[4], SEV_LABEL[r[0]], r[1]),
              "   - 영향 경로: {}".format(", ".join(r[2]) or "보안"), ""]
    if len(issues) > 3:
        L += ["그 밖에 {}건은 첨부 기술 진단서에 있습니다.".format(len(issues) - 3), ""]

    L += ["## 누구에게 이렇게 말씀하세요", "",
          "아래 문장을 그대로 복사해 카카오톡이나 메일로 보내시고, `handoff.md`(기술 진단서)를 함께 첨부하세요.", ""]
    by_owner = {}
    for i in issues:
        by_owner.setdefault(RULES[i["rule"]][1], []).append(i)
    order = [OWNER_STAFF, OWNER_DEV, OWNER_HOST, OWNER_CEO]
    for who in order:
        items = by_owner.get(who)
        if not items:
            continue
        L += ["### {}에게".format(who), "", "```"]
        L.append("{} 홈페이지 검색·AI 노출 점검에서 아래 {}건이 나왔습니다. 첨부한 진단서에 근거와 확인 방법이 있으니 보시고, "
                 "가능한 일정과 비용을 알려 주세요.".format(host, len(items)))
        L.append("")
        for i in items:
            L.append("- [{}] {}".format(ids[i["rule"]], RULES[i["rule"]][5]))
        L.append("")
        L.append("끝나면 같은 점검을 다시 돌려 확인하겠습니다. 위 번호가 모두 '통과'로 바뀌면 완료입니다.")
        L += ["```", ""]
    L += ["### 전문가(컨설턴트)에게 판단을 구할 때", "", "```",
          "{} 홈페이지 기초 진단을 해 두었습니다(첨부). 진단 작업은 다시 하지 않으셔도 됩니다.".format(host),
          "판단을 구하고 싶은 것은 세 가지입니다.",
          "1. 우리 업종에서 SEO·AEO·GEO 중 어디에 먼저 돈을 써야 하는지",
          "2. AI 학습용 로봇을 막을지 열지",
          "3. 지금 제작 도구(플랫폼)에 남을지, 옮길지",
          "우리 상황: 업종 ○○, 주 고객 ○○, 이번 분기 예산 ○○만 원",
          "```", ""]

    L += ["## 대표님이 직접 확인할 것", "", "계정이 있어야 볼 수 있어 이 점검이 확인하지 못한 것입니다.", ""]
    L += ["- [ ] {}".format(c) for c in res["owner_checks"]]
    unk = [i for i in res["items"] if i["status"] == "unknown"]
    if unk:
        L += ["", "이번에 측정하지 못한 항목(점수에서 뺐습니다): " + ", ".join(i["title"] for i in unk)]
    L += ["", "## 함께 보낼 파일", "",
          "- `handoff.md`: 기술 진단서. 이슈 번호, 근거, 완료 기준, 검수 방법이 있습니다.",
          "- `raw.json`: 판정에 쓴 측정값 전체.", "",
          "## 이 점검이 보지 않은 것", "",
          "하위 페이지 전체, 속도 실측, 글의 내용 품질, 실제 검색 순위와 AI 답변 노출 여부는 보지 않았습니다. "
          "이 부분은 전문가 진단이나 별도 측정이 필요합니다.", ""]
    return "\n".join(L)


def handoff(res):
    host, issues, ids = _host(res), _issues(res), _ids(res)
    u = res.get("final_url", res["url"])
    parts = urllib.parse.urlsplit(u)
    o = "{}://{}".format(parts.scheme, parts.netloc)
    L = ["# 검색·AI 준비 상태 기술 진단서: {}".format(host), "",
         "- 진단일: {} · 도구: seo-aeo-geo-checkup {}".format(res["checked_at"], VERSION),
         "- 대상: {} · 종합 {} / 100 · 치명 실패: {}".format(u, res.get("score"), ", ".join(res.get("gate_failures") or []) or "없음"),
         "- 경로별: " + " · ".join("{} {} ({})".format(k, v["score"], v["state"]) for k, v in res.get("lenses", {}).items()),
         "", "## 1. 범위와 방법", "",
         "- 본 것: 첫 화면 HTML, 브라우저 렌더링 결과(가능할 때), robots.txt, 사이트맵(표본 12개), llms.txt, 응답 헤더, "
         "검색 로봇 3종과 AI 검색 로봇 4종의 User-Agent로 실제 접속",
         "- 보지 않은 것: 하위 페이지 전수, 성능 실측, 내용 품질, 웹마스터 도구 등록 상태(계정 필요), IP까지 검증하는 방화벽 규칙",
         "- 판정 원칙: 측정 근거가 있는 것만 판정, 측정하지 못한 항목은 점수에서 제외, 치명(S1) 실패가 있으면 해당 경로 점수 상한 40",
         "- 재현: `python3 checkup.py {}`".format(host), "",
         "## 2. 이슈 목록", ""]
    if not issues:
        L.append("고칠 항목이 없습니다.")
    else:
        L += ["| ID | 규칙 | 심각도 | 상태 | 항목 | 담당 | 경로 |", "|---|---|---|---|---|---|---|"]
        for i in issues:
            r = RULES[i["rule"]]
            L.append("| {} | {} | {} {} | {} | {} | {} | {} |".format(
                ids[i["rule"]], i["rule"], r[0], SEV_LABEL[r[0]], "실패" if i["status"] == "fail" else "부분",
                i["title"], r[1], ", ".join(r[2]) or "보안"))
        L += ["", "## 3. 이슈 카드", ""]
        for i in issues:
            r = RULES[i["rule"]]
            L += ["### {} {}".format(ids[i["rule"]], i["title"]), "",
                  "- 심각도: {} {} · 담당: {} · 경로: {}".format(r[0], SEV_LABEL[r[0]], r[1], ", ".join(r[2]) or "보안"),
                  "- 쉬운 설명: {}".format(r[4]),
                  "- 측정 근거: {}".format(i["evidence"]),
                  "- 요청 조치: {}".format(r[5]),
                  "- 완료 기준: {}".format(r[6]),
                  "- 검수 방법: `{}`".format(r[7].format(o=o, u=u)), ""]
    L += ["## 4. 통과 항목", ""]
    L += ["- {} {}: {}".format(i["rule"], i["title"], i["evidence"]) for i in res["items"] if i["status"] == "pass"]
    L += ["", "## 5. 측정하지 못한 항목과 참고", ""]
    L += ["- {} {}: {}".format(i["rule"], i["title"], i["evidence"]) for i in res["items"] if i["status"] == "unknown"]
    L += ["- 참고: {}".format(x) for x in res["info"]]
    L += ["- 운영자 확인 필요: {}".format(x) for x in res["owner_checks"]]
    L += ["", "## 6. 검수와 재진단", "",
          "1. 작업자는 이슈 ID마다 완료 기준을 충족한 근거(명령 결과나 화면)를 남깁니다.",
          "2. 발주자는 같은 도구로 다시 점검해 해당 규칙이 통과인지 확인합니다.",
          "3. 치명(S1) 이슈가 하나라도 남으면 검수 불합격입니다.",
          "4. 배포 1주 뒤 다시 점검해 새로 나빠진 항목이 없는지 확인합니다.",
          "5. 검색 순위와 AI 답변 노출은 외부 서비스의 판단이라 계약 대상이 아닙니다.", ""]
    return "\n".join(L)


def main(argv=None):
    ap = argparse.ArgumentParser(description="SEO/AEO/GEO checkup for a public website")
    ap.add_argument("site", help="사이트 주소 (예: example.co.kr)")
    ap.add_argument("--out", default="checkup-results", help="결과를 저장할 폴더 (기본: checkup-results)")
    ap.add_argument("--no-render", action="store_true", help="브라우저 렌더링 비교를 건너뜀")
    ap.add_argument("--json", action="store_true", help="요약 대신 원자료 JSON을 화면에 출력")
    a = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    res = check(a.site, render=not a.no_render)
    host = re.sub(r"[^A-Za-z0-9.-]", "_", _host(res) if res.get("final_url") else a.site)
    folder = os.path.join(a.out, "{}-{}".format(host, res["checked_at"][:10]))
    os.makedirs(folder, exist_ok=True)
    files = {"owner-summary.md": owner_summary(res), "handoff.md": handoff(res),
             "raw.json": json.dumps(res, ensure_ascii=False, indent=1)}
    for name, body in files.items():
        with open(os.path.join(folder, name), "w", encoding="utf-8") as f:
            f.write(body)
    print(files["raw.json"] if a.json else files["owner-summary.md"])
    print("\n[저장 위치] {}".format(os.path.abspath(folder)), file=sys.stderr)
    return 1 if res.get("error") else 0


if __name__ == "__main__":
    sys.exit(main())

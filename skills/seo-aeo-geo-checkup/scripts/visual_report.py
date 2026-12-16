#!/usr/bin/env python3
"""Render a self-contained visual HTML report (charts, checklists) from a checkup raw.json.

Usage:
  python3 visual_report.py <raw.json> [--name 상호] [--peers peers.json] [--out report.html]

peers.json: [{"name": "카멜리아힐", "SEO": 84, "AEO": 65, "GEO": 88}, ...]
The HTML has no scripts and no external files except a web font, so it can be emailed,
attached, or printed to PDF.
"""
import argparse
import html
import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import checkup as c  # noqa: E402  (RULES, owners, severity labels)

LENS = [("SEO", "검색에 잘 나오기", "네이버·구글 검색결과에 우리 링크가 나오는가"),
        ("AEO", "손님 질문에 답하기", "\"요금이 얼마예요?\" 같은 질문의 답으로 우리 내용이 뽑히는가"),
        ("GEO", "AI 추천에 나오기", "ChatGPT·Perplexity 답변에 우리 이름이 출처로 나오는가")]
STATE = {"좋음": ("good", "●", "좋음"), "주의": ("warn", "▲", "주의"), "위험": ("bad", "■", "위험")}
STATUS = {"pass": ("good", "✓", "통과"), "partial": ("warn", "△", "일부"),
          "fail": ("bad", "✕", "고칠 것"), "unknown": ("na", "?", "확인 불가")}
CORE_CHANNELS = ["네이버 플레이스·지도", "네이버 예약", "네이버 블로그", "인스타그램", "유튜브", "카카오톡 채널"]
e = html.escape


NOT_NEWS = re.compile(r"(©|\(c\)|copyright|신고|번호|등록|since|est\.?)\W{0,3}[^가-힣]{0,12}$", re.I)


def news_years(text):
    """Year mentions that look like dated news, skipping copyright lines and registration numbers."""
    for m in re.finditer(r"(?<!\d)20[0-4]\d(?!\d)", text):
        before, after = text[max(0, m.start() - 20):m.start()], text[m.end():m.end() + 2]
        if NOT_NEWS.search(before) or before.endswith("제") or after.startswith("-제") or after == "- ":
            continue
        yield m


def stale_news(text, year):
    """Quote snippets around year mentions when the newest dated news is two or more years old."""
    found = list(news_years(text))
    if not found or max(int(m.group()) for m in found) > year - 2:
        return []
    out = []
    for m in found:
        s = text[max(0, m.start() - 12): m.end() + 14].strip()
        if s not in out:
            out.append(s)
        if len(out) == 2:
            break
    return out


def gauge(score, state, label):
    cls = STATE.get(state, ("na", "?", state))[0]
    r, cx, cy = 54, 70, 68
    frac = max(0, min(100, score)) / 100
    ang = math.pi * (1 - frac)
    x, y = cx + r * math.cos(ang), cy - r * math.sin(ang)
    arc = f"M {cx - r} {cy} A {r} {r} 0 0 1 {x:.1f} {y:.1f}" if frac > 0 else ""
    icon, word = STATE.get(state, ("na", "?", state))[1:]
    return (f'<figure class="gauge"><svg viewBox="0 0 140 84" role="img" aria-label="{e(label)} {score}점 {e(word)}">'
            f'<path d="M {cx - r} {cy} A {r} {r} 0 0 1 {cx + r} {cy}" class="track"/>'
            f'<path d="{arc}" class="fill {cls}"/>'
            f'<text x="{cx}" y="{cy - 6}" class="gnum">{score}</text></svg>'
            f'<figcaption><b>{e(label)}</b><span class="state {cls}">{icon} {e(word)}</span></figcaption></figure>')


def peer_chart(peers, me, name):
    if not peers:
        return ""
    w, left, right, row = 640, 150, 24, 46
    h = 30 + row * len(LENS)
    sx = lambda v: left + (w - left - right) * v / 100  # noqa: E731
    out = [f'<svg viewBox="0 0 {w} {h}" class="peers" role="img" aria-label="같은 날 점검한 업체들과 비교">']
    for v in (0, 50, 100):
        out.append(f'<line x1="{sx(v)}" x2="{sx(v)}" y1="14" y2="{h - 8}" class="grid"/>'
                   f'<text x="{sx(v)}" y="10" class="axis">{v}</text>')
    for i, (k, label, _) in enumerate(LENS):
        y = 34 + i * row
        vals = sorted(p[k] for p in peers)
        med = vals[len(vals) // 2]
        out.append(f'<text x="0" y="{y + 4}" class="rowlab">{e(label)}</text>')
        out.append(f'<line x1="{sx(0)}" x2="{sx(100)}" y1="{y}" y2="{y}" class="base"/>')
        out.append(f'<line x1="{sx(med)}" x2="{sx(med)}" y1="{y - 11}" y2="{y + 11}" class="med">'
                   f'<title>중앙값 {med}</title></line>')
        for p in peers:
            out.append(f'<circle cx="{sx(p[k]):.1f}" cy="{y}" r="5" class="peer"><title>{e(p["name"])} {p[k]}</title></circle>')
        out.append(f'<circle cx="{sx(me[k]):.1f}" cy="{y}" r="8" class="me"><title>{e(name)} {me[k]}</title></circle>'
                   f'<text x="{sx(me[k]):.1f}" y="{y - 13}" class="melab">{me[k]}</text>')
    out.append("</svg>")
    legend = (f'<div class="legend"><span><i class="dot me"></i>{e(name)}</span>'
              f'<span><i class="dot peer"></i>비교 업체 {len(peers)}곳</span><span><i class="tick"></i>중앙값</span></div>')
    return "".join(out) + legend


def fact_tiles(m):
    facts = [("검색결과 제목", bool(m.get("title")), m.get("title") or "비어 있음"),
             ("검색결과 설명", bool(m.get("description")), (m.get("description") or "비어 있음")[:40]),
             ("카톡 공유 사진", m.get("og_image"), "지정됨" if m.get("og_image") else "없음"),
             ("대표 제목", bool(m.get("h1")), (m.get("h1") or ["없음"])[0][:30]),
             ("요금", m.get("price_mentions", 0) > 0, f"{m.get('price_mentions', 0)}곳 언급"),
             ("운영시간", m.get("hours_mention"), "있음" if m.get("hours_mention") else "첫 화면 글에 없음"),
             ("누르면 걸리는 전화", m.get("tel_link"), "있음" if m.get("tel_link") else "없음"),
             ("주소", m.get("has_address_word"), "있음" if m.get("has_address_word") else "첫 화면 글에 없음"),
             ("외국어 안내", bool(m.get("other_languages")), ", ".join(m.get("other_languages") or []) or "찾지 못함")]
    cells = []
    for label, ok, detail in facts:
        cls, icon = ("good", "✓") if ok else ("bad", "✕")
        cells.append(f'<div class="tile {cls}"><span class="ti">{icon}</span><b>{e(label)}</b><small>{e(str(detail))}</small></div>')
    return '<div class="tiles">' + "".join(cells) + "</div>"


def channel_row(m):
    have = m.get("channels") or {}
    chips = []
    for ch in CORE_CHANNELS + [k for k in have if k not in CORE_CHANNELS]:
        ok = ch in have
        chips.append(f'<span class="chip {"good" if ok else "off"}">{"✓" if ok else "–"} {e(ch)}</span>')
    return f'<p class="sub">홈페이지에서 바로 이어지는 채널 {len(have)}개</p><div class="chips">{"".join(chips)}</div>'


def check_map(items):
    groups = {}
    for i in items:
        sev = c.RULES.get(i["rule"], ("S4",))[0]
        groups.setdefault(sev, []).append(i)
    rows = []
    for sev in ("S1", "S2", "S3", "S4"):
        for i in groups.get(sev, []):
            cls, icon, word = STATUS.get(i["status"], STATUS["unknown"])
            rows.append(f'<tr><td><span class="sev s{sev[1]}">{c.SEV_LABEL[sev]}</span></td><td>{e(c.TITLES.get(i["rule"], i["title"]))}</td>'
                        f'<td><span class="st {cls}">{icon} {word}</span></td><td class="ev">{e(i["evidence"][:90])}</td></tr>')
    counts = {k: sum(1 for i in items if i["status"] == k) for k in STATUS}
    total = max(1, len(items))
    seg = "".join(f'<span class="seg {STATUS[k][0]}" style="flex:{counts[k]}" title="{STATUS[k][2]} {counts[k]}개"></span>'
                  for k in STATUS if counts[k])
    leg = " · ".join(f'{STATUS[k][1]} {STATUS[k][2]} {counts[k]}' for k in STATUS if counts[k])
    return (f'<div class="segbar" role="img" aria-label="{leg}">{seg}</div><p class="sub">{leg} (전체 {total}개 항목)</p>'
            f'<div class="tw"><table><tr><th>중요도</th><th>점검 항목</th><th>결과</th><th>근거</th></tr>{"".join(rows)}</table></div>')


def fixes(items, stale):
    bad = [i for i in items if i["status"] in ("fail", "partial") and i["rule"] in c.RULES]
    bad.sort(key=lambda i: (c.RULES[i["rule"]][0], -c.RULES[i["rule"]][3]))
    rows = []
    if stale:
        rows.append(("높음", "첫 화면 오래된 소식 바꾸기", "손님과 AI가 지난 소식을 지금 정보로 받아들일 수 있습니다. 예: "
                     + " / ".join(f'"{s}"' for s in stale), c.OWNER_STAFF))
    pr = {"S1": "높음", "S2": "높음", "S3": "보통", "S4": "낮음"}
    for i in bad:
        sev, owner, _, _, why, todo = c.RULES[i["rule"]][:6]
        rows.append((pr[sev], why, todo, owner))
    out = []
    for p, what, todo, owner in rows[:5]:
        cls = {"높음": "bad", "보통": "warn", "낮음": "na"}[p]
        out.append(f'<li><span class="pri {cls}">{p}</span><div><b>{e(what)}</b>'
                   f'<p><span class="say">맡길 곳에 전할 말</span> {e(todo)}</p>'
                   f'<small>맡길 곳: {e(owner)}</small></div></li>')
    rest = "".join(f"<li>{e(what)} <small>· {e(owner)}</small></li>" for _, what, _, owner in rows[5:])
    more = f'<details class="more"><summary>그 밖에 {len(rows) - 5}개 더 보기</summary><ul>{rest}</ul></details>' if rest else ""
    return f'<ol class="fixes">{"".join(out)}</ol>{more}', len(rows)


def verdict(res, stale, nfix):
    lenses = res["lenses"]
    bad = [lab for k, lab, _ in LENS if lenses[k]["state"] == "위험"]
    fails = {i["rule"] for i in res["items"] if i["status"] == "fail"}
    if {"R1S", "R2S", "R4"} & fails:
        return "검색엔진이 홈페이지에 들어오지 못하거나, 들어와도 검색에 내보내지 말라는 표시가 있습니다. 가장 먼저 풀어야 합니다."
    if "B1" in fails:
        return "사람 눈에는 홈페이지가 잘 보이지만, 네이버·구글·AI가 읽어 가는 글은 거의 비어 있습니다."
    if not bad:
        return f"기본은 잘 갖췄습니다. 고칠 것 {nfix}개를 정리하면 검색과 AI 답변에서 더 정확하게 소개될 수 있습니다."
    if stale:
        return "문은 열려 있지만 첫 화면 소식이 오래됐고, 검색·AI에 건네는 이름표가 부족합니다."
    return f"{', '.join(bad)} 영역에 빨간불이 있습니다. 아래 순서대로 고치면 됩니다."


def render(res, name, peers, year):
    m = res.get("marketing") or {}
    host = re.sub(r"^https?://", "", res.get("final_url") or res.get("url", "")).rstrip("/")
    name = name or m.get("title") or host
    stale = stale_news(m.get("text_excerpt", ""), year)
    fix_html, nfix = fixes(res["items"], stale)
    me = {k: res["lenses"][k]["score"] for k, _, _ in LENS}
    peers = [p for p in peers if p.get("name") != name]
    gauges = "".join(gauge(me[k], res["lenses"][k]["state"], lab) for k, lab, _ in LENS)
    lens_help = "".join(f"<li><b>{e(lab)}</b> {e(desc)}</li>" for _, lab, desc in LENS)
    owner = "".join(f"<li>☐ {e(t)}</li>" for t in res.get("owner_checks", []))
    date = (res.get("checked_at") or "")[:10]
    css = CSS
    return f"""<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(name)} 홈페이지 진단 보고서</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>{css}</style></head><body><main>
<header><span class="tag">홈페이지 검색·AI 노출 진단</span><h1>{e(name)}</h1>
<p class="meta">{e(host)} · 점검일 {e(date)} · 첫 화면 기준</p>
<p class="verdict">{e(verdict(res, stale, nfix))}</p></header>

<section><h2>세 가지 신호등</h2><div class="gauges">{gauges}</div><ul class="lenshelp">{lens_help}</ul></section>

{f'<section><h2>같은 날 점검한 업체들 사이에서</h2><p class="sub">같은 기준으로 잰 점수입니다. 동그라미 하나가 업체 하나입니다.</p>{peer_chart(peers, me, name)}</section>' if peers else ''}

<section><h2>손님이 먼저 찾는 정보, 첫 화면에 있나요</h2>{fact_tiles(m)}</section>

<section><h2>채널 연결</h2>{channel_row(m)}</section>

<section><h2>고칠 것 {nfix}개 · 먼저 이 {min(5, nfix)}개</h2>{fix_html}</section>

<section><h2>대표님이 직접 확인할 것</h2><ul class="check">{owner}</ul>
<p class="sub">홈페이지 겉에서 확인할 수 없는 항목입니다. 담당자에게 물어보세요.</p></section>

<section><h2>점검 항목 전체 <small class="sub">· 제작사에 이 표를 그대로 보여 주세요</small></h2>{check_map(res["items"])}</section>

<footer><b>이 진단이 보지 못한 것</b><ul><li>첫 화면만 읽었습니다. 안쪽 페이지는 보지 않았습니다.</li>
<li>실제 검색 순위, 리뷰, AI 답변에 언급되는지는 측정하지 않았습니다.</li>
<li>순위나 AI 노출을 보장하는 자료가 아니라, 무엇을 먼저 고칠지 정하는 자료입니다.</li></ul></footer>
</main></body></html>"""


CSS = """
:root{--bg:#f6f5f1;--paper:#fff;--ink:#16191d;--muted:#5f656d;--line:#e4e1d9;--track:#ebe8e0;
--good:#0aac23;--warn:#e9a20f;--bad:#dc3c3d;--na:#9aa0a6;--peer:#b9b5ab;--soft:#fbf7e6;--accent:#ffd84a}
@media (prefers-color-scheme:dark){:root{--bg:#121416;--paper:#1b1e22;--ink:#eceae4;--muted:#a3a8ae;--line:#30343a;
--track:#2c3036;--peer:#5b5f66;--soft:#24231b}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.65 "Noto Sans KR",system-ui,sans-serif}
main{max-width:860px;margin:0 auto;padding:28px 16px 64px}
.tag{background:var(--accent);color:#16191d;font-weight:800;font-size:13px;padding:3px 10px;border-radius:4px}
h1{font-size:32px;margin:12px 0 2px;letter-spacing:-.02em}.meta{color:var(--muted);font-size:14px;margin:0}
.verdict{background:var(--soft);border-left:5px solid var(--ink);padding:14px 16px;border-radius:6px;font-size:19px;font-weight:700;margin:18px 0 0}
section{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:20px;margin-top:18px}
h2{font-size:19px;margin:0 0 12px}.sub{color:var(--muted);font-size:14px;margin:4px 0 10px}
.gauges{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.gauge{margin:0;text-align:center}.gauge svg{width:100%;max-width:190px}
.track{fill:none;stroke:var(--track);stroke-width:14;stroke-linecap:round}
.fill{fill:none;stroke-width:14;stroke-linecap:round}.fill.good{stroke:var(--good)}.fill.warn{stroke:var(--warn)}.fill.bad{stroke:var(--bad)}
.gnum{font-size:26px;font-weight:800;text-anchor:middle;fill:var(--ink)}
figcaption b{display:block;font-size:15px}.state{font-size:13px;font-weight:700}
.state.good,.st.good{color:#08861c}.state.warn,.st.warn{color:#a86f00}.state.bad,.st.bad{color:var(--bad)}.st.na{color:var(--muted)}
.lenshelp{list-style:none;padding:0;margin:14px 0 0;font-size:13px;color:var(--muted)}.lenshelp b{color:var(--ink);margin-right:6px}
.peers{width:100%;height:auto}.grid{stroke:var(--line)}.axis{font-size:11px;fill:var(--muted);text-anchor:middle}
.base{stroke:var(--line);stroke-width:2}.rowlab{font-size:13px;fill:var(--ink);font-weight:500}
.med{stroke:var(--muted);stroke-width:2}.peer{fill:var(--peer);stroke:var(--paper);stroke-width:2}
.me{fill:var(--ink);stroke:var(--accent);stroke-width:3}.melab{font-size:12px;font-weight:800;text-anchor:middle;fill:var(--ink)}
.legend{display:flex;gap:16px;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-top:6px}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px;vertical-align:-1px}
.dot.me{background:var(--ink);box-shadow:0 0 0 2px var(--accent)}.dot.peer{background:var(--peer)}
.tick{display:inline-block;width:2px;height:12px;background:var(--muted);margin-right:6px;vertical-align:-2px}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.tile{border:1px solid var(--line);border-radius:10px;padding:10px 12px;position:relative}
.tile b{display:block;font-size:14px}.tile small{color:var(--muted);font-size:12px;word-break:break-all}
.ti{position:absolute;right:10px;top:8px;font-weight:800}.tile.good .ti{color:#08861c}.tile.bad{background:color-mix(in srgb,var(--bad) 7%,transparent)}
.tile.bad .ti{color:var(--bad)}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chip{border:1px solid var(--line);border-radius:999px;padding:3px 12px;font-size:13px}
.chip.good{border-color:var(--good);font-weight:700}.chip.off{color:var(--muted);border-style:dashed}
.fixes{list-style:none;padding:0;margin:0;counter-reset:f}.fixes li{display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.fixes li:first-child{border-top:0}.fixes p{margin:2px 0;font-size:14px}.fixes small{color:var(--muted)}
.pri{flex:none;font-size:12px;font-weight:800;color:#fff;border-radius:999px;padding:2px 9px;height:fit-content;margin-top:2px}
.pri.bad{background:var(--bad)}.pri.warn{background:var(--warn);color:#16191d}.pri.na{background:var(--na)}
.say{font-size:11px;font-weight:700;color:var(--muted);border:1px solid var(--line);border-radius:4px;padding:0 5px;margin-right:4px}
.more{margin-top:8px;font-size:14px}.more summary{cursor:pointer;color:var(--muted)}.more li{padding:3px 0}
.check{list-style:none;padding:0;margin:0}.check li{padding:4px 0}
.segbar{display:flex;gap:2px;height:14px;border-radius:7px;overflow:hidden}.seg.good{background:var(--good)}
.seg.warn{background:var(--warn)}.seg.bad{background:var(--bad)}.seg.na{background:var(--na)}
.tw{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:7px 6px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:500}.ev{color:var(--muted);font-size:12px}
.sev{font-size:11px;font-weight:800;border-radius:4px;padding:1px 6px;border:1px solid var(--line);white-space:nowrap}.sev.s1{border-color:var(--bad);color:var(--bad)}
.st{white-space:nowrap;font-weight:700}
footer{color:var(--muted);font-size:13px;margin-top:22px}footer ul{padding-left:18px}
@media (max-width:640px){.tiles{grid-template-columns:1fr 1fr}.gauges{gap:2px}h1{font-size:26px}.ev{display:none}}
@media print{body{background:#fff}section{break-inside:avoid}}
"""


def main(argv=None):
    ap = argparse.ArgumentParser(description="checkup raw.json → 시각형 HTML 보고서")
    ap.add_argument("raw")
    ap.add_argument("--name")
    ap.add_argument("--peers")
    ap.add_argument("--out")
    a = ap.parse_args(argv)
    res = json.loads(Path(a.raw).read_text(encoding="utf-8"))
    if res.get("error"):
        sys.exit("이 결과는 사이트를 읽지 못해 보고서를 만들 수 없습니다: " + res["error"])
    peers = json.loads(Path(a.peers).read_text(encoding="utf-8")) if a.peers else []
    year = int((res.get("checked_at") or "2026")[:4])
    out = Path(a.out or Path(a.raw).with_name("report.html"))
    out.write_text(render(res, a.name, peers, year), encoding="utf-8")
    print(out)


if __name__ == "__main__":
    main()

---
name: seo-aeo-geo-checkup
description: >
  Quick SEO / AEO / GEO health check for a website, written so a business owner can hand the
  result to staff, a web agency, a hosting admin, or a consultant. Use when the user gives a site
  name or URL and asks for a diagnosis, e.g. "사이트 진단해줘", "홈페이지 점검", "검색 노출 점검",
  "AI 노출 진단", "SEO 진단", "AEO", "GEO", "check my website", "site audit".
---

# SEO / AEO / GEO Checkup

Reads the public home page, robots.txt, sitemap, llms.txt and response headers, then writes
three files: a plain-Korean one-pager for the owner, a technical handoff with issue IDs,
and the raw measurements (including marketing facts: name tag, key facts, linked channels,
languages). Claude then writes a fourth, consultant-style marketing brief.

## Workflow

1. Take the site from the user (domain or URL). Do not ask for anything else.
2. Run from this skill's directory:

   ```bash
   python3 scripts/checkup.py <site> --out checkup-results
   ```

   Options: `--no-render` skips the headless-browser comparison (faster, B1 becomes a heuristic);
   `--json` prints raw JSON instead of the summary. Python 3.9+ standard library only.
   Node or Python Playwright is used if installed; otherwise rendering is skipped and reported.
3. Show the user the printed owner summary as-is (it is already in plain Korean), then state the
   folder where `owner-summary.md`, `handoff.md`, and `raw.json` were saved.
4. Point out the "누구에게 이렇게 말씀하세요" blocks: they are meant to be copied verbatim into
   KakaoTalk or e-mail with `handoff.md` attached.
5. Write `marketing-brief.md` into the same folder, acting as a marketing consultant, following
   `references/marketing-brief.md`. Base it on `raw.json` (`items`, `lenses`, `marketing`) and any
   facts the user gave; cite evidence and mark inference as a hypothesis. Tell the user it is the
   file to forward to a marketing agency or the SNS staff member.
6. If the user asks what to do next, use `references/request-guide.md`.

## Rules

- Never invent results. If the script fails or the network is blocked (common in the claude.ai
  sandbox), say so and tell the user to run it in Claude Code or a terminal on their own machine.
- Do not promise rankings or AI citations; the score is readiness within the checked items only.
- Blocking AI *training* bots (GPTBot, ClaudeBot, Google-Extended, CCBot) is a business choice and
  is reported as information, not as a failure.
- Items that need an account (Naver Search Advisor, Google Search Console, Bing Webmaster,
  Naver Place) are listed for the owner to confirm; they are never scored.
- Only check sites the user owns or is allowed to inspect. Requests are ordinary GETs, a few per run.

## Files

- `scripts/checkup.py`: the checker and report writer
- `references/rules.md`: rule table (severity, lens, weight, owner, done-when)
- `references/request-guide.md`: who to ask, what to send, how to accept the work
- `references/marketing-brief.md`: template and rules for the consultant marketing brief
- `examples/`: sample outputs
- `tests/test_checkup.py`: offline unit tests (`python3 -m unittest discover -s tests`)

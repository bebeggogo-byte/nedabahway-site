# Marketing brief template

Write `marketing-brief.md` next to the other outputs after every run, acting as a marketing consultant.
Reader: the business owner, who forwards parts of it to a marketing agency or the staff member who runs SNS.

## Authoring rules

- Source only: `raw.json` (`items`, `lenses`, `marketing`). Data the user supplied in the conversation (sales, navigation rank, competitors) may be added with its source named.
- Every claim cites what was seen (a field, a quote from `text_excerpt`, a URL). Mark inference as "가설" and say how to confirm it.
- Never promise rankings, traffic, or AI citations. Never invent numbers, competitor data, or prices.
- Plain Korean, no jargon without a short gloss. Keep the copy blocks ready to paste into KakaoTalk.
- Priorities are labelled 높음/보통/낮음, never with time estimates.
- If the site could not be read (`error`), write only sections 1, 9, 10 and 12 and say what blocked the check.

## Signals to read in `marketing`

| Field | What it tells the consultant |
|---|---|
| `title`, `description`, `og_title` | The name tag shown in search results and shared links. A builder default such as `home \| site01` or an empty description is a positioning failure, even when the SEO item passes |
| `h1`, `subheads` | What the page says it is about; question-form headings feed AEO |
| `text_chars`, `text_excerpt` | How much the page actually says; whether price, hours, location, audience appear |
| `price_mentions`, `hours_mention`, `phones_in_text`, `tel_link`, `has_address_word` | Whether the facts customers ask first are on the home page and tappable on mobile |
| `channels` | Which channels are linked from the site; missing booking or place links break the path to purchase |
| `other_languages`, `html_lang` | Readiness for foreign visitors, who ask AI in their own language |
| `og_image` | Whether a link shared on KakaoTalk or Instagram shows a picture |

## Output structure (Korean headings, keep the order)

1. 한 줄 진단: one sentence on the main opportunity and the main block.
2. 숫자로 본 현재: SEO/AEO/GEO state and score, channel count, languages, page text length; add user-supplied context with source.
3. 지금 검색결과·공유 화면에 이렇게 보입니다: quote the title and description as they appear; say what a shared link shows.
4. 살릴 강점: 3 items with evidence.
5. 약점과 위험: ranked, each with evidence and the business effect in plain words.
6. 방향성: 3 priorities (높음/보통/낮음) covering name tag and key facts, content that answers customer questions, and consistency across outside listings.
7. 마케팅 업체에 보낼 브리프: copy block with 목표, 범위, 하지 말 것, 성과지표, 보고 방식.
8. SNS 담당에게 보낼 내용: copy block linking SNS work to the site (link targets, naming, seasonal updates, languages).
9. 업체 고를 때 주의할 점: red flags, adapted to what this site needs.
10. 업체에 물어볼 질문: 5 questions whose answers reveal competence.
11. 매달 확인할 것: a checklist the owner can run without technical skill.
12. 이 분석이 보지 못한 것: scope limits and what to measure next.

## Standard red flags (section 9)

- Guarantees of a ranking, "first page", or appearing in ChatGPT answers.
- Bulk backlinks, blog-farm posting, or fake reviews; these risk penalties and platform sanctions.
- Asking for the owner's main account passwords instead of a staff or manager role.
- Content, domain, or ad accounts registered in the agency's name rather than the business's.
- Reports that show only impressions or follower counts with no link to visits, bookings, or calls.
- Changes to robots.txt, firewall, or domain settings without a written note; these can silently remove the site from search or AI.

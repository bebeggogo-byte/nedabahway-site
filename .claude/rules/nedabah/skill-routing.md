# Skill Routing — Automatic Selection

The user does not want to invoke skills manually. Pick and run the right skill yourself. Work profile: `.moai/project/work-profile.md`.

## Rules [HARD]

1. Silent use: when a request matches a skill below, invoke it with the Skill tool without asking and without announcing the skill name. Show only the work and the result.
2. Select only what is needed: use the smallest set of skills that serves the task. Do not chain skills for completeness.
3. Planning and strategy first: for planning, strategy, proposals, and multi-step work, start from the planning skills in the table before any production skill.
4. Missing skill: if a task needs a capability no listed skill covers and the task is likely to recur, create a new skill in `.claude/skills/<name>/SKILL.md` (use `anthropic-skills:skill-creator` or the `builder-skill` agent) and use it immediately, without asking for approval. Before creating it, tell the user in Korean, in 2-3 lines: the skill name, its purpose, and what result it produces. Add the new skill to the table below in the same change.
5. One-off tasks that will not recur: do the work directly; do not create a skill.
6. Explicit user instruction always overrides this routing.

## Routing table

| Request type (Korean cues) | Skill |
|---|---|
| Planning, strategy, roadmap (기획, 전략, 계획, 로드맵, 우선순위) | `planning-with-files`; `superpowers:brainstorming` for open-ended ideation |
| Long or multi-session task (이어서, 어디까지 했지) | `planning-with-files`, then `mem-search` |
| Recall past work (지난번, 전에 했던) | `mem-search` |
| Institution or school proposal (제안서, 기관 제안) | `institution-proposal:institution-proposal` |
| Grant or public program application (공모사업, 지원사업, 보조금) | `grant-proposal:grant-proposal` |
| Official letter or document (공문, 공식 문서) | `nedabah-official-doc:nedabah-official-doc` |
| Lecture planning and content (강의안, 강의 준비) | `lecture-sprint:lecture-sprint` |
| Card news, Instagram (카드뉴스, 인스타) | `cardnews-8:cardnews-8` |
| Consulting report HWP (컨설팅 보고서) | `consulting-report-hwp:consulting-report-hwp` |
| HWPX form fill (hwpx 양식) | `hwpx-autofill-conversion:hwpx-autofill-conversion` |
| Survey results (만족도 설문, 설문 분석) | `survey-analysis:survey-analysis` |
| Coaching session notes (코칭 기록) | `coaching-notes:coaching-notes` |
| IDEN diagnostic (IDEN, 진단 결과) | `iden-diagnostic:iden-diagnostic` |
| Copy, ads, SEO, pricing (카피, 문구, 광고, SEO) | `copywriting` |
| Korean polish (문장 다듬기, 자연스럽게) | `korean-natural-polish:korean-natural-polish` |
| Final check before delivery (검수, 최종 점검) | `nedabah-quality-gate:nedabah-quality-gate` |
| Prompt for another AI tool (프롬프트 써줘) | `prompt-master` |
| AI-looking design (AI 티, 뻔한 디자인) | `unslop` |
| Launch or showcase video (홍보 영상, 릴스) | `brag` |
| Codebase questions (구조, 어디에 있어) | `understand` |
| Obsidian notes (옵시디언, 노트 정리) | `obsidian-markdown` |
| Short answers requested (짧게, 핵심만, 결론부터) | `i-have-adhd` |
| New skill needed | `anthropic-skills:skill-creator` (see rule 4) |

Plugin skills (names containing a colon, such as `lecture-sprint:lecture-sprint`) may be absent in some environments. If a listed skill is unavailable, do the task directly and do not mention the missing skill unless it changes the result.

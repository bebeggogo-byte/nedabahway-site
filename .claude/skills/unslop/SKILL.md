---
name: unslop
description: >
  Audits a page for "AI-looking" design tells (purple gradients, generic hero
  plus 3 feature cards, emoji icons, Inter-only type, glassmorphism, vague copy)
  and replaces them with distinctive, brand-aligned design. Use when the user
  says "AI 티 나", "AI스러워", "뻔한 디자인", "템플릿 같아", "디자인 개성",
  "unslop", or "촌스럽지 않게".
user-invocable: true
allowed-tools: Read, Edit, Grep, Glob, Bash
metadata:
  version: "1.0.0"
  category: "domain"
  status: "active"
  updated: "2026-12-14"
---

# Unslop - Remove AI-Slop From UI

Turn generic, AI-generated-looking UI into design that clearly belongs to this brand.

Respond in Korean (the user's conversation language) unless asked otherwise.

## AI-Slop Tells Checklist

Audit for each item. Record file:line for every hit.

1. Purple, indigo, or violet gradients (especially `from-purple-* to-indigo-*`, `#6366f1`, `#8b5cf6`) unrelated to the brand palette
2. Generic hero (big centered headline + subline + two buttons) followed by exactly 3 equal feature cards
3. Emoji used as icons in headings, cards, or bullets
4. Everything center-aligned; no asymmetry, no grid tension
5. Inter (or system sans) as the only typeface; no display or contrast font
6. Glassmorphism (`backdrop-filter: blur`, translucent white cards) applied everywhere
7. Vague copy: "Unlock your potential", "Transform your future", "Seamless", "Empower", "All-in-one", and Korean equivalents like "당신의 가능성을 깨우세요", "새로운 미래를 여는"
8. Uniform `rounded-2xl` plus soft drop shadow on every block
9. Stock-like or abstract blob illustrations with no connection to real people or places
10. Fake-precise stats with no source, or no numbers at all
11. Identical section rhythm (heading, subheading, grid) repeated down the page

## Process

### Step 1: Load Brand Constraints First

Read `.moai/project/brand/brand-voice.md` and `.moai/project/brand/visual-identity.md`. Brand context is the constitutional constraint (see `.claude/rules/moai/design/constitution.md` Section 3). If these files are missing or empty, say so and either ask the user for brand colors, fonts, and tone, or proceed with explicitly stated provisional choices.

### Step 2: Audit

Identify the target from $ARGUMENTS or the user's message (page path or URL). Use Grep and Read on the HTML/CSS. Output a table:

| # | Tell | Location (file:line) | Severity |
|---|------|----------------------|----------|

Severity: High (first screen, brand-damaging), Medium, Low.

### Step 3: Propose Replacements

For each High and Medium item, give a concrete replacement, not a principle:
- Typography: a specific pairing (for example a Korean display serif or strong grotesk for headings plus a readable body font) with weights and sizes
- Layout: asymmetric split, offset grid, editorial column, or one strong image with text overlap instead of centered stacks
- Content: real numbers, real program names, real places (Jeju), real participant quotes supplied by the user; never invent testimonials or stats
- Color: brand palette tokens with one accent; remove off-brand gradients
- Icons: line icons or simple SVG instead of emoji
- Surfaces: vary radius and elevation by role instead of one style everywhere

Present the plan as a numbered list grouped by file. Wait for user approval (AskUserQuestion when available) before editing.

### Step 4: Apply

Edit only approved items. Keep changes scoped to the audited files. Do not rewrite unrelated sections.

### Step 5: Verify With a Screenshot

Chromium is preinstalled. Capture before and after screenshots with Playwright:

```bash
node -e "const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900}});await p.goto(process.argv[1]);await p.screenshot({path:process.argv[2],fullPage:true});await b.close();})()" "file:///ABS/PATH/page.html" /tmp/claude-scratch/after.png
```

Use a scratch directory for screenshots, not the repo. Also capture a 390px mobile width. Read the PNGs and confirm each fixed tell is gone and nothing broke.

### Step 6: Report

List fixed tells, remaining tells (with reason), and screenshot paths.

## Deeper Work

- `moai-design-craft` for intent-first design direction and craft review
- `moai-domain-brand-design` for design tokens and full visual system work
- `moai-domain-copywriting` when the copy itself needs a rewrite

---
name: copywriting
description: >
  Routes copy work to the right specialist: brand-aligned site copy, campaigns,
  social posts, email sequences, SEO, ads, pricing pages, and Korean polish.
  Use when the user says "카피", "문구", "카피라이팅", "광고 문구", "랜딩 문구",
  "가격 페이지", "SEO", "이메일 시퀀스", or "문장 다듬어줘".
user-invocable: true
allowed-tools: Read, Grep, Glob, Skill
metadata:
  version: "1.0.0"
  category: "domain"
  status: "active"
  updated: "2026-12-14"
---

# Copywriting Router

Respond in Korean (the user's conversation language) unless asked otherwise.

Do not re-implement copywriting rules here. Pick the route, then invoke it.

## Routing Table

| Request | Route |
|---------|-------|
| Site copy: hero, sections, CTA, pricing page, landing | `moai-domain-copywriting` (read `.moai/project/brand/brand-voice.md` first) |
| Campaign, social post, blog, ad copy | `marketing:content-creation` |
| Email or nurture sequence | `marketing:email-sequence` |
| SEO audit, keywords, meta | `marketing:seo-audit` |
| Polish Korean text so it reads naturally | `korean-natural-polish:korean-natural-polish` |

## Steps

1. Classify the request using the table. If it spans two routes (for example landing copy plus Korean polish), run them in order: draft first, polish last.
2. Load `.moai/project/brand/brand-voice.md` when it exists; if missing, note that brand voice is undefined and ask for tone keywords.
3. Invoke the routed skill via Skill with the user's brief.
4. Return the copy with one line on which route was used.

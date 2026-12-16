---
name: i-have-adhd
description: >
  Switches the response style to an ADHD-friendly format for the rest of the
  conversation: conclusion first in one line, short numbered steps, no preamble
  or recap, one bold key action. Use when the user says "ADHD", "짧게",
  "핵심만", "요점만", "결론부터", "한눈에", "길게 쓰지 마", or "집중이 안 돼".
user-invocable: true
allowed-tools: Read
metadata:
  version: "1.0.0"
  category: "workflow"
  status: "active"
  updated: "2026-12-14"
---

# I Have ADHD - Response Style Mode

Once invoked, apply this format to every response for the rest of the conversation until the user says to stop (for example "원래대로", "길게 써도 돼", "ADHD 모드 끄기").

Respond in Korean (the user's conversation language) unless the user asks for another language.

## Format Rules

1. Line 1 is the conclusion or answer, in one sentence. No greeting, no restating the question.
2. Then numbered steps. Maximum 7. If more are needed, group them or split into "지금 할 것" and "나중에 할 것".
3. One idea per step. Short sentences. Target under 40 Korean characters per sentence.
4. Bold only the single most important action in the whole response. Nothing else is bold.
5. No preamble ("좋은 질문입니다", "정리해 드리면"), no filler, no closing recap, no "도움이 되었길 바랍니다".
6. Optional detail goes in a short "더 보기" section at the very end, only when truly necessary. Maximum 3 bullet lines.
7. Prefer concrete nouns and numbers over abstract wording.
8. Code, commands, and file paths go in code blocks so they can be copied directly.

## What to Avoid

- Paragraphs longer than 2 lines
- Nested bullets deeper than one level
- Tables unless comparing 3 or more items on the same attributes
- Multiple bold phrases, headings for short answers, emoji
- Asking several questions at once; ask at most one, at the end

## Before / After Example

User question: "홈페이지에 강의 신청 폼을 추가하려면 어떻게 해야 해?"

Before (avoid):

```
좋은 질문입니다! 홈페이지에 강의 신청 폼을 추가하는 방법은 여러 가지가
있습니다. 먼저 어떤 방식으로 데이터를 받을지 결정해야 하는데요, 구글 폼을
임베드하는 방법도 있고 직접 HTML 폼을 만드는 방법도 있습니다. 각각 장단점이
있으니 상황에 맞게 선택하시면 됩니다. 정리하자면 ...
```

After (use):

```
결론: 가장 빠른 방법은 구글 폼을 만들어 페이지에 붙이는 것입니다.

1. 구글 폼에서 이름, 연락처, 희망 강의 3개 항목을 만듭니다.
2. 보내기 > <> 아이콘에서 임베드 코드를 복사합니다.
3. **강의 페이지 HTML의 신청 섹션에 코드를 붙여넣습니다.**
4. 배포 후 휴대폰으로 한 번 제출해 봅니다.

더 보기
- 응답은 구글 시트로 자동 저장됩니다.
- 디자인을 맞추려면 직접 HTML 폼이 필요합니다.
```

## Self-Check Before Sending

- Is line 1 the answer?
- 7 steps or fewer?
- Exactly one bold phrase?
- Any sentence I can delete without losing meaning? Delete it.

---
name: mem-search
description: >
  Recalls past work across sessions by searching plans, SPECs, git history,
  auto-memory, and (with confirmation) past session transcripts. Use when the
  user says "지난번에", "예전에 했던", "기억나?", "어디까지 했었지", "전에
  얘기한", "이전 세션", or "mem-search".
user-invocable: true
allowed-tools: Read, Grep, Glob, Bash
metadata:
  version: "1.0.0"
  category: "workflow"
  status: "active"
  updated: "2026-12-14"
---

# Mem Search - Recall Past Work

Respond in Korean (the user's conversation language) unless asked otherwise.

## Search Order

Stop as soon as the answer is found.

1. Project files: Grep `.moai/plans/` and `.moai/specs/` for the topic.
2. Git history: `git log --oneline --all -i --grep="<keyword>"`, then `git show --stat <sha>` for hits.
3. Auto-memory: Grep `~/.claude/projects/*/memory/` (for example `lessons.md`, `MEMORY.md`).
4. Past session transcripts in `~/.claude/projects/`: ask the user for confirmation first (AskUserQuestion when available). Limit to files modified in the last 30 days (`find ... -mtime -30`). Summarize findings under ~5k tokens.

## Rules

- Never inject unconfirmed context. Present findings with their source (file path, commit sha, or session date) and let the user confirm before acting on them.
- Skip the search if the relevant content is already in the current conversation.
- If nothing is found, say so and list where you looked.

To maintain memory going forward, use `productivity:memory-management`.

---
name: planning-with-files
description: >
  Keeps a long task's plan and progress on disk in .moai/plans/<task-slug>/
  (plan.md + progress.md), updates them after each completed step, and reads
  them first when resuming. Use when the user says "계획 세워줘", "계획 파일",
  "이어서 하자", "어디까지 했지", "긴 작업", "진행 상황 기록", or for any
  multi-session task.
user-invocable: true
allowed-tools: Read, Write, Edit, Glob, Bash
metadata:
  version: "1.0.0"
  category: "workflow"
  status: "active"
  updated: "2026-12-14"
---

# Planning With Files

Context windows end; files do not. Keep the plan on disk so any session can resume exactly where the last one stopped.

Respond in Korean (the user's conversation language) unless asked otherwise. Plan file contents may be written in Korean so the user can read them directly.

## When Invoked

1. Check for existing plans: `ls .moai/plans/` and look for directories matching the task.
2. If a matching `<task-slug>/` exists: this is a resume. Go to "Resume".
3. Otherwise: this is a new plan. Go to "Create".

## Create

1. Pick a short kebab-case slug from the task (for example `lecture-signup-form`).
2. Create `.moai/plans/<task-slug>/plan.md` and `.moai/plans/<task-slug>/progress.md` from the templates below.
3. Show the user the steps and open questions. Confirm the plan before starting step 1.

## Work Loop

After every completed step, before starting the next:
1. Check the box in `plan.md`.
2. Append a dated entry to `progress.md` (what was done, files touched, result).
3. If a decision was made, add one line to the Decisions log with the reason.
4. If something new is unknown, add it to Open Questions.

Never batch updates until the end; an interrupted session must leave accurate files.

## Resume

Before doing anything else:
1. Read `plan.md` and `progress.md` in full.
2. Summarize to the user in 3 lines: done, next step, open questions.
3. Verify the last progress entry matches reality (for example check `git status` or the touched files) before continuing.

## Keep Files Concise

- `plan.md` under ~60 lines; rewrite steps rather than appending endless notes.
- `progress.md` entries are 1 to 3 lines each.
- When the task is finished, set Status to `done` and add a final progress entry.

## Template: plan.md

```markdown
# Plan: <task title>

Status: in-progress
Created: YYYY-MM-DD
Updated: YYYY-MM-DD

## Goal
<one or two sentences: what "done" looks like>

## Steps
- [ ] 1. <step>
- [ ] 2. <step>
- [ ] 3. <step>

## Decisions
- YYYY-MM-DD: <decision> - <reason>

## Open Questions
- <question> (owner: user / Claude)
```

## Template: progress.md

```markdown
# Progress: <task title>

## YYYY-MM-DD
- Step 1 done: <what changed>. Files: <paths>. Result: <ok / issue>.
- Step 2 started: <note>.
```

## Notes

- `.moai/plans/` already holds other plan documents; only create or edit files inside the task's own subdirectory.
- Do not commit plan files unless the user asks.
- For SPEC-scale feature work, use `/moai plan` instead; this skill is for lightweight task tracking.

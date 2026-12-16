---
name: understand
description: >
  Turns the whole codebase into a queryable map (entry points, modules, data
  flow) and answers questions about it with file:line citations. Use when the
  user says "코드 구조", "코드베이스 파악", "이 프로젝트 이해", "어디에 있어",
  "어떻게 동작해", "구조 설명", or "understand".
user-invocable: true
allowed-tools: Read, Grep, Glob, Skill, Agent
metadata:
  version: "1.0.0"
  category: "workflow"
  status: "active"
  updated: "2026-12-14"
---

# Understand - Codebase Map

Respond in Korean (the user's conversation language) unless asked otherwise.

## Steps

1. Check for existing maps under `.moai/project/codemaps/`. If missing or stale, run `/moai:codemaps` via Skill to generate them.
2. Use the map as the index. Expected content: entry points, main modules and their roles, data flow between them, and external dependencies.
3. Answer the user's question by citing `path/to/file:line` for every claim. Read the cited lines to confirm before answering.
4. For broad sweeps (for example "every place that touches the signup form"), delegate to the Explore agent instead of many sequential Grep calls.

## Answer Shape

- One-line answer first
- Then the relevant files as `file:line - role`
- Say plainly when something could not be found rather than guessing

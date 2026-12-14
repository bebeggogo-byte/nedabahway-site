---
name: prompt-master
description: >
  Writes a ready-to-paste one-shot prompt for any target AI tool: Claude,
  ChatGPT, Gemini, Midjourney, image and video generators, or coding agents.
  Use when the user says "프롬프트 만들어줘", "프롬프트 써줘", "프롬프트 작성",
  "미드저니 프롬프트", "이미지 프롬프트", "영상 프롬프트", or "GPT한테 시킬 말".
user-invocable: true
allowed-tools: Read, Grep, Glob
metadata:
  version: "1.0.0"
  category: "workflow"
  status: "active"
  updated: "2026-12-14"
---

# Prompt Master

Produce one copyable prompt that works on the first try in the target tool.

Respond in Korean (the user's conversation language) unless asked otherwise. The prompt itself is written in the language that works best for the target tool: English for most image and video generators, Korean when the output must be Korean text (for example a Korean blog post), unless the user specifies.

## Process

### Step 1: Identify Target and Goal

Extract from the request (and from $ARGUMENTS if provided):
- Target tool (Claude, ChatGPT, Midjourney, Runway, Sora, Higgsfield, Claude Code, Cursor, etc.)
- Goal: what the final output should be
- Audience and usage context of the output
- Any existing material to reuse (files, brand docs, examples)

If the target is NEDABAHWAY content, read `.moai/project/brand/brand-voice.md` when present and fold its tone into the prompt.

### Step 2: Clarify Only If Critical

Ask at most 3 questions, and only when missing info would make the prompt wrong (not merely less polished). Use AskUserQuestion when available; otherwise ask in one short numbered list. If info is merely nice-to-have, make a sensible assumption and state it in the note.

### Step 3: Build the Prompt

Text and chat models (Claude, ChatGPT, Gemini) - include:
- Role: who the model should act as
- Context: background, audience, constraints of the situation
- Task: one clear instruction with the deliverable
- Constraints: length, tone, what to avoid
- Output format: structure, headings, JSON schema, table columns
- Examples: one short example when format or tone is easy to misread

Image generators (Midjourney, DALL-E, Imagen, Higgsfield image):
- Subject, then style, composition and camera angle, lighting, color palette, mood
- Tool parameters at the end (for Midjourney: `--ar 16:9 --style raw --v 7` style flags as appropriate)
- No negations inside the main line; use the tool's negative field or `--no` when supported

Video generators (Runway, Sora, Veo, Higgsfield video):
- Shot type and camera movement, subject action, setting, lighting, duration, pacing
- One action per shot; describe motion with verbs

Coding agents (Claude Code, Cursor, Codex):
- Files and directories in scope, and what is out of scope
- Current behavior vs desired behavior
- Acceptance criteria as a checklist that can be verified
- Commands to run for verification (test, build, lint)

### Step 4: Output

Output exactly this shape:

1. The final prompt inside one fenced code block so it can be copied in one click.
2. One line starting with "왜 통하나:" explaining the key design choice.
3. If assumptions were made, one line starting with "가정:" listing them.

Do not add extra variants unless the user asks. If they ask for variants, give at most 3, each in its own code block with a one-line difference label.

## Quality Checklist

- Could a stranger paste this and get the intended output without extra context?
- Is the deliverable stated explicitly?
- Is the output format specified?
- Are tool-specific syntax and parameters correct for the target tool?
- Is there anything vague ("잘", "멋지게", "high quality") that should be replaced with a concrete description?

## Deeper Work

For multi-round prompt iteration, evaluation sets, or system prompts for production LLM features, delegate to the `prompt-engineer` agent (`.claude/agents/data/prompt-engineer.md`).

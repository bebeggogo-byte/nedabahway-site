---
name: obsidian-markdown
description: >
  Reads, writes, and organizes notes in an Obsidian vault using wikilinks,
  frontmatter properties, tags, callouts, and embeds. Use when the user says
  "옵시디언", "Obsidian", "볼트 정리", "노트 정리", "위키링크", or "백링크".
user-invocable: true
allowed-tools: Read, Write, Edit, Grep, Glob, Skill
metadata:
  version: "1.0.0"
  category: "tool"
  status: "active"
  updated: "2026-12-14"
---

# Obsidian Markdown

Respond in Korean (the user's conversation language) unless asked otherwise.

## Routing

1. If the `desktop-commander:obsidian-vault` skill is available, invoke it via Skill and follow it. It handles vault access on the user's machine.
2. Otherwise, operate on the vault files directly with Read/Write/Edit, following the syntax rules below. Ask for the vault path if it is not given.

## Core Syntax Rules

- Wikilink: `[[Note Name]]`, alias `[[Note Name|label]]`, heading `[[Note#Heading]]`, block `[[Note#^block-id]]`
- Embed: `![[Note Name]]`, `![[image.png|400]]`
- Properties: YAML frontmatter at the top (`tags`, `aliases`, `created`, custom keys); lists use YAML arrays
- Tags: `#tag` or `#parent/child` inline, or `tags:` in properties; no spaces
- Callouts: `> [!note] Title` then `> body`; types include note, tip, warning, info, todo; `> [!tip]-` makes it collapsed
- File names are note titles; avoid `# | ^ [ ] \ / :` in names

## Safe Operation

- Renaming a note: also update every `[[old name]]` link (Grep the vault first).
- Never delete notes or move folders without explicit user confirmation.
- Preserve existing frontmatter keys when editing.

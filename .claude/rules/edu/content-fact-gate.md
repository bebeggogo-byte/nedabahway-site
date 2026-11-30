---
paths: "edu/**,lectures/**,deck/**,workbook/**"
---

# Content Fact Gate (picture-text consistency)

Every lecture deck or workbook under edu/ must pass this gate before it is published or merged.

## Why

A published deck asked students about "people wearing headsets" while the photo showed women holding telephone handsets. Students with developmental disabilities answer from what they see; any mismatch between a picture and the words about it teaches the wrong thing and breaks trust in the material.

## What counts as a claim

- Quiz questions and answer options that describe a picture
- Captions, "옛날 / 지금" labels, hero titles placed on a photo
- Teacher notes (data-n) that tell the teacher to point at something in the picture
- Credit lines (the credit must describe the photo actually shown)
- Numbers, dates and names repeated across slides (must be identical everywhere)
- Korean particles produced by templates (이/가, 을/를, 이라고/라고 must match the final syllable)

## Procedure [HARD]

1. Run `python3 scripts/edu_deck_audit.py <deck.html> > audit.md`. It lists, per slide, every image file with all text and notes that sit on that slide.
2. An independent reviewer (a fresh agent, never the author) opens EVERY listed image and checks every claim on that slide against what is visible. The reviewer must look at the image itself, not at its filename or alt text.
3. Each finding is recorded as: slide · image · claim · what the image shows · fix.
4. The author fixes all findings, re-runs step 1 and has the changed slides re-checked.
5. The PR body states that the gate was run and lists the fixes.

## Rules [HARD]

- Never describe a picture from memory, filename or search snippet. Describe only what is visible.
- If a picture cannot show the claim (e.g. "지금" for a machine with no photo), use a text card instead of an unrelated picture.
- Quiz pictures must make the right answer findable from the picture plus common sense; wrong options must not be supported by the picture either.
- When a template fills Korean text, choose particles from the final consonant of the inserted word.
- Workbook pages shown on slides must be screenshots of the actual printed page so the two never drift apart.

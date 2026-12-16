---
name: brag
description: >
  Turns a finished result (site, page, feature, program) into a short 15-30
  second launch video with motion and music: gathers assets, writes a
  storyboard, then produces it via Runway/Higgsfield or a recorded HTML
  animation. Use when the user says "자랑 영상", "런칭 영상", "홍보 영상",
  "쇼케이스", "릴스로 만들어줘", or "brag".
user-invocable: true
allowed-tools: Read, Write, Glob, Bash, ToolSearch
metadata:
  version: "1.0.0"
  category: "tool"
  status: "active"
  updated: "2026-12-14"
---

# Brag - Launch Video From a Finished Result

Respond in Korean (the user's conversation language) unless asked otherwise. On-screen text defaults to Korean.

## Step 1: Gather

- What was built: page path, URL, or description (from $ARGUMENTS or the conversation)
- Screenshots: capture with Playwright (Chromium preinstalled) at 1440x900 and 390x844 into a scratch directory
- Key numbers: real figures only (participants, pages, programs); never invent stats
- One-line pitch in Korean, under 20 characters if possible
- Target channel and ratio: Reels/Shorts 9:16, YouTube/site 16:9

## Step 2: Storyboard

Write a 15-30 second storyboard with 5 to 7 shots. For each shot: duration, visual, on-screen text, motion (zoom, pan, slide, type-on). Add a music mood line (for example "warm acoustic, 100 BPM, uplifting"). Show it to the user and get approval before producing.

## Step 3: Produce

Check available generation tools with ToolSearch (search "runway" and "higgsfield").

Option A - Runway or Higgsfield MCP connected:
- Upload screenshots as references, generate one clip per shot or use a multi-shot workflow
- Generate or select music with the tool's audio feature if available
- Follow each server's own instructions for presets and credits; confirm cost with the user before spending credits

Option B - No video tools:
- Build a single HTML page that plays the storyboard with CSS animations (one section per shot, timed with `animation-delay`), at the target ratio
- Record it with Playwright using the `recordVideo` browser context option (set `dir` and `size`), wait for the total duration, then close the context to flush the `.webm`
- Convert to mp4 with ffmpeg if installed
- Music is not included in this path; tell the user to add it in an editor (CapCut, etc.) or generate a track separately

## Step 4: Deliver

Report: video file path or link, storyboard, music note, and what to adjust for a second version. Keep files out of the repo unless the user asks.

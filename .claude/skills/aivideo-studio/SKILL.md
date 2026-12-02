---
name: aivideo-studio
description: Turn special-education students' hand drawings and spoken answers collected by the edu/ai-video app into a 5-scene storyboard, narration, and ChatGPT/Gemini (Gemini Omni, Veo) image, video and song prompts. Use when the teacher asks to make videos, stories or prompts from the AI video class data, or pastes an aivideo-XXXX.json export.
---

# AI Video Studio (special-education class)

Pipeline: students (or a helper teacher) submit drawing photo, short answers, choices and optional voice through `edu/ai-video/` -> data lands in Supabase (`av_items`, see `supabase/aivideo-schema.sql`) -> this skill writes production material -> the teacher generates media in ChatGPT Plus / Gemini and edits in CapCut or Vrew -> `edu/ai-video/screen.html` plays the finished files in filename order.

## Inputs (pick the first that is available)

1. A JSON export from the dashboard (`학급 설정·QR` tab -> `글 자료 내보내기`). Preferred: it contains no images or voice.
2. Supabase MCP `execute_sql` on the user's project, text columns only:
   `select nick, kind, key, value, by_helper, created_at from av_items i join av_classes c on c.id = i.class_id where c.code = '<CODE>' and kind in ('answer','choice','profile') order by nick, kind, key, created_at desc;`
   Keep only the newest row per (nick, kind, key). Teacher-uploaded rows: `character` (key `photo` = fixed character reference image, key `look` = fixed-look sentence) and `scene` (keys `s1`-`s5` = scene images); repeat the `look` sentence verbatim in every image and video prompt so the character never drifts. Never select the `media` column unless the teacher asks for a specific file.

Key map: q1 name, q2 likes, q3 place, q4 want, q5 but, q6 feeling, q7 so, q8 finally, q9 final feeling, song, line (character line), dream. Choice keys: style, motion, genre, q3, q6, q9. The value `잘 모르겠어요` or `unsure` means the student chose not to answer.

## Rules [HARD]

- Keep every student phrase verbatim. Do not polish, extend or "improve" what the student said. Gaps are filled with a short suggestion marked `[제안]` for the teacher to confirm.
- One story per student, five beats: 누가 -> 원하는 것 -> 그런데 -> 그래서 -> 마침내. Problems stay gentle; no scary or sad endings.
- Visual prompts always include: simple shapes, at most 4 main colors, uncluttered background, no text, no flashing, slow movement, the student's drawing kept recognizable (same shapes and colors).
- Voice: if `profile/consent` is not `voice_ok`, never plan to use the student's real voice; use captions or a generic TTS voice.
- No real names, faces or school identifiers in prompts. Use the nickname and the character name only.
- Korean particles follow the final consonant of the inserted word (이/가, 은/는, 을/를).
- Write user-facing output in Korean.

## Story confirmation (teacher's edited sentences)

The dashboard's "2. 이야기 확정하기" lets the teacher add to each student sentence, then copy "Claude 검토 요청". When that text or an export with `scenes[].student` / `scenes[].teacher` arrives, review every beat against: student words kept, one visible action, one emotion, 40 characters or fewer, nothing scary or overstimulating, correct particles. Reply per beat with "확정" or one corrected sentence and the reason. Do not rewrite sentences that already pass. After every beat is "확정", produce the outputs below from the teacher sentences.

## Output per student

1. 5칸 이야기 table (beat, narration sentence, source answer key)
2. Character prompt for ChatGPT image with the drawing attached
3. Five scene rows: image prompt (ChatGPT, character attached), 8-second video prompt (Gemini Omni or Veo in Google Flow, scene image attached; Sora was discontinued in 2026), caption text
4. 30-second song prompt for Gemini, 4 short lines, includes the `song` phrase verbatim
5. File naming for the screening: `NN_<nick>.mp4`, and the class ending `99_우리반꿈.mp4`

## Optional route: Higgsfield MCP (Claude runs the generation)

Use only when the teacher asks and the account has credits (check `balance` first; quote with `estimate_video_cost` and show the total before generating). Checked 2026-12-01: `seedance_2_5` (default image-to-video, `start_image` role) costs 35 credits per 5-second 720p clip without audio, so 10 students x 5 scenes is about 1,750 credits.

1. Teacher downloads the drawing from the dashboard; upload it with `media_upload` (never upload face photos).
2. Character image: `generate_image` with the drawing as reference and the dashboard's character prompt.
3. Character sheet: generate an 8-panel turnaround of the drawn character on a gray #B0B0B0 backdrop with the dashboard's "②-H" prompt, show it to the teacher, then create one element per character with `elements_create` named after the character (for example `@분홍_코끼리_뿌뿌`). The element is an identity reference for the drawn character only.
3a. Before any video, show a still image of the scene and the credit quote, and wait for the teacher's OK.
4. Scenes: `generate_video` with `model: seedance_2_5`, `mode: omni_reference`, the scene image as `start_image`, the element as `image_references`, and the dashboard's "④-H Higgsfield" prompt. Use `generate_video_batch` for the five scenes, then `jobs_wait`.
5. Prompt pattern (base image + element identity only + "keep everything else unchanged"): change only the part named in the prompt and list what must stay identical. Never use it to swap a real person's face, and never put a student's face or a celebrity into a prompt.

## Class ending (dreams)

Collect every `dream` answer and produce one ending scene: all characters together by the sea in Jeju, each near a symbol of their dream, plus one caption line per student: `<nick>의 꿈: <dream>`.

## Clean-up reminder

After the screening, remind the teacher to press `수업 끝: 학급 자료 전부 지우기` on the dashboard, which calls `av_admin_delete` and removes drawings and voices from Supabase.

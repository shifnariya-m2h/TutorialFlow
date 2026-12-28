# Development phases

## Phase 1 — Project setup and recording (done)

URL input, app-opened Chrome window recorded without the system cursor, start/pause/resume/stop, preview with smooth cursor overlay, retake, rename, history, delete.

## Phase 2 — Video analysis (done)

Local only: screen-change detection, OCR on settled frames, click labels/kinds and URL navigation combined into activities and steps. Steps can be renamed, confirmed (uncertain ones are flagged) or removed. Nothing is sent to an AI service.

## Phase 3 — Narration script (done)

Script from step text: intro, one segment per step, closing. Offline template writer by default; Gemini (text only) when `GEMINI_API_KEY` is set. Edit narration and subtitles, remove segments, regenerate, approve. Editing clears approval.

## Phase 4 — Voice generation (done)

Kokoro (kokoro-js, local) with six English voices (male/female, American/British), previews, speed. Generates per segment; only changed segments are regenerated. Single-segment regenerate.

## Phase 5 — Final video (done)

Narration placed on the timeline; the video holds a frame when narration needs more time. Burned-in smooth cursor and step subtitles, narration audio, MP4 download. Original recording untouched.

## After Phase 5 (done)

- Two-button flow on one page: **Generate Script**, then **Create Video** / **Update Video**. Landing and How it works pages.
- Removing or renaming a step updates the script subtitles in place. Update Video re-records only changed lines.
- Cancel a take while recording; the previous recording is kept.
- Privacy: names, emails, phone numbers and ID numbers are found on screen and blurred by default (per-tutorial switch, review list, add missed words). The same details are replaced in the script and in the text sent to Gemini. Blur boxes follow text that scrolls or slides (motion tracking).

## Desktop app (done)

- Windows desktop app with Electron (`desktop/`): per-user installer, data in `%LOCALAPPDATA%\TutorialFlow`, backend in a utility process on a free port, clean shutdown (FFmpeg and the recorder browser are stopped), warning before quitting during a recording or task.
- Settings page: Gemini key (stored encrypted) and model, voice model download with progress and retry, or delete to free space; data folder with an Open in File Explorer button.
- Add a step (and its script line) at a chosen recording time, from the Script or Steps tab.
- Edge is used when Chrome is not installed. Subtitles use a bundled font.
- Later: code signing, auto-update, licence notices in the app, macOS.

## Phase 6 — Testing and refinement (next)

- Long and short recordings, several modules.
- Retry paths (kill the server mid-task, bad Gemini key).
- Sync quality: lead time, gaps, hold placement (`render/syncPlan.ts` → `SYNC_TIMING`).
- Script wording for more control kinds (tabs, dropdowns, checkboxes).
- Privacy: detection on more sites and layouts (tables, cards, forms), long scrolling pages.

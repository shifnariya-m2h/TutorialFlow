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

## Phase 6 — Testing and refinement (next)

- Long and short recordings, several modules.
- Retry paths (kill the server mid-task, bad Gemini key).
- Sync quality: lead time, gaps, hold placement (`render/syncPlan.ts` → `SYNC_TIMING`).
- Script wording for more control kinds (tabs, dropdowns, checkboxes).

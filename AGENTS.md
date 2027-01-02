# Agent guide — TutorialFlow

Read this file first. Then read `docs/DECISIONS.md` and `docs/PHASES.md`.

## What this repo is

**TutorialFlow** is a standalone local app (Windows desktop app, plus a web dev mode) for any website. It records one task in a dedicated Chrome window, analyses the recording locally, writes an English script for the user to edit, generates a Kokoro voice, and exports an MP4 with a smooth synthetic cursor, step subtitles and narration. OfficeKit (`http://localhost:5173`) is the site we test with, not a dependency.

Workflow on one page (`frontend/src/pages/TutorialPage.tsx`), all in `services/pipelineTasks.ts`:

1. **Record** (Recording page).
2. **Generate Script** (`POST /api/tutorials/:id/prepare-script`, `mode: "full" | "rewrite"`): analyses the recording if needed, then writes the script. Status ends at `script_ready`. No voice or video yet.
3. **Edit the script** (and optionally steps, privacy list, name, voice; default voice Heart / `af_heart`). Saving steps updates the script in place (`scriptWriter.ts` `syncScriptToSteps`: removed steps' lines dropped, "Step N:" subtitles renumbered and renamed, narration kept). **Rewrite Script** writes all lines again from saved steps; **Start Over** re-analyses.
4. **Create Video** (`POST /api/tutorials/:id/create-video`): approves the saved script, records the voice and renders. Blocked while script or privacy edits are unsaved or the script is older than the steps. Later it shows as **Update Video** and only redoes changed lines.

The How it works page (`pages/HowItWorksPage.tsx`) explains this flow to users; keep it in sync when the flow changes.

The site to record is entered as a URL in the app and can change. Do not move this project onto port 5173.

**Two ways to run, one codebase.** Web dev mode (Vite on 5174 + API on 3001) for development, and the **Windows desktop app** (`desktop/`, Electron) for end users. The desktop shell starts the same backend (bundled by esbuild into `desktop/dist/backend.mjs`) in an Electron utility process on a free port, and the backend serves the built frontend. The backend reads everything desktop-specific from environment variables set by `desktop/main.mjs` (`TUTORIALFLOW_DESKTOP`, `TUTORIALFLOW_DATA_DIR`, `TUTORIALFLOW_WEB_DIR`, `TUTORIALFLOW_ASSETS_DIR`, `TUTORIALFLOW_GEMINI_KEY`, `PORT`); without them it behaves exactly as in web dev mode. Keep both modes working.

## Current phase

Phases 1–5 are built, plus the two-button flow, cancel recording, privacy blur with motion tracking and the Windows desktop app. **Phase 6 — testing and refinement** is next (see `docs/PHASES.md`).

## Ports

| App | URL |
| --- | --- |
| Tutorial frontend | http://localhost:5174 |
| Tutorial backend | http://127.0.0.1:3001 (bound to localhost only; non-GET requests from other origins and foreign `Host` headers get 403) |
| Recorder Chrome (DevTools) | 127.0.0.1:9333 |
| OfficeKit (test site to record) | http://localhost:5173 |
| Desktop app (backend + built UI) | http://127.0.0.1:&lt;free port picked at start&gt;, see `%LOCALAPPDATA%\TutorialFlow\logs\backend.log` |

## Pipeline

1. **Record** (`services/browserRecorder.ts`): Chrome via `puppeteer-core`, CDP screencast (no OS cursor), injected `pointerdown` listener (position, control label, control kind, path) and main-frame navigation (URL path, title). Output: `original.mp4`, `clicks.json`, `navigation.json`. A new take deletes everything derived from the old one when it is stopped; cancelling a take (`POST /api/recorder/cancel`) discards its frames and keeps the previous recording.
2. **Analyse** (`services/analysis/`): screen-change detection on small grayscale frames, OCR (tesseract.js scheduler with up to 6 workers, 2× upscale) on settled frames and before unlabelled clicks, then `activityBuilder.ts` turns clicks + navigation into activities and steps. Page names come from URL paths, not OCR (too noisy, and headings contain personal names). Output: `analysis.json`. User can rename, confirm or remove steps, and add a step at a chosen time (`POST /api/tutorials/:id/analysis/steps`, kind `custom`, optional narration that Rewrite Script keeps); `syncScriptToSteps` puts its line into the script in time order.
   **Privacy** (`services/privacy.ts`): the same pass saves OCR word boxes (`screen-text.json`) and auto-detects names, emails, phone numbers and ID numbers into `privacy.json` (`enabled` defaults to true; user-added items and unticks survive a re-scan). When enabled, hidden items are replaced in the script and in the step text sent to the provider ("the person", "the email address"…), and `blurRegions` turns their on-screen occurrences into timed boxes. **Motion** (`analysis/motion.ts`, runs alongside OCR): per-frame tile movement at half size, 30 fps, saved as `motion.json`; each box is followed frame by frame to the neighbouring OCR frames so it stays on text that scrolls or slides (sidebar opening, panels moving). Tutorials scanned before this get `motion.json` on their next render. Edited in the Privacy tab (`GET`/`PUT /api/tutorials/:id/privacy`); saving re-redacts the script and clears approval if it changed. Tutorials analysed before privacy existed need Start Over to be scanned; detection improvements also need Start Over (the saved list is not re-detected on its own).
3. **Script** (`services/scriptWriter.ts`, `services/ai/`): provider gets step text only (`ScriptRequest`). `mockProvider` (offline templates) unless `GEMINI_API_KEY` is set, then `geminiProvider` (text-only JSON). Output: `script.json` (intro, one segment per step, outro). Editing clears approval.
4. **Voice** (`services/voice.ts`, `services/tts.ts`): kokoro-js in Node, one WAV per segment in `audio/`. Each clip stores a hash of voice + speed + text, so only changed segments are regenerated. Requires an approved script. The model (about 330 MB) is downloaded on first use with progress (Create Video message and Settings page, which can also start, retry or delete it). In memory it takes about 1 GB, is released after 5 idle minutes and reloads in about 1.5 s.
5. **Render** (`services/render/`): `syncPlan.ts` places narration; when narration would overlap the next action, the video holds a frame (FFmpeg `loop`) before that action. Clicks are shifted to output time so the cursor keeps gliding. `videoComposer.ts` does the privacy blur (one `boxblur` through a `drawbox` mask, before holds so held frames stay blurred), holds, `drawtext` subtitles (bundled Noto Sans SemiBold from `backend/assets/fonts/`), cursor sprites (`sendcmd` + `overlay`) and the narration track. Output: `final.mp4`.

The per-stage endpoints (`/analyse`, `/script/*`, `/voice`, `/render`) still exist for scripts and tests; the UI uses `/prepare-script`, `/create-video` and the step/script save endpoints.

All JSON files (artifacts, `tutorial.json`, `clicks.json`, settings) go through `services/files.ts` `writeJsonFile`: temp file, then `replaceFile`, which retries when Windows briefly locks the target (EPERM). `updateTutorial` runs one update at a time per tutorial.

Long tasks (script, video, analyse, voice, render) run in the background via `services/jobs.ts`. Progress is in memory and returned as `tutorial.job`. A failed task sets status `failed` with a message and keeps earlier artifacts so the user can retry. Tasks interrupted by a server restart are marked failed at startup.

## Layout

```
frontend/          React + Vite UI
backend/           Express API, recorder, analysis, TTS, FFmpeg
backend/assets/    Files shipped with the app (subtitle font + licence)
backend/data/      Tutorials, models, settings, recorder browser profile (gitignored; web dev mode only)
backend/scripts/   Smoke/e2e tests and one-off checks
desktop/           Electron shell (main.mjs), build script, electron-builder config, app icon
shared/            Code and types used by both sides (cursor motion/shape, pipeline types)
docs/              PRD, architecture, decisions, phases
```

The desktop app keeps its data in `%LOCALAPPDATA%\TutorialFlow\data` (same layout as `backend/data/`) and logs in `%LOCALAPPDATA%\TutorialFlow\logs`.

Per tutorial (`backend/data/tutorials/<id>/`): `tutorial.json`, `original.mp4`, `clicks.json`, `navigation.json`, `analysis.json`, `screen-text.json`, `motion.json`, `privacy.json`, `script.json`, `voice.json`, `audio/*.wav`, `final.mp4`, optional `cursor.mp4`.

## Rules

- Keep API keys on the backend only. The Gemini key is entered on the Settings page; the frontend only ever sees whether a key is set and its last four characters. Desktop: encrypted by the shell with `safeStorage` (`gemini-key.bin`). Web dev mode: `backend/data/secrets.json`, then `backend/.env` as fallback.
- `desktop/package.json` dependencies must match `backend/package.json` (the bundle loads them from `desktop/node_modules`; `desktop/build.mjs` fails if they differ). Add a backend dependency to both.
- Never overwrite or delete `original.mp4` when generating outputs.
- Do not send image frames or OCR dumps to Gemini. Only `ScriptRequest` (step text) goes out.
- Do not capture typed values. Password fields are labelled "Password" only.
- TTS: `kokoro-js` in Node works. If it ever stops working, use Python 3.11 or 3.12 with Kokoro. Do not use Python 3.13+.
- Do not add auth, cloud storage, a Chrome extension, or multi-module recording.
- Nothing runs after recording until the user clicks Generate Script. Voice and video are only made when the user clicks Create Video; that click approves the saved script.
- Keep the product generic (TutorialFlow). No OfficeKit-specific wording in the UI or generated scripts.

## Commands

```
npm run install:all
npm run dev:backend
npm run dev:frontend
npm run dev            # both at once
npm run desktop        # build and run the Electron app from source
npm run dist:win       # Windows installer → desktop/release/TutorialFlow-Setup-<version>.exe (unsigned)
```

From `backend/` with the backend (and OfficeKit) running:

```
node scripts/smoke-recorder.mjs         # recorder only
node scripts/e2e-pipeline.mjs           # login → TalentHub → Candidates, then the whole pipeline
npx tsx scripts/run-analysis.ts <id>    # analysis only, prints frames/activities/steps
```

## Where to change things

| Task | Location |
| --- | --- |
| UI pages | `frontend/src/pages/` (`LandingPage.tsx` = `/`, `DashboardPage.tsx` = Tutorials list at `/tutorials`, `TutorialPage.tsx` = the workflow, `HowItWorksPage.tsx` = user guide, `SettingsPage.tsx` = Gemini key/model, voice model download/delete, data folder with Open in File Explorer) |
| Settings API, Gemini key storage | `backend/src/routes/settings.ts`, `backend/src/services/geminiKey.ts`, `services/settings.ts` |
| Folders, browser detection (Chrome, then Edge) | `backend/src/config.ts` |
| Electron window, backend process, menu, quit handling, key encryption | `desktop/main.mjs` |
| Desktop build / installer | `desktop/build.mjs`, `desktop/electron-builder.yml` |
| Design tokens, all styles | `frontend/src/styles/` (`index.css` imports them; tokens in `tokens.css`) |
| Toasts, menus, status badge, inline rename | `frontend/src/components/` (`Toast.tsx`, `Menu.tsx`, `StatusBadge.tsx`, `EditableTitle.tsx`); status tone / next-step text in `lib/status.ts` |
| Brand / header | `frontend/src/components/Layout.tsx`, `frontend/index.html` |
| Step / script / privacy / voice editors | `frontend/src/components/editors/` |
| Progress bar | `frontend/src/components/JobProgress.tsx` |
| Generate Script / Create Video tasks | `backend/src/services/pipelineTasks.ts` |
| Tutorial polling while a task runs | `frontend/src/hooks/useTutorial.ts` |
| API client | `frontend/src/lib/api.ts` |
| Shared data shapes, voice list | `shared/pipelineTypes.ts` |
| Cursor motion / look | `shared/cursorPath.ts`, `shared/cursorShape.ts` |
| HTTP routes | `backend/src/routes/` (`pipeline.ts` = analyse/script/voice/render) |
| Chrome recorder, click + navigation capture | `backend/src/services/browserRecorder.ts` |
| Scene detection, OCR, steps | `backend/src/services/analysis/` |
| Personal-detail detection, text redaction, blur boxes | `backend/src/services/privacy.ts`; movement in `analysis/motion.ts`; UI in `frontend/src/components/editors/PrivacyEditor.tsx`, preview in `CursorOverlayPlayer.tsx` |
| Script wording (offline) / Gemini prompt | `backend/src/services/ai/mockProvider.ts`, `geminiProvider.ts` |
| Voice generation | `backend/src/services/voice.ts`, `tts.ts` |
| Narration timing, holds, subtitles | `backend/src/services/render/syncPlan.ts` |
| FFmpeg filter graph | `backend/src/services/render/videoComposer.ts` |
| Background tasks | `backend/src/services/jobs.ts` |
| Artifact files, stage summary | `backend/src/services/artifacts.ts` |
| Tutorial metadata storage | `backend/src/services/storage.ts` |

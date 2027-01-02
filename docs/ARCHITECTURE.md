# Architecture

Keep the app small and modular.

```
Frontend (:5174) ──HTTP──► Backend (:3001) ──CDP (:9333)──► Recorder Chrome window
                                │                              (user demonstrates here)
                                ▼
                     backend/data/tutorials/<id>/
                       tutorial.json     metadata + status
                       original.mp4      recording (no system cursor), never modified
                       clicks.json       t, x, y, viewport, label, kind, path
                       navigation.json   t, url (origin+path), title
                       analysis.json     OCR summaries, activities, steps
                       screen-text.json  OCR words with boxes per frame, screen changes
                       motion.json       per-frame tile movement (lets blur boxes follow moving text)
                       privacy.json      hide switch + personal-detail list (auto-found and user-added)
                       script.json       segments (subtitle + narration), approval
                       voice.json        voice, speed, per-segment clip + text hash
                       audio/*.wav       narration clips
                       final.mp4         rendered tutorial
                       cursor.mp4        optional cursor-only export
```

## Frontend

Pages: Landing (`/`), Tutorials (`/tutorials`, `DashboardPage`: search, status filter, row menu; `/history` redirects here), Recording (open site, start / pause / resume / stop / cancel), Tutorial workspace, How it works, Settings (`/settings`). The Tutorial workspace has a sticky header (inline rename, status, one primary action that follows the stage, a More menu with Record again / Download original / Start over), the video on the left (final video or the recording with cursor and blur preview) and Script / Steps / Privacy / Voice tabs on the right. Editors stay mounted across tabs, show a sticky save bar when dirty and save with Ctrl+S; Create Video is blocked while any editor has unsaved changes. Shared UI: `Toast`, `Menu`, `StatusBadge`, `EditableTitle`, `lib/status.ts`, `hooks/useSaveShortcut.ts`; design tokens and page styles live in `frontend/src/styles/` (`tokens.css` first, `index.css` imports them). `useTutorial` polls while `tutorial.job` is set. Old per-stage URLs redirect to `/tutorial/:id`.

## Backend

- `routes/tutorials.ts` — CRUD, media streaming, clicks. Tutorial responses include `job` and `stage` (which artifacts exist / are outdated).
- `routes/pipeline.ts` — `prepare-script` and `create-video` (used by the UI), `privacy` (GET / PUT), steps and script saves, plus per-stage analyse, script generate / approve, voice, segment regenerate, render, final video.
- `routes/recorder.ts` — open URL, start, pause, resume, stop, cancel, close, status.
- `routes/voices.ts` — voice list, cached voice previews. `routes/settings.ts` — remembered site URL, Gemini key (set/remove; only a hint is returned) and model, voice model state, download and delete (`services/tts.ts`), data folder (shown, and opened in File Explorer).
- `services/pipelineTasks.ts` — `prepareScript` (analyse if needed + write script) and `createVideo` (approve + voice + render).
- `services/analysis/` — `sceneDetector`, `ocr` (words with boxes), `motion` (tile movement, runs alongside OCR), `activityBuilder` (pure), `index` (orchestration).
- `services/privacy.ts` — personal-detail detection from OCR words, text redaction for the script and Gemini input, blur boxes that follow text using `motion.json`.
- `services/ai/` — `ScriptProvider` interface, mock and Gemini providers.
- `services/render/` — `syncPlan` (pure timing), `videoComposer` (FFmpeg graph: blur mask, holds, subtitles, cursor, narration), `finalRenderer`.
- `services/jobs.ts` — one background task per tutorial, in-memory progress.
- `services/files.ts` — `writeJsonFile` and `replaceFile`, a rename that retries while Windows locks the target.

No database. Each tutorial is a folder plus JSON files.

## Desktop app (`desktop/`)

```
TutorialFlow.exe (Electron main, desktop/main.mjs)
   ├─ utility process: dist/backend.mjs (the backend, bundled by esbuild) on 127.0.0.1:<free port>
   │     serves the API and the built UI (dist/web); data in %LOCALAPPDATA%\TutorialFlow\data
   └─ BrowserWindow → http://127.0.0.1:<port>/
```

- `build.mjs` builds the frontend, bundles the backend (npm packages stay external and load from `desktop/node_modules`, whose versions must match `backend/package.json`) and copies `backend/assets`. `electron-builder.yml` makes the NSIS installer.
- The shell passes folders, port and the decrypted Gemini key to the backend through environment variables. The backend sends `ready` (after listening) and `save-gemini-key` (Settings page) over `process.parentPort`; the shell encrypts the key with `safeStorage`.
- Quit: the shell warns if a recording or task is running, then sends `shutdown`; the backend kills FFmpeg, discards an unfinished take, closes the recorder browser and exits (killed after 5 s otherwise). If the backend stops unexpectedly the shell offers Restart.
- External links open in the user's browser; the window cannot navigate away from the app.

## Timing

Recording time (ms, pauses removed) is used by frames, clicks, navigation, steps, script segments and blur boxes. Blur is applied on the recording timeline before holds, so held frames stay blurred. The renderer converts recording time to output time with `toOutputTime` after holds are planned.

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
                       script.json       segments (subtitle + narration), approval
                       voice.json        voice, speed, per-segment clip + text hash
                       audio/*.wav       narration clips
                       final.mp4         rendered tutorial
                       cursor.mp4        optional cursor-only export
```

## Frontend

Pages: Dashboard, Recording, Tutorial (progress strip, preview/final video, Generate Script, Script editor with Rewrite Script / Start Over, Create Video panel with voice picker, collapsible Steps and Name), History, How it works. `useTutorial` polls while `tutorial.job` is set. Old per-stage URLs redirect to `/tutorial/:id`.

## Backend

- `routes/tutorials.ts` — CRUD, media streaming, clicks. Tutorial responses include `job` and `stage` (which artifacts exist / are outdated).
- `routes/pipeline.ts` — `prepare-script` and `create-video` (used by the UI), plus per-stage analyse, steps, script, approve, voice, segment regenerate, render, final video.
- `services/pipelineTasks.ts` — `prepareScript` (analyse if needed + write script) and `createVideo` (approve + voice + render).
- `services/files.ts` — `replaceFile`, a rename that retries while Windows locks the target.
- `routes/voices.ts` — voice list, cached voice previews.
- `routes/recorder.ts` — open URL, start, pause, resume, stop, status.
- `services/analysis/` — `sceneDetector`, `ocr`, `activityBuilder` (pure), `index` (orchestration).
- `services/ai/` — `ScriptProvider` interface, mock and Gemini providers.
- `services/render/` — `syncPlan` (pure timing), `videoComposer` (FFmpeg graph), `finalRenderer`.
- `services/jobs.ts` — one background task per tutorial, in-memory progress.

No database. Each tutorial is a folder plus JSON files.

## Timing

Recording time (ms, pauses removed) is used by frames, clicks, navigation, steps and script segments. The renderer converts recording time to output time with `toOutputTime` after holds are planned.

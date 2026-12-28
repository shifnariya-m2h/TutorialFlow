# Locked decisions

These override conflicting lines in the original PRD.

| Topic | Decision |
| --- | --- |
| Product | **AutoTuto**, a standalone product for any website. OfficeKit is only the test site. UI, scripts and voice previews use generic wording. |
| Tutorial app ports | Frontend `5174`, backend `3001`. OfficeKit (test site) stays on `5173`. |
| Site to record | Entered as a URL in the app. It can change. The last URL is remembered and saved per tutorial. |
| Recording method | The app opens its own Chrome window (puppeteer-core, dedicated profile) and records it with the DevTools screencast. Tab sharing (`getDisplayMedia`) was dropped because Chrome always bakes the real cursor into it. |
| Real cursor | Never in the recording. |
| Synthetic cursor | Smooth eased glide between click positions, arriving just before each click, with a press (shrink) animation. No mouse-path tracking. Same motion code in the preview overlay and the renderer. |
| Click capture | Injected `pointerdown` listener in the recorder window. Works on any URL. No helper code in the recorded site. |
| Analysis | Local: change detection + OCR + clicks + URL navigation. Page names come from URL paths (site root `/` = Home), not OCR. |
| Subtitles | Small step subtitles burned into the final video, taken from the script segment subtitles (editable in the script editor). |
| Sync | Narration starts ~0.9 s before its step's action. If narration would overlap the next step, the video holds a frame instead of cutting. The cursor keeps moving during holds. |
| Voice engine | Kokoro in Node (`kokoro-js`, fp32, CPU). fp32 measured about 3× faster than q8 here. One generation already uses every core, so lines are made one at a time; parallel processes measured slower. Python fallback (3.11–3.12) only if Node stops working. |
| Gemini | Optional (`GEMINI_API_KEY`, `GEMINI_MODEL` in `backend/.env`). Without a key the offline template writer is used. |
| Gemini payload | Step text only (titles, field names, button labels, page names). No frames, no OCR dumps, no typed values. |
| FFmpeg | Bundled via `@ffmpeg-installer/ffmpeg` (2018 build; has `tpad`, `loop`, `drawtext`). No manual install. |
| Storage | Local files only. `original.mp4` is always kept. A new take deletes analysis, script, voice and rendered videos. |
| Workflow | One page per tutorial with two buttons. **Generate Script** analyses and writes the script, then stops so the user can edit it. **Create Video** (approves the saved script) records the voice and renders. Later edits use **Update Video**. Default voice: Heart (`af_heart`). A How it works page explains the flow. |
| Auth | None in v1. |

## Privacy

- Recordings stay on this machine.
- Click capture records pointer position, a short control label, the control kind and the URL path. Password fields are labelled "Password" only. Typed values are never captured.
- Navigation keeps origin + path only (query strings and hashes are dropped).
- The recorder Chrome profile (and its logins) lives in `backend/data/chrome-profile/` and is gitignored.
- Users review and edit steps before any script is written.

## Known limits

- Only the first tab of the recorder window is recorded. Links that open a new tab are not followed.
- Clicks inside iframes are not captured.
- Recordings made before navigation capture existed (no `navigation.json`) get no page names; steps still work from click labels.
- Clicks on controls without text (icons) are flagged uncertain unless OCR finds text next to them.

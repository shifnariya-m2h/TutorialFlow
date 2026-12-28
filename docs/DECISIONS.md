# Locked decisions

These override conflicting lines in the original PRD.

| Topic | Decision |
| --- | --- |
| Product | **TutorialFlow**, a standalone product for any website. OfficeKit is only the test site. UI, scripts and voice previews use generic wording. |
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
| Storage | Local files only. `original.mp4` is always kept. A new take deletes analysis, screen text, motion, script, voice and rendered videos when it is stopped; a cancelled take is discarded and the previous recording stays. |
| Personal details | Detected locally from OCR and blurred by default, per-tutorial switch and review list. Details are also replaced in the script and Gemini input. Blur boxes follow moving text. See Privacy below. |
| Workflow | One page per tutorial with two buttons. **Generate Script** analyses and writes the script, then stops so the user can edit it. **Create Video** (approves the saved script) records the voice and renders. Later edits use **Update Video**. Default voice: Heart (`af_heart`). A How it works page explains the flow. |
| Auth | None in v1. |

## Privacy

- Recordings stay on this machine.
- Click capture records pointer position, a short control label, the control kind and the URL path. Password fields are labelled "Password" only. Typed values are never captured.
- Navigation keeps origin + path only (query strings and hashes are dropped).
- The recorder Chrome profile (and its logins) lives in `backend/data/chrome-profile/` and is gitignored.
- Users review and edit steps before any script is written.
- Personal details on screen (names, emails, phone numbers, ID numbers) are auto-detected from OCR during analysis and **blurred by default**. Each tutorial has a switch and a review list (untick mistakes, add missed words). When on, the same words are replaced in the script and in the step text sent to Gemini.
- Names are found by layout, not a name list: greeting + name, label + name ("Employee: …"), a name stacked above a job title or email, and columns under a Name header. ID numbers are 5+ digits or 3+ digits mixed with letters.
- Blur uses one `boxblur` merged through a `drawbox` mask: 52 boxes rendered in about 4 s, against about 18 s with one overlay per box.
- Blur boxes follow moving text. Analysis measures how each 32 px tile moves between frames (half-size block matching, coarse-to-fine, about 5 s for 46 s of video) and each box is carried frame by frame between OCR frames, corrected to land on where OCR sees the text next. While moving, a box covers both its positions in a step, plus 4 px. A box whose text is replaced (not moved) stays put until the screen settles. Measured on a sidebar opening: still boxes showed the name in 4 of 6 frames, followed boxes in none. 1,500 mask boxes add about 5 s to a 47 s render.
- Names in forms: the value under a short "… Name" label (not "Company Name", "Bank Name"…) is a name; a name column stops at the first cell that is not a name, so form labels below it are not taken.

## Known limits

- Only the first tab of the recorder window is recorded. Links that open a new tab are not followed.
- Clicks inside iframes are not captured.
- Recordings made before navigation capture existed (no `navigation.json`) get no page names; steps still work from click labels.
- Clicks on controls without text (icons) are flagged uncertain unless OCR finds text next to them.
- Privacy blur only covers text OCR can read. Tiny, lowercase or stylised names can be missed (users add them by hand). Text that only appears mid-scroll and is never on a settled screen is not read, so it cannot be blurred. Content that zooms (scales) rather than moves is followed only roughly. Text typed into a field is blurred from the moment the screen last changed, so the box can appear slightly before the text.

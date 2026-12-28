# TutorialFlow — working PRD

Primary source: the product requirements supplied for this project. `docs/DECISIONS.md` wins when the original text conflicts.

## Goal

Record one task on any website in Chrome, then produce a tutorial MP4 with English narration, a smooth cursor, and step subtitles. The user should not have to write steps by hand, and personal details on screen should not end up in the video.

## Workflow

Record → **Generate Script** (analyse + write) → edit script, steps, privacy list, voice → **Create Video** (voice + sync + render) → Download

The original brief listed Analyse, Generate Voice and Synchronise as separate stages; they now run inside the two buttons.

## Screens

1. Landing — what the app does, start button
2. Tutorials — new tutorial, all recordings with status, search, filter, download, delete
3. Recording — site URL, app-opened Chrome window, timer, pause / resume / stop / cancel, retake
4. Tutorial — video (final or recording preview) with Script / Steps / Privacy / Voice tabs and one primary action
5. How it works — the flow in plain words

## Recording rules

- Record the website URL the user enters, in an app-opened Chrome window
- Never include the real mouse cursor; generate a smooth cursor from clicks
- Never capture typed values; password fields are labelled "Password" only
- Microphone off by default
- Show duration and a recording indicator
- Keep the original recording unchanged
- Allow preview, retake and cancelling a take

## Privacy

- Names, emails, phone numbers and ID numbers on screen are detected locally and blurred by default
- The user can turn hiding off per tutorial, untick mistakes and add missed words
- When hiding is on, the same details are replaced in the script, the subtitles and the text sent to Gemini
- Blur follows text that scrolls or slides

## Later requirements

See the original product brief for analysis, script, voice, sync, and MP4 export. Apply `docs/DECISIONS.md` for Kokoro, text-only Gemini use, cursor overlay, subtitles and privacy.

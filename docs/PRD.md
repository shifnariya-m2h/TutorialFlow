# AutoTuto — working PRD

Primary source: the product requirements supplied for this project. `docs/DECISIONS.md` wins when the original text conflicts.

## Goal

Record one task on any website in Chrome, then produce a tutorial MP4 with English narration, a smooth cursor, and step subtitles. The user should not have to write steps by hand.

## Workflow

Record → Analyse → Generate Script → Review → Generate Voice → Synchronise → Download

## Phase 1 screens

1. Dashboard — new tutorial, recent items, status, preview
2. Recording — tab capture, timer, pause/resume/stop, retake, save
3. History — previous recordings, preview, delete

## Recording rules

- Record the website URL the user enters, in an app-opened Chrome window
- Never include the real mouse cursor; generate a smooth cursor from clicks
- Microphone off by default
- Show duration and a recording indicator
- Keep the original recording unchanged
- Allow preview and retake

## Later requirements

See the original product brief for analysis, script, voice, sync, and MP4 export. Apply `docs/DECISIONS.md` for Kokoro, text-only Gemini use, cursor overlay, and subtitles.

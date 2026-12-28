# TutorialFlow

Local app that turns a screen recording of any website into a narrated tutorial video: smooth synthetic cursor, step subtitles and a natural English voice. Names, emails, phone numbers and ID numbers on screen are blurred by default. Everything runs on this computer.

**Record → Generate Script → edit it → Create Video.** The app's **How it works** page explains each step.

It runs two ways from the same code:

- **Desktop app (Windows)** for end users: an installer built with Electron (`desktop/`).
- **Web dev mode** for development: Vite UI on http://localhost:5174 and the API on http://localhost:3001.

## Requirements

- Node.js 20.12+ (development only; the desktop app includes everything it needs)
- Google Chrome or Microsoft Edge (or set `CHROME_PATH`). Recordings are made in a separate window of this browser.

## Development (web dev mode)

```bash
npm run install:all
npm run dev
```

Or in two terminals: `npm run dev:backend` and `npm run dev:frontend`.

Optional: add a Gemini key on the **Settings** page (saved in `backend/data/secrets.json`), or copy `backend/.env.example` to `backend/.env` and set `GEMINI_API_KEY`. Without a key, a built-in offline writer is used. Set `DEFAULT_SITE_URL` in `backend/.env` to pre-fill the site address on the recording page.

The first analysis downloads the OCR language data (5 MB) and the first voice use downloads the Kokoro model (about 330 MB) into `backend/data/models/`. **Settings → Voice model** shows the download and can start or retry it.

## Desktop app

```bash
npm run desktop     # build and run the Electron app from source
npm run dist:win    # build the Windows installer: desktop/release/TutorialFlow-Setup-<version>.exe
```

- The installer is per-user (no admin rights), about 210 MB, and lets the user pick the folder. It is **not code-signed yet**, so Windows SmartScreen shows "Windows protected your PC" (More info → Run anyway). To sign, set `CSC_LINK` / `CSC_KEY_PASSWORD` or add `azureSignOptions` in `desktop/electron-builder.yml`.
- Data lives in `%LOCALAPPDATA%\TutorialFlow\data` (tutorials, models, recorder browser profile) and stays when the app is uninstalled. Logs are in `%LOCALAPPDATA%\TutorialFlow\logs`. **File → Open data folder / Open log folder** opens them.
- The Gemini key is entered on the Settings page and stored encrypted for the Windows account (Electron `safeStorage`, DPAPI). `backend/.env` is not used.
- The voice model is downloaded on first use (Settings shows progress; Create Video shows it too).

## Making a tutorial

1. Click **New Tutorial**, name it after the task (e.g. "Change your password"), enter the site URL and click **Open**. A separate Chrome (or Edge) window opens; sign in there the first time.
2. **Start Recording**, demonstrate the task in the recorder window, then **Stop Recording** and **Continue to Script**. **Cancel Recording** throws a take away and keeps the previous recording.
3. Click **Generate Script**. It finds the steps, looks for personal details on screen and writes the narration (about 15 seconds for a short recording).
4. The video plays on the left, the script on the right. Edit the narration and subtitles, then **Save Script** (or Ctrl+S). Click a ▶ time to jump to that moment. Optionally:
   - fix or remove steps in the **Steps** tab (the step subtitles update automatically; **Rewrite Script** writes all lines again),
   - add a step at a time you choose with **+ Add step** (Script or Steps tab); its line goes into the script,
   - check the **Privacy** tab: turn hiding on or off, untick anything that is not personal, add names it missed. Blurred areas show on the Recording tab and follow text that scrolls or slides,
   - pick another voice in the **Voice** tab (Heart by default).
5. Click **Create Video**. It records the voice and creates the MP4. Then **Download MP4**. The original recording is never changed.
6. Later edits: change and save, then **Update Video**. Only changed lines are re-recorded.

## Third-party components

FFmpeg (GPL build via `@ffmpeg-installer/ffmpeg`), Kokoro-82M voice model (Apache 2.0), Tesseract / tesseract.js (Apache 2.0), Noto Sans subtitle font (SIL Open Font License, `backend/assets/fonts/OFL.txt`). Check the licence obligations before distributing the installer.

## Docs

- [Agent guide](AGENTS.md)
- [Decisions](docs/DECISIONS.md)
- [Phases](docs/PHASES.md)
- [Architecture](docs/ARCHITECTURE.md)
- [PRD](docs/PRD.md)

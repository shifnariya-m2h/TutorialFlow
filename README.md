# AutoTuto

Local app that turns a screen recording of any website into a narrated tutorial video: smooth synthetic cursor, step subtitles and a natural English voice. Everything runs on this computer.

**Record → Generate Script → edit it → Create Video.** The app's **How it works** page explains each step.

## Ports

- Tutorial UI: http://localhost:5174
- API: http://localhost:3001

## Requirements

- Node.js 20.12+
- Google Chrome (or set `CHROME_PATH` for the backend)

## Setup

```bash
npm run install:all
```

Start the API and UI in two terminals:

```bash
npm run dev:backend
npm run dev:frontend
```

Optional: copy `backend/.env.example` to `backend/.env` and set `GEMINI_API_KEY` to write scripts with Gemini. Without it, a built-in offline writer is used.

The first analysis downloads the OCR language data and the first voice preview downloads the Kokoro model (about 310 MB) into `backend/data/models/`.

## Making a tutorial

1. Click **New Tutorial**, name it after the task (e.g. "Change your password"), enter the site URL and click **Open**. A separate Chrome window opens; sign in there the first time.
2. **Start Recording**, demonstrate the task in the recorder window, then **Stop Recording** and **Continue to Script**.
3. Click **Generate Script**. It finds the steps and writes the narration (about 15 seconds for a short recording).
4. The video plays on the left, the script on the right. Edit the narration and subtitles, then **Save Script** (or Ctrl+S). Click a ▶ time to jump to that moment. Optionally fix or remove steps in the **Steps** tab (the step subtitles update automatically; **Rewrite Script** writes all lines again) or pick another voice in the **Voice** tab (Heart by default).
5. Click **Create Video**. It records the voice and creates the MP4. Then **Download MP4**. The original recording is never changed.
6. Later edits: change and save, then **Update Video**. Only changed lines are re-recorded.

Set `DEFAULT_SITE_URL` in `backend/.env` to pre-fill the site address on the recording page.

## Docs

- [Agent guide](AGENTS.md)
- [Decisions](docs/DECISIONS.md)
- [Phases](docs/PHASES.md)
- [Architecture](docs/ARCHITECTURE.md)

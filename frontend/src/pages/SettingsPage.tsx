import { useEffect, useState } from "react";
import { useToast } from "../components/Toast";
import { downloadVoiceModel, getSettings, saveGeminiSettings } from "../lib/api";
import { errorMessage } from "../lib/format";
import type { AppSettings } from "../types";

const BROWSER_NAMES = { Chrome: "Google Chrome", Edge: "Microsoft Edge" } as const;

/** Script writer (optional Gemini key), voice model download, recording browser and data folder. */
export function SettingsPage() {
  const notify = useToast();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [startingDownload, setStartingDownload] = useState(false);

  const downloading = startingDownload || settings?.voiceModel.status === "downloading";

  useEffect(() => {
    getSettings()
      .then((loaded) => {
        setSettings(loaded);
        setModel(loaded.geminiModel);
      })
      .catch((err) => setError(errorMessage(err, "Could not load settings")));
  }, []);

  useEffect(() => {
    if (!downloading) return;
    const timer = window.setInterval(() => {
      getSettings()
        .then((loaded) => {
          setSettings(loaded);
          if (loaded.voiceModel.status !== "missing") setStartingDownload(false);
        })
        .catch(() => undefined);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [downloading]);

  async function saveGemini(changes: { apiKey?: string; model?: string }, done: string) {
    setSaving(true);
    try {
      const saved = await saveGeminiSettings(changes);
      setSettings(saved);
      setModel(saved.geminiModel);
      setApiKey("");
      notify(done);
    } catch (err) {
      notify(errorMessage(err, "Could not save the settings"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function onDownload() {
    setStartingDownload(true);
    try {
      await downloadVoiceModel();
    } catch (err) {
      setStartingDownload(false);
      notify(errorMessage(err, "Could not start the download"), "error");
    }
  }

  if (error) return <p className="banner error">{error}</p>;
  if (!settings) return <p className="note">Loading settings…</p>;

  const voiceModel = settings.voiceModel;
  const percent = Math.round(voiceModel.progress * 100);
  const modelChanged = model.trim() !== settings.geminiModel;

  return (
    <section className="settings">
      <div className="hero">
        <div>
          <h1>Settings</h1>
          <p className="lede">Everything here is stored on this computer.</p>
        </div>
      </div>

      <div className="stack">
        <div className="panel">
          <h2>Script writing</h2>
          <p className="note">
            Generate Script uses: <strong>{settings.scriptProvider}</strong>. Without a Gemini key, scripts are written
            offline from templates. With a key, Google Gemini writes more natural wording. Only step text (step titles,
            button and field names, page names) is sent to Google, never the video or what is on screen.
          </p>

          {settings.geminiKeySet ? (
            <div className="inline-field">
              <span className="grow">A Gemini key ending in …{settings.geminiKeyHint} is saved.</span>
              <button type="button" className="danger" disabled={saving} onClick={() => void saveGemini({ apiKey: "" }, "Gemini key removed")}>
                Remove key
              </button>
            </div>
          ) : null}

          <form
            className="field"
            onSubmit={(event) => {
              event.preventDefault();
              if (apiKey.trim()) void saveGemini({ apiKey: apiKey.trim() }, "Gemini key saved");
            }}
          >
            {settings.geminiKeySet ? "Replace the Gemini API key" : "Gemini API key (optional)"}
            <div className="inline">
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={apiKey}
                placeholder="Paste your key"
                onChange={(event) => setApiKey(event.target.value)}
              />
              <button type="submit" className="primary" disabled={!apiKey.trim() || saving}>
                Save key
              </button>
            </div>
            <span className="hint">
              Get a free key from{" "}
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                Google AI Studio
              </a>
              . {settings.desktop ? "It is stored encrypted for your Windows account." : "It is stored in backend/data/secrets.json."}
            </span>
          </form>

          <form
            className="field"
            onSubmit={(event) => {
              event.preventDefault();
              if (modelChanged) void saveGemini({ model: model.trim() }, "Gemini model saved");
            }}
          >
            Gemini model
            <div className="inline">
              <input value={model} spellCheck={false} onChange={(event) => setModel(event.target.value)} />
              <button type="submit" disabled={!modelChanged || !model.trim() || saving}>
                Save model
              </button>
            </div>
            <span className="hint">Leave as gemini-2.5-flash unless you know you need another model.</span>
          </form>
        </div>

        <div className="panel">
          <h2>Voice model</h2>
          {voiceModel.status === "ready" ? (
            <p className="banner success">The voice model is downloaded. Voices work offline.</p>
          ) : null}
          {voiceModel.status === "missing" && !downloading ? (
            <p className="note">
              The voices need a one-time download of about 330 MB. It starts by itself the first time you create a video
              or play a voice sample, or you can download it now.
            </p>
          ) : null}
          {voiceModel.status === "error" && !downloading ? <p className="banner error">{voiceModel.error}</p> : null}
          {downloading ? (
            <div className="job">
              <div className="job-head">
                <span className="spinner" aria-hidden="true" />
                <span aria-live="polite">Downloading the voice model…</span>
                <strong>{percent}%</strong>
              </div>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Voice model download">
                <div style={{ width: `${Math.max(3, percent)}%` }} />
              </div>
            </div>
          ) : null}
          {voiceModel.status !== "ready" && !downloading ? (
            <div>
              <button type="button" className="primary" onClick={() => void onDownload()}>
                {voiceModel.status === "error" ? "Try again" : "Download now"}
              </button>
            </div>
          ) : null}
        </div>

        <div className="panel">
          <h2>Recording browser</h2>
          {settings.browserName ? (
            <p className="note">
              Recordings are made in a separate {BROWSER_NAMES[settings.browserName]} window with its own profile, so
              your everyday browser is not touched.
            </p>
          ) : (
            <p className="banner error">
              Google Chrome or Microsoft Edge is needed to record. Install Google Chrome, then restart TutorialFlow.
            </p>
          )}
        </div>

        <div className="panel">
          <h2>Data folder</h2>
          <p className="note">Recordings, scripts, voices and videos are saved in:</p>
          <code className="path">{settings.dataDir}</code>
        </div>
      </div>
    </section>
  );
}

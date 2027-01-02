import { useEffect, useState } from "react";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { SectionCard } from "../components/SectionCard";
import { useToast } from "../components/Toast";
import { deleteVoiceModel, downloadVoiceModel, getSettings, openDataFolder, saveGeminiSettings, saveSiteUrl } from "../lib/api";
import { errorMessage } from "../lib/format";
import type { AppSettings } from "../types";

/** Script writer (optional Gemini key), voice model download or removal, browser and the data folder. */
export function SettingsPage() {
  const notify = useToast();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [siteUrl, setSiteUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingSite, setSavingSite] = useState(false);
  const [startingDownload, setStartingDownload] = useState(false);
  const [removingModel, setRemovingModel] = useState(false);

  const downloading = startingDownload || settings?.voiceModel.status === "downloading";

  useEffect(() => {
    getSettings()
      .then((loaded) => {
        setSettings(loaded);
        setModel(loaded.geminiModel);
        setSiteUrl(loaded.lastUrl);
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

  async function onSaveSite(event: React.FormEvent) {
    event.preventDefault();
    setSavingSite(true);
    try {
      const saved = await saveSiteUrl(siteUrl.trim());
      setSettings(saved);
      setSiteUrl(saved.lastUrl);
      notify(saved.lastUrl ? "Default website saved" : "Default website cleared");
    } catch (err) {
      notify(errorMessage(err, "Could not save the website"), "error");
    } finally {
      setSavingSite(false);
    }
  }

  async function onDeleteModel() {
    if (!window.confirm("Delete the voice model (about 330 MB)? It downloads again the next time you create a video.")) return;
    setRemovingModel(true);
    try {
      const voiceModel = await deleteVoiceModel();
      setSettings((current) => (current ? { ...current, voiceModel } : current));
      notify("Voice model deleted");
    } catch (err) {
      notify(errorMessage(err, "Could not delete the voice model"), "error");
    } finally {
      setRemovingModel(false);
    }
  }

  async function onOpenFolder() {
    try {
      await openDataFolder();
    } catch (err) {
      notify(errorMessage(err, "Could not open the folder"), "error");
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
  const siteChanged = siteUrl.trim() !== settings.lastUrl;

  const voiceChip =
    voiceModel.status === "ready"
      ? { tone: "success", label: "Model ready" }
      : voiceModel.status === "downloading"
        ? { tone: "info", label: "Downloading" }
        : voiceModel.status === "error"
          ? { tone: "danger", label: "Download failed" }
          : { tone: "neutral", label: "Not downloaded" };

  return (
    <section className="settings">
      <PageHeader
        title="Settings"
        description="Configure AI narration, local voice models, browser capture defaults, and local storage folders."
      />

      <div className="settings-grid">
        <SectionCard
          icon="sparkles"
          title="AI Configuration"
          chip={
            <span className={`status tone-${settings.geminiKeySet ? "success" : "neutral"}`}>
              {settings.geminiKeySet ? "Gemini connected" : "Offline writer"}
            </span>
          }
        >
          <p className="note">
            Generate Script uses: <strong>{settings.scriptProvider}</strong>. Without a Gemini key, scripts are written
            offline from templates. With a key, Google Gemini writes more natural wording. Only step text (step titles,
            button and field names, page names) is sent to Google, never the video or what is on screen.
          </p>

          {settings.geminiKeySet ? (
            <div className="key-row">
              <span className="key-field" aria-hidden="true">
                ••••••••••••••••••••{settings.geminiKeyHint}
              </span>
              <button
                type="button"
                className="danger small"
                disabled={saving}
                onClick={() => void saveGemini({ apiKey: "" }, "Gemini key removed")}
              >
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

          <div className="offline-row">
            <div>
              <strong>Offline built-in script writer</strong>
              <small>Used automatically when no API key is configured or offline.</small>
            </div>
            <span className="status tone-success">Available</span>
          </div>
        </SectionCard>

        <SectionCard
          icon="mic"
          title="Voice Model (Kokoro Local TTS)"
          chip={<span className={`status tone-${voiceChip.tone}`}>{voiceChip.label}</span>}
        >
          {downloading ? (
            <div className="job">
              <div className="job-head">
                <span className="spinner" aria-hidden="true" />
                <span aria-live="polite">Downloading the voice model…</span>
                <strong>{percent}%</strong>
              </div>
              <div
                className="progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                aria-label="Voice model download"
              >
                <div style={{ width: `${Math.max(3, percent)}%` }} />
              </div>
            </div>
          ) : null}

          {voiceModel.status === "ready" ? (
            <p className="note">The voice model is downloaded. Voices work offline, about 330 MB on disk.</p>
          ) : null}
          {voiceModel.status === "missing" && !downloading ? (
            <p className="note">
              The voices need a one-time download of about 330 MB. It starts by itself the first time you create a video
              or play a voice sample, or you can download it now.
            </p>
          ) : null}
          {voiceModel.status === "error" && !downloading ? <p className="banner error">{voiceModel.error}</p> : null}

          <div className="settings-actions">
            {voiceModel.status !== "ready" && !downloading ? (
              <button type="button" className="primary" onClick={() => void onDownload()}>
                <Icon name="download" />
                {voiceModel.status === "error" ? "Try again" : "Download now"}
              </button>
            ) : null}
            {voiceModel.status === "ready" ? (
              <button type="button" className="danger" disabled={removingModel} onClick={() => void onDeleteModel()}>
                <Icon name="trash" />
                {removingModel ? "Deleting…" : "Delete voice model"}
              </button>
            ) : null}
            <span className="note small">
              {voiceModel.status === "ready"
                ? "Deleting frees about 330 MB. Voices download again when next needed."
                : "Voices are made on this computer; no audio leaves the machine."}
            </span>
          </div>
        </SectionCard>

        <SectionCard
          icon="monitor"
          title="Browser Configuration"
          chip={
            <span className={`status tone-${settings.browserName ? "success" : "danger"}`}>
              {settings.browserName ? `${settings.browserName} found` : "No browser found"}
            </span>
          }
        >
          <div className="field">
            Capture browser
            <div className="readonly-field">
              {settings.browserName
                ? `Google ${settings.browserName === "Chrome" ? "Chrome" : "Microsoft Edge"} (recommended)`
                : "Install Google Chrome or Microsoft Edge to record"}
            </div>
            <span className="hint">TutorialFlow opens its own window in this browser and records only that page.</span>
          </div>

          <form className="field" onSubmit={(event) => void onSaveSite(event)}>
            Default website URL
            <div className="inline">
              <input
                value={siteUrl}
                spellCheck={false}
                placeholder="https://example.com"
                onChange={(event) => setSiteUrl(event.target.value)}
              />
              <button type="submit" className="primary" disabled={!siteChanged || savingSite}>
                Save
              </button>
            </div>
            <span className="hint">Pre-fills the address on the recording page. Leave empty to start blank.</span>
          </form>
        </SectionCard>

        <div className="settings-two">
          <SectionCard icon="folder" title="Storage">
            <div className="field">
              Data folder
              <div className="inline">
                <code className="path grow">{settings.dataDir}</code>
                <button type="button" onClick={() => void onOpenFolder()}>
                  <Icon name="folder" />
                  Open
                </button>
              </div>
              <span className="hint">Recordings, scripts, voices and videos stay on this computer.</span>
            </div>
          </SectionCard>

          <SectionCard icon="info" title="Application Information">
            <div className="info-row">
              <span>Version</span>
              <strong>
                {settings.appVersion ? `v${settings.appVersion}` : "—"}
                {settings.desktop ? " (Windows x64)" : " (web dev mode)"}
              </strong>
            </div>
            <p className="note small">
              TutorialFlow converts website recordings into narrated, privacy-protected MP4 tutorials using local Kokoro
              speech synthesis and an optional Gemini script writer.
            </p>
          </SectionCard>
        </div>
      </div>
    </section>
  );
}

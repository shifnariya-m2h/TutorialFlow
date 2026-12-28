import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CursorOverlayPlayer } from "../components/CursorOverlayPlayer";
import { useRecorderStatus } from "../hooks/useRecorderStatus";
import {
  getClicks,
  getSettings,
  getTutorial,
  openRecorderSite,
  pauseRecording,
  recordingUrl,
  renameTutorial,
  resumeRecording,
  startRecording,
  stopRecording,
} from "../lib/api";
import { formatDuration } from "../lib/format";
import type { ClickEvent, Tutorial } from "../types";

export function RecordingPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { status, setStatus, error: statusError } = useRecorderStatus();
  const [tutorial, setTutorial] = useState<Tutorial | null>(null);
  const [clicks, setClicks] = useState<ClickEvent[]>([]);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCursor, setShowCursor] = useState(true);
  const wasRecordingRef = useRef(false);

  async function loadTutorial() {
    const item = await getTutorial(id);
    setTutorial(item);
    setName(item.name);
    if (item.recordingFile) setClicks(await getClicks(id));
    return item;
  }

  useEffect(() => {
    Promise.all([loadTutorial(), getSettings()])
      .then(([item, settings]) => setUrl(item.sourceUrl || settings.lastUrl))
      .catch((err: Error) => setError(err.message));
    // Load once per tutorial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const recording = status?.recording?.tutorialId === id ? status.recording : null;
  const otherRecording = status?.recording && status.recording.tutorialId !== id;
  const building = busy === "stop" || status?.finishingTutorialId === id;

  // The recording also ends if the recorder window is closed; reload the result then.
  useEffect(() => {
    if (recording) {
      wasRecordingRef.current = true;
    } else if (wasRecordingRef.current && !building) {
      wasRecordingRef.current = false;
      void loadTutorial().catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, building]);

  async function run(action: string, fn: () => Promise<void>) {
    setBusy(action);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  }

  const onOpen = () =>
    run("open", async () => {
      setStatus(await openRecorderSite(url));
    });

  const onStart = () =>
    run("start", async () => {
      setStatus(await startRecording(id));
    });

  const onPause = () =>
    run("pause", async () => {
      setStatus(await pauseRecording());
    });

  const onResume = () =>
    run("resume", async () => {
      setStatus(await resumeRecording());
    });

  const onStop = () =>
    run("stop", async () => {
      wasRecordingRef.current = false;
      const updated = await stopRecording();
      setTutorial(updated);
      setClicks(await getClicks(id));
    });

  const onSave = () =>
    run("save", async () => {
      if (name.trim() && name.trim() !== tutorial?.name) await renameTutorial(id, name.trim());
      navigate(`/tutorial/${id}`);
    });

  const browserOpen = Boolean(status?.browserOpen);
  const hasRecording = Boolean(tutorial?.recordingFile) && !recording && !building;
  const indicator = recording?.status ?? (building ? "building" : "idle");

  return (
    <section>
      <p className="eyebrow">
        <Link to="/">Dashboard</Link> · Record module
      </p>
      <h1>Record a website module</h1>
      <p className="lede">
        AutoTuto opens its own Chrome window and records it without the real mouse cursor. A smooth
        cursor is generated from your clicks.
      </p>

      {error || statusError ? <p className="banner error">{error || statusError}</p> : null}
      {status && !status.chromeFound ? (
        <p className="banner error">Google Chrome was not found on this computer. Set CHROME_PATH for the backend.</p>
      ) : null}
      {otherRecording ? (
        <p className="banner error">Another tutorial is recording. Stop it before starting this one.</p>
      ) : null}

      <div className="record-grid">
        <div className="panel stack">
          <div>
            <h2>1. Website</h2>
            <label className="field">
              Website URL
              <div className="inline">
                <input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com"
                  disabled={Boolean(recording) || building}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void onOpen();
                  }}
                />
                <button onClick={() => void onOpen()} disabled={!url.trim() || busy !== null || Boolean(recording) || building}>
                  {busy === "open" ? "Opening…" : browserOpen ? "Go" : "Open"}
                </button>
              </div>
            </label>
            <p className="note small">
              {browserOpen
                ? `Recorder window: ${status?.currentUrl}`
                : "The recorder window is not open yet."}{" "}
              Sign in inside that window once; it remembers you.
            </p>
          </div>

          <div>
            <h2>2. Record</h2>
            <div className={`rec-indicator ${indicator}`}>
              <span className="dot" />
              {indicator === "idle" && (browserOpen ? "Ready to record" : "Open the website first")}
              {indicator === "recording" && "Recording"}
              {indicator === "paused" && "Paused"}
              {indicator === "building" && "Building video…"}
              {recording ? <span className="muted">{recording.clickCount} clicks</span> : null}
              <strong>{formatDuration(recording?.elapsedMs ?? tutorial?.durationMs ?? 0)}</strong>
            </div>

            <div className="controls">
              {!recording && !building ? (
                <button
                  className="primary"
                  onClick={() => void onStart()}
                  disabled={!browserOpen || busy !== null || Boolean(otherRecording)}
                >
                  {busy === "start" ? "Starting…" : tutorial?.recordingFile ? "Retake" : "Start Recording"}
                </button>
              ) : null}
              {recording?.status === "recording" ? (
                <button onClick={() => void onPause()} disabled={busy !== null}>
                  Pause
                </button>
              ) : null}
              {recording?.status === "paused" ? (
                <button onClick={() => void onResume()} disabled={busy !== null}>
                  Resume
                </button>
              ) : null}
              {recording ? (
                <button className="danger" onClick={() => void onStop()} disabled={busy !== null}>
                  Stop Recording
                </button>
              ) : null}
            </div>
            <p className="note small">
              Start brings the recorder window to the front. Switch back here to pause or stop.
            </p>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2>Preview</h2>
            {hasRecording ? (
              <label className="toggle">
                <input type="checkbox" checked={showCursor} onChange={(e) => setShowCursor(e.target.checked)} />
                Smooth cursor
              </label>
            ) : null}
          </div>
          {hasRecording && tutorial ? (
            <>
              <CursorOverlayPlayer src={recordingUrl(tutorial)} clicks={clicks} showCursor={showCursor} />
              <p className="note small">{clicks.length} clicks captured.</p>
              <div className="save-box">
                <label className="field">
                  Tutorial name
                  <input value={name} onChange={(event) => setName(event.target.value)} />
                </label>
                <div className="controls">
                  <button className="primary" onClick={() => void onSave()} disabled={busy !== null}>
                    Save and Continue
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="preview placeholder">
              {building ? "Building the video…" : "The recording preview will appear here."}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

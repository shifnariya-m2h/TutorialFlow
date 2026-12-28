import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CursorOverlayPlayer } from "../components/CursorOverlayPlayer";
import { useRecorderStatus } from "../hooks/useRecorderStatus";
import {
  cancelRecording,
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

type SaveState = "idle" | "saving" | "saved" | "error";

export function RecordingPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { status, setStatus, error: statusError } = useRecorderStatus();
  const [tutorial, setTutorial] = useState<Tutorial | null>(null);
  const [clicks, setClicks] = useState<ClickEvent[]>([]);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [nameState, setNameState] = useState<SaveState>("idle");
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

  const onCancel = () => {
    const kept = tutorial?.recordingFile ? " Your previous recording is kept." : "";
    if (!window.confirm(`Discard this take? Nothing from it is saved.${kept}`)) return;
    void run("cancel", async () => {
      wasRecordingRef.current = false;
      setStatus(await cancelRecording());
    });
  };

  const onSave = () =>
    run("save", async () => {
      if (name.trim() && name.trim() !== tutorial?.name) await renameTutorial(id, name.trim());
      navigate(`/tutorial/${id}`);
    });

  /** The name feeds the narration intro, so it is saved as soon as the field loses focus. */
  async function saveName() {
    const trimmed = name.trim();
    if (!tutorial || !trimmed || trimmed === tutorial.name) {
      if (!trimmed && tutorial) setName(tutorial.name);
      return;
    }
    setNameState("saving");
    try {
      setTutorial(await renameTutorial(id, trimmed));
      setNameState("saved");
    } catch {
      setNameState("error");
    }
  }

  const browserOpen = Boolean(status?.browserOpen);
  const browserName = status?.browserName ?? "Chrome";
  const hasRecording = Boolean(tutorial?.recordingFile) && !recording && !building;
  const indicator = recording?.status ?? (building ? "building" : "idle");
  const recordStep = hasRecording ? "done" : browserOpen ? "current" : "";

  return (
    <section>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/tutorials">Tutorials</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{tutorial?.name ?? "New tutorial"}</span>
      </nav>
      <h1>Record your tutorial</h1>
      <p className="lede">
        TutorialFlow opens its own {browserName} window and records only the page, not your mouse pointer. A smooth cursor
        is drawn later from your clicks. Typed text is never captured.
      </p>

      {error || statusError ? <p className="banner error">{error || statusError}</p> : null}
      {status && !status.chromeFound ? (
        <p className="banner error">
          Google Chrome or Microsoft Edge is needed to record. Install Google Chrome, then restart TutorialFlow.
        </p>
      ) : null}
      {otherRecording ? (
        <p className="banner error">Another tutorial is recording. Stop it before starting this one.</p>
      ) : null}

      <div className="record-grid">
        <div className="panel stack">
          <div>
            <h2 className="step-title">
              <span className={`step-badge ${/^Tutorial \d/.test(tutorial?.name ?? "") ? "current" : "done"}`}>1</span> Name
              the tutorial
            </h2>
            <label className="field">
              <span>
                Tutorial name{" "}
                <span className="save-state" aria-live="polite">
                  {nameState === "saving" ? "Saving…" : nameState === "saved" ? "Saved" : nameState === "error" ? "Not saved" : ""}
                </span>
              </span>
              <input
                value={name}
                placeholder="e.g. Add a new user"
                onChange={(event) => {
                  setName(event.target.value);
                  setNameState("idle");
                }}
                onBlur={() => void saveName()}
                onKeyDown={(event) => {
                  if (event.key === "Enter") void saveName();
                }}
                disabled={!tutorial}
              />
              <span className="hint">Describe the task. The video introduction uses this name.</span>
            </label>
          </div>

          <div>
            <h2 className="step-title">
              <span className={`step-badge ${browserOpen ? "done" : "current"}`}>2</span> Open the website
            </h2>
            <label className="field">
              Website address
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
                <button
                  className={browserOpen ? "" : "primary"}
                  onClick={() => void onOpen()}
                  disabled={!url.trim() || busy !== null || Boolean(recording) || building}
                >
                  {busy === "open" ? "Opening…" : browserOpen ? "Go" : "Open"}
                </button>
              </div>
            </label>
            <p className="note small">
              {browserOpen ? `Recorder window: ${status?.currentUrl}. ` : `Opens in a separate ${browserName} window. `}
              Sign in there once; it remembers you.
            </p>
          </div>

          <div>
            <h2 className="step-title">
              <span className={`step-badge ${recordStep}`}>3</span> Record the task
            </h2>
            <div className={`rec-indicator ${indicator}`} role="status">
              <span className="dot" aria-hidden="true" />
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
                  className={browserOpen && !hasRecording ? "primary" : ""}
                  onClick={() => void onStart()}
                  disabled={!browserOpen || busy !== null || Boolean(otherRecording)}
                >
                  {busy === "start" ? "Starting…" : tutorial?.recordingFile ? "Record Again" : "Start Recording"}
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
                <>
                  <button className="primary" onClick={() => void onStop()} disabled={busy !== null}>
                    Stop Recording
                  </button>
                  <button className="danger" onClick={() => void onCancel()} disabled={busy !== null}>
                    {busy === "cancel" ? "Cancelling…" : "Cancel Recording"}
                  </button>
                </>
              ) : null}
            </div>
            <p className="note small">
              {tutorial?.recordingFile && !recording
                ? "Recording again replaces the current take and everything made from it."
                : "Start brings the recorder window to the front. Switch back here to pause, stop or cancel."}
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
              <p className="note small">
                {formatDuration(tutorial.durationMs)} recorded · {clicks.length} clicks captured.
              </p>
              <div className="controls">
                <button className="primary" onClick={() => void onSave()} disabled={busy !== null}>
                  Continue to Script →
                </button>
              </div>
            </>
          ) : (
            <div className="preview placeholder">
              {building ? "Building the video…" : "Your recording appears here after you stop."}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

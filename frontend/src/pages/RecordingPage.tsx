import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CursorOverlayPlayer } from "../components/CursorOverlayPlayer";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { StatTile } from "../components/StatTile";
import { StepRail, type RailStep } from "../components/StepRail";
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

  const railSteps: RailStep[] = [
    { id: "setup", label: "Setup", state: "done" },
    { id: "open", label: "Open Website", state: browserOpen || recording || hasRecording ? "done" : "active" },
    {
      id: "record",
      label: "Record",
      state: hasRecording ? "done" : recording || browserOpen ? "active" : "todo",
    },
    {
      id: "review",
      label: "Review Recording",
      state: hasRecording ? (tutorial?.stage.hasScript ? "done" : "active") : "todo",
    },
    {
      id: "script",
      label: "Generate Script",
      state: tutorial?.stage.hasScript ? "done" : hasRecording ? "active" : "todo",
    },
  ];

  const stateChip = recording
    ? recording.status === "paused"
      ? { tone: "attention", label: "Paused" }
      : { tone: "danger", label: "Recording active" }
    : building
      ? { tone: "info", label: "Building video" }
      : hasRecording
        ? { tone: "success", label: "Recorded" }
        : { tone: "neutral", label: "Not started" };

  const liveClicks = recording ? recording.clickCount : clicks.length;
  const elapsed = recording?.elapsedMs ?? tutorial?.durationMs ?? 0;
  const shownClicks = clicks.slice(-4);

  return (
    <section>
      <PageHeader
        breadcrumb={
          <>
            <Link to="/tutorials">Tutorials</Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{tutorial?.name ?? "New tutorial"}</span>
          </>
        }
        title={
          <span className="title-with-chip">
            Recording Workspace
            <span className={`status tone-${stateChip.tone}`}>{stateChip.label}</span>
          </span>
        }
        description={
          recording || browserOpen
            ? `Capturing: ${status?.currentUrl || url || "—"}`
            : `TutorialFlow opens its own ${browserName} window and records only the page, not your mouse pointer. Typed text is never captured.`
        }
      />

      <StepRail steps={railSteps} context={hasRecording ? "Recording ready to review" : undefined} ariaLabel="Recording progress" />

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
        <div className="panel section-card">
          <header className="section-head">
            <h2>Recording Session</h2>
            <div className="section-chip">
              <span className="meta-quiet">
                <Icon name="monitor" /> {browserName} window
              </span>
            </div>
          </header>

          <div className="stat-row">
            <StatTile label="Duration" value={formatDuration(elapsed)} />
            <StatTile label="Captured clicks" value={liveClicks} />
          </div>

          {!recording && !building ? (
            <>
              <label className="field record-field">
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

              <label className="field record-field">
                Website address
                <div className="inline">
                  <input
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                    placeholder="https://example.com"
                    disabled={busy !== null}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void onOpen();
                    }}
                  />
                  <button
                    className={browserOpen ? "" : "primary"}
                    onClick={() => void onOpen()}
                    disabled={!url.trim() || busy !== null}
                  >
                    {busy === "open" ? "Opening…" : browserOpen ? "Go" : "Open"}
                  </button>
                </div>
                <span className="hint">
                  {browserOpen ? `Recorder window: ${status?.currentUrl}. ` : `Opens in a separate ${browserName} window. `}
                  Sign in there once; it remembers you.
                </span>
              </label>
            </>
          ) : null}

          <div className="record-actions">
            {!recording && !building ? (
              <button
                className={browserOpen && !hasRecording ? "primary" : ""}
                onClick={() => void onStart()}
                disabled={!browserOpen || busy !== null || Boolean(otherRecording)}
              >
                <Icon name="play" />
                {busy === "start" ? "Starting…" : tutorial?.recordingFile ? "Record Again" : "Start Recording"}
              </button>
            ) : null}
            {recording?.status === "recording" ? (
              <button onClick={() => void onPause()} disabled={busy !== null}>
                <Icon name="pause" />
                Pause
              </button>
            ) : null}
            {recording?.status === "paused" ? (
              <button onClick={() => void onResume()} disabled={busy !== null}>
                <Icon name="play" />
                Resume
              </button>
            ) : null}
            {recording ? (
              <button className="danger" onClick={() => void onStop()} disabled={busy !== null}>
                <Icon name="stop" />
                Stop Recording
              </button>
            ) : null}
          </div>

          {recording ? (
            <button type="button" className="linkish cancel-link" onClick={() => void onCancel()} disabled={busy !== null}>
              {busy === "cancel" ? "Cancelling…" : "Cancel Recording"}
            </button>
          ) : null}

          <p className="note small">
            {indicator === "idle"
              ? browserOpen
                ? "Ready to record."
                : "Open the website first, then start the recording."
              : "Start brings the recorder window to the front. Switch back here to pause, stop or cancel."}
          </p>
          {tutorial?.recordingFile && !recording ? (
            <p className="note small">Recording again replaces the current take and everything made from it.</p>
          ) : null}

          {clicks.length || recording ? (
            <div className="actions-list">
              <div className="actions-head">
                <h3>Captured Actions</h3>
                <span>
                  Latest {shownClicks.length} of {clicks.length}
                </span>
              </div>
              {shownClicks.length ? (
                <ul>
                  {shownClicks.map((click, index) => (
                    <li key={index}>
                      <span className="grow">Click “{click.label || "control"}”</span>
                      <span className="action-time">{formatDuration(click.t)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="note small">Clicks appear here while you record.</p>
              )}
            </div>
          ) : null}
        </div>

        <div className="panel section-card record-preview">
          <header className="section-head">
            <h2>Recording Preview</h2>
            {hasRecording ? (
              <div className="section-chip">
                <label className="toggle">
                  <input type="checkbox" checked={showCursor} onChange={(e) => setShowCursor(e.target.checked)} />
                  Smooth cursor
                </label>
              </div>
            ) : null}
          </header>

          {hasRecording && tutorial ? (
            <>
              <CursorOverlayPlayer src={recordingUrl(tutorial)} clicks={clicks} showCursor={showCursor} />
              <div className="record-preview-foot">
                <span className="meta-quiet">
                  {formatDuration(tutorial.durationMs)} recorded · {clicks.length} clicks captured
                </span>
                <div className="controls">
                  <button className="primary" onClick={() => void onSave()} disabled={busy !== null}>
                    Continue to Script
                    <Icon name="arrow-right" />
                  </button>
                </div>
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

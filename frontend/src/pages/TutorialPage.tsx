import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { DEFAULT_VOICE } from "../../../shared/pipelineTypes";
import { CursorOverlayPlayer } from "../components/CursorOverlayPlayer";
import { EditableTitle } from "../components/EditableTitle";
import { AddStepForm } from "../components/editors/AddStepForm";
import { PrivacyEditor } from "../components/editors/PrivacyEditor";
import { ScriptEditor } from "../components/editors/ScriptEditor";
import { StepsEditor } from "../components/editors/StepsEditor";
import { VoicePicker } from "../components/editors/VoicePicker";
import { JobProgress } from "../components/JobProgress";
import { Menu } from "../components/Menu";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../components/Toast";
import { useTutorial } from "../hooks/useTutorial";
import {
  createVideo,
  finalVideoUrl,
  getAnalysis,
  getClicks,
  getPrivacy,
  getScript,
  getVoices,
  getVoiceState,
  prepareScript,
  recordingUrl,
  renameTutorial,
} from "../lib/api";
import { errorMessage, formatDuration, formatRelativeDate } from "../lib/format";
import type {
  Analysis,
  ClickEvent,
  JobKind,
  PrivacyView,
  Script,
  ScriptMode,
  VoiceOption,
  VoiceState,
} from "../types";

type WorkTab = "script" | "steps" | "privacy" | "voice";
type PlayerView = "final" | "recording";

/** One tutorial: Generate Script → edit it → Create Video → download. */
export function TutorialPage() {
  const { id = "" } = useParams();
  const notify = useToast();
  const [clicks, setClicks] = useState<ClickEvent[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [script, setScript] = useState<Script | null>(null);
  const [voiceState, setVoiceState] = useState<VoiceState | null>(null);
  const [privacy, setPrivacy] = useState<PrivacyView | null>(null);
  const [privacyDirty, setPrivacyDirty] = useState(false);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [speeds, setSpeeds] = useState<number[]>([1]);
  const [voice, setVoice] = useState(DEFAULT_VOICE);
  const [speed, setSpeed] = useState(1);
  const [scriptDirty, setScriptDirty] = useState(false);
  const [stepsDirty, setStepsDirty] = useState(false);
  const [tab, setTab] = useState<WorkTab>("script");
  const [playerView, setPlayerView] = useState<PlayerView>("final");
  const [seek, setSeek] = useState<{ t: number; key: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const jobKindRef = useRef<JobKind | null>(null);

  const loadArtifacts = useCallback(async () => {
    const [analysisResult, scriptResult, voiceResult, privacyResult] = await Promise.all([
      getAnalysis(id),
      getScript(id),
      getVoiceState(id),
      getPrivacy(id),
    ]);
    setAnalysis(analysisResult);
    setScript(scriptResult);
    setVoiceState(voiceResult);
    setPrivacy(privacyResult);
    return voiceResult;
  }, [id]);

  const { tutorial, loadError, refresh, track } = useTutorial(id, (done) => {
    void loadArtifacts();
    const kind = jobKindRef.current;
    jobKindRef.current = null;
    if (done.status === "failed") {
      notify(done.error ?? "The task failed.", "error");
    } else if (kind === "script") {
      setTab("script");
      notify("Script ready. Review it, then click Create Video.");
    } else if (kind === "video") {
      setPlayerView("final");
      notify("Video ready to download.");
    }
  });
  if (tutorial?.job) jobKindRef.current = tutorial.job.kind;

  useEffect(() => {
    getClicks(id).then(setClicks).catch(() => undefined);
    getVoices()
      .then((info) => {
        setVoices(info.voices);
        setSpeeds(info.speeds);
      })
      .catch(() => undefined);
    loadArtifacts()
      .then((state) => {
        if (state.voice) {
          setVoice(state.voice);
          setSpeed(state.speed);
        }
      })
      .catch((err) => setError(errorMessage(err, "Could not load the tutorial")));
  }, [id, loadArtifacts]);

  /** What the final video will blur, drawn over the Recording preview. */
  const blurPreview = useMemo(() => {
    if (!privacy?.enabled) return [];
    const hidden = new Set(privacy.items.filter((item) => item.hidden).map((item) => item.id));
    return privacy.regions.filter((region) => hidden.has(region.itemId));
  }, [privacy]);

  const onSaved = useCallback(() => {
    void loadArtifacts();
    void refresh();
  }, [loadArtifacts, refresh]);

  const onSeek = useCallback((t: number) => {
    setPlayerView("recording");
    setSeek({ t, key: Date.now() });
  }, []);

  const playheadRef = useRef(0);
  const onTimeChange = useCallback((ms: number) => {
    playheadRef.current = ms;
  }, []);
  const playhead = useCallback(() => playheadRef.current, []);

  if (!tutorial) {
    return loadError ? (
      <div className="empty-state">
        <h2>This tutorial could not be opened</h2>
        <p>It may have been deleted, or the TutorialFlow server is not running. ({loadError})</p>
        <Link className="button" to="/tutorials">
          Back to Tutorials
        </Link>
      </div>
    ) : (
      <div aria-busy="true" aria-label="Loading tutorial">
        <div className="skeleton skeleton-line" style={{ width: 180 }} />
        <div className="skeleton" style={{ height: 34, width: "40%", margin: "0.75rem 0 1.5rem" }} />
        <div className="skeleton" style={{ height: 380 }} />
      </div>
    );
  }

  const { stage, job } = tutorial;
  const running = Boolean(job);
  const makingVideo = job?.kind === "video";
  const hasScript = stage.hasScript && Boolean(script);
  const voiceChanged = Boolean(voiceState?.voice) && (voiceState?.voice !== voice || voiceState?.speed !== speed);
  const needsUpdate = stage.hasFinal && (stage.finalOutdated || !stage.scriptApproved || voiceChanged);
  const videoBlocker = stage.scriptOutdated
    ? "The steps changed after the script was written. Rewrite the script first."
    : scriptDirty
      ? "Save your script changes first."
      : privacyDirty
        ? "Save or discard your privacy changes first."
        : null;
  const showFinal = stage.hasFinal && !running && playerView === "final";
  const addStepForm = analysis ? (
    <AddStepForm
      tutorialId={id}
      durationMs={analysis.durationMs}
      playhead={playhead}
      blocked={
        running
          ? "Wait for the current task to finish."
          : scriptDirty || stepsDirty
            ? "Save or discard your script and step changes first."
            : null
      }
      onOpen={() => setPlayerView("recording")}
      onSeek={onSeek}
      onAdded={onSaved}
    />
  ) : null;
  const voiceLabel = voices.find((option) => option.id === voice)?.label ?? voice;
  const speedLabel = speed === 1 ? "normal speed" : speed < 1 ? "slower" : "faster";

  async function onPrepareScript(mode: ScriptMode) {
    const question =
      mode === "full"
        ? "Analyse the recording again and write a new script? Your step and script edits will be replaced."
        : "Write a new script from the steps? Your script edits will be replaced.";
    if (hasScript && !window.confirm(question)) return;
    setError(null);
    try {
      track(await prepareScript(id, mode));
    } catch (err) {
      setError(errorMessage(err, "Could not generate the script"));
    }
  }

  async function onCreateVideo() {
    setError(null);
    try {
      track(await createVideo(id, voice, speed));
    } catch (err) {
      setError(errorMessage(err, "Could not create the video"));
    }
  }

  async function onRename(name: string) {
    try {
      await renameTutorial(id, name);
      await refresh();
      notify(hasScript ? "Renamed. The introduction uses the new name after Rewrite Script." : "Renamed.");
    } catch (err) {
      notify(errorMessage(err, "Could not rename the tutorial"), "error");
      throw err;
    }
  }

  function primaryAction(): ReactNode {
    if (!tutorial?.recordingFile) {
      return (
        <Link className="button primary" to={`/record/${id}`}>
          Record
        </Link>
      );
    }
    if (running) {
      return (
        <button className="primary" disabled>
          <span className="spinner" aria-hidden="true" />
          {job?.kind === "video" ? "Creating video…" : job?.kind === "script" ? "Generating script…" : "Working…"}
        </button>
      );
    }
    if (!hasScript) {
      return (
        <button className="primary" onClick={() => void onPrepareScript(stage.hasAnalysis ? "rewrite" : "full")}>
          Generate Script
        </button>
      );
    }
    if (!stage.hasFinal || needsUpdate) {
      return (
        <>
          {stage.hasFinal ? (
            <a className="button" href={finalVideoUrl(tutorial, true)}>
              Download current MP4
            </a>
          ) : null}
          <button
            className="primary"
            onClick={() => void onCreateVideo()}
            disabled={Boolean(videoBlocker)}
            title={videoBlocker ?? "Record the voice and create the MP4"}
          >
            {stage.hasFinal ? "Update Video" : "Create Video"}
          </button>
        </>
      );
    }
    return (
      <a className="button primary" href={finalVideoUrl(tutorial, true)}>
        Download MP4
      </a>
    );
  }

  function guide(): ReactNode {
    if (job) {
      return (
        <p className="banner">
          {job.kind === "video" ? "Creating the video." : "Generating the script."} Progress is shown under the video.
          Editing is paused until it finishes.
        </p>
      );
    }
    if (!tutorial?.recordingFile) {
      return <p className="banner warn">No recording yet. Click Record to capture the task first.</p>;
    }
    if (!hasScript) {
      return (
        <div className="empty-state">
          <h2>Generate the script</h2>
          <p>
            TutorialFlow finds the steps in your recording and writes the narration. Nothing is voiced or rendered yet: you
            review and edit the script first.
          </p>
          <div className="controls">
            <button className="primary" onClick={() => void onPrepareScript(stage.hasAnalysis ? "rewrite" : "full")}>
              Generate Script
            </button>
          </div>
        </div>
      );
    }
    const voiceLine = (
      <span className="muted">
        Voice: {voiceLabel}, {speedLabel} ·{" "}
        <button type="button" className="ghost small" onClick={() => setTab("voice")}>
          Change
        </button>
      </span>
    );
    if (videoBlocker) return <p className="banner warn">{videoBlocker}</p>;
    if (!stage.hasFinal) {
      return (
        <div className="banner guide">
          <div className="grow">
            <strong>Edit the script, then create the video</strong>
            Change any line and save. When it reads well, click Create Video. {voiceLine}
          </div>
        </div>
      );
    }
    if (needsUpdate) {
      return (
        <div className="banner warn guide">
          <div className="grow">
            <strong>You have changes that are not in the video yet</strong>
            Click Update Video. Only changed lines are re-recorded. {voiceLine}
          </div>
        </div>
      );
    }
    return (
      <div className="banner success guide">
        <div className="grow">
          <strong>Your video is ready</strong>
          Download it, or change the script or voice and update it. {voiceLine}
        </div>
      </div>
    );
  }

  const tabs: { id: WorkTab; label: string; count?: number | string; dirty?: boolean }[] = [
    { id: "script", label: "Script", dirty: scriptDirty },
    { id: "steps", label: "Steps", count: analysis?.steps.length, dirty: stepsDirty },
    {
      id: "privacy",
      label: "Privacy",
      count: privacy ? (privacy.enabled ? privacy.items.filter((item) => item.hidden).length : "Off") : undefined,
      dirty: privacyDirty,
    },
    { id: "voice", label: "Voice" },
  ];

  return (
    <section className="workspace">
      <header className="workspace-header">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/tutorials">Tutorials</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{tutorial.name}</span>
        </nav>
        <div className="workspace-title-row">
          <EditableTitle value={tutorial.name} onSave={onRename} />
          <StatusBadge tutorial={tutorial} />
          <div className="workspace-actions">
            <Menu label="More">
              {(close) => (
                <>
                  <Link className="button menu-item" to={`/record/${id}`}>
                    Record again
                  </Link>
                  {tutorial.recordingFile ? (
                    <a className="button menu-item" href={`${recordingUrl(tutorial)}&download=1`} onClick={close}>
                      Download original recording
                    </a>
                  ) : null}
                  {stage.hasAnalysis ? (
                    <>
                      <div className="menu-separator" />
                      <button
                        type="button"
                        className="menu-item danger-text"
                        disabled={running}
                        onClick={() => {
                          close();
                          void onPrepareScript("full");
                        }}
                      >
                        Start over (re-analyse)…
                      </button>
                    </>
                  ) : null}
                </>
              )}
            </Menu>
            {primaryAction()}
          </div>
        </div>
        <div className="workspace-meta">
          <span>
            {formatDuration(tutorial.durationMs)} · {clicks.length} clicks · {formatRelativeDate(tutorial.createdAt)}
            {tutorial.sourceUrl ? ` · ${tutorial.sourceUrl}` : ""}
          </span>
          <ol className="flow" aria-label="Progress">
            <li className="done">Record</li>
            <li className={hasScript ? "done" : "current"}>Generate Script</li>
            <li className={stage.hasFinal || makingVideo ? "done" : hasScript ? "current" : ""}>Edit Script</li>
            <li className={makingVideo || (stage.hasFinal && needsUpdate) ? "current" : stage.hasFinal ? "done" : ""}>
              Create Video
            </li>
          </ol>
        </div>
      </header>

      {tutorial.status === "failed" && tutorial.error && !running ? (
        <p className="banner error" role="alert">
          {tutorial.error} Your earlier work is kept, so you can try again.
        </p>
      ) : null}
      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="workspace-grid">
        <div className="player-column">
          {stage.hasFinal && !running ? (
            <div className="player-tabs" role="tablist" aria-label="Video">
              <button role="tab" aria-selected={playerView === "final"} onClick={() => setPlayerView("final")}>
                Final video
              </button>
              <button role="tab" aria-selected={playerView === "recording"} onClick={() => setPlayerView("recording")}>
                Recording
              </button>
            </div>
          ) : null}
          {!tutorial.recordingFile ? (
            <div className="preview placeholder">No recording yet.</div>
          ) : showFinal ? (
            <video className="final-video" src={finalVideoUrl(tutorial)} controls playsInline />
          ) : (
            <CursorOverlayPlayer
              src={recordingUrl(tutorial)}
              clicks={clicks}
              showCursor
              seek={seek}
              blur={blurPreview}
              onTimeChange={onTimeChange}
            />
          )}
          {job ? <JobProgress job={job} /> : null}
          {showFinal ? <p className="note small">The finished tutorial with voice, cursor and subtitles.</p> : null}
        </div>

        <div className="panel">
          <div style={{ marginBottom: hasScript || analysis ? "1rem" : 0 }}>{guide()}</div>

          {hasScript || analysis ? (
            <>
              <div className="tabs" role="tablist" aria-label="Edit">
                {tabs.map((item) => (
                  <button
                    key={item.id}
                    id={`tab-${item.id}`}
                    role="tab"
                    className="tab"
                    aria-selected={tab === item.id}
                    aria-controls={`panel-${item.id}`}
                    onClick={() => setTab(item.id)}
                  >
                    {item.label}
                    {item.count !== undefined ? <span className="tab-count">{item.count}</span> : null}
                    {item.dirty ? <span className="dot-unsaved" title="Unsaved changes" /> : null}
                  </button>
                ))}
              </div>

              <div id="panel-script" role="tabpanel" aria-labelledby="tab-script" hidden={tab !== "script"}>
                {script ? (
                  <ScriptEditor
                    tutorialId={id}
                    script={script}
                    outdated={stage.scriptOutdated}
                    disabled={running}
                    onSaved={onSaved}
                    onDirtyChange={setScriptDirty}
                    onSeek={onSeek}
                    footer={addStepForm}
                    actions={
                      <button
                        type="button"
                        className="ghost small"
                        onClick={() => void onPrepareScript("rewrite")}
                        disabled={running || stepsDirty}
                        title="Write new lines from the saved steps"
                      >
                        ↻ Rewrite Script
                      </button>
                    }
                  />
                ) : (
                  <p className="note">No script yet. Click Generate Script.</p>
                )}
              </div>

              <div id="panel-steps" role="tabpanel" aria-labelledby="tab-steps" hidden={tab !== "steps"}>
                {analysis ? (
                  <StepsEditor
                    tutorialId={id}
                    analysis={analysis}
                    disabled={running}
                    saveBlocked={scriptDirty ? "Save or discard your script changes first." : null}
                    onSaved={onSaved}
                    onDirtyChange={setStepsDirty}
                    onSeek={onSeek}
                    footer={addStepForm}
                  />
                ) : (
                  <p className="note">Steps appear after Generate Script.</p>
                )}
              </div>

              <div id="panel-privacy" role="tabpanel" aria-labelledby="tab-privacy" hidden={tab !== "privacy"}>
                {privacy ? (
                  <PrivacyEditor
                    tutorialId={id}
                    privacy={privacy}
                    analysed={Boolean(analysis)}
                    disabled={running}
                    saveBlocked={scriptDirty ? "Save or discard your script changes first." : null}
                    onSaved={(view) => {
                      setPrivacy(view);
                      onSaved();
                    }}
                    onDirtyChange={setPrivacyDirty}
                  />
                ) : null}
              </div>

              <div id="panel-voice" role="tabpanel" aria-labelledby="tab-voice" hidden={tab !== "voice"}>
                <VoicePicker
                  voices={voices}
                  speeds={speeds}
                  voice={voice}
                  speed={speed}
                  disabled={running}
                  onChange={(nextVoice, nextSpeed) => {
                    setVoice(nextVoice);
                    setSpeed(nextSpeed);
                  }}
                />
              </div>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

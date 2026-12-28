import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DEFAULT_VOICE } from "../../../shared/pipelineTypes";
import { CursorOverlayPlayer } from "../components/CursorOverlayPlayer";
import { ScriptEditor } from "../components/editors/ScriptEditor";
import { StepsEditor } from "../components/editors/StepsEditor";
import { VoicePicker } from "../components/editors/VoicePicker";
import { JobProgress } from "../components/JobProgress";
import { useTutorial } from "../hooks/useTutorial";
import {
  createVideo,
  finalVideoUrl,
  getAnalysis,
  getClicks,
  getScript,
  getVoices,
  getVoiceState,
  prepareScript,
  recordingUrl,
  renameTutorial,
} from "../lib/api";
import { errorMessage, formatDate, formatDuration } from "../lib/format";
import {
  STATUS_LABELS,
  type Analysis,
  type ClickEvent,
  type Script,
  type ScriptMode,
  type VoiceOption,
  type VoiceState,
} from "../types";

/** One tutorial: Generate Script → edit it → Create Video → download. */
export function TutorialPage() {
  const { id = "" } = useParams();
  const [clicks, setClicks] = useState<ClickEvent[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [script, setScript] = useState<Script | null>(null);
  const [voiceState, setVoiceState] = useState<VoiceState | null>(null);
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [speeds, setSpeeds] = useState<number[]>([1]);
  const [voice, setVoice] = useState(DEFAULT_VOICE);
  const [speed, setSpeed] = useState(1);
  const [name, setName] = useState("");
  const [scriptDirty, setScriptDirty] = useState(false);
  const [stepsDirty, setStepsDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadArtifacts = useCallback(async () => {
    const [analysisResult, scriptResult, voiceResult] = await Promise.all([
      getAnalysis(id),
      getScript(id),
      getVoiceState(id),
    ]);
    setAnalysis(analysisResult);
    setScript(scriptResult);
    setVoiceState(voiceResult);
    return voiceResult;
  }, [id]);

  const { tutorial, loadError, refresh, track } = useTutorial(id, () => void loadArtifacts());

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

  useEffect(() => {
    if (tutorial) setName(tutorial.name);
  }, [tutorial?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSaved = useCallback(() => {
    void loadArtifacts();
    void refresh();
  }, [loadArtifacts, refresh]);

  if (!tutorial) return loadError ? <p className="banner error">{loadError}</p> : <p>Loading…</p>;

  const { stage, job } = tutorial;
  const running = Boolean(job);
  const hasScript = stage.hasScript && Boolean(script);
  const voiceChanged = Boolean(voiceState?.voice) && (voiceState?.voice !== voice || voiceState?.speed !== speed);
  const needsUpdate = stage.hasFinal && (stage.finalOutdated || !stage.scriptApproved || voiceChanged);
  const videoBlocker = stage.scriptOutdated
    ? "The steps changed after the script was written. Click Rewrite Script first."
    : scriptDirty
      ? "Save your script changes first."
      : null;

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

  async function onRename() {
    try {
      await renameTutorial(id, name.trim());
      await refresh();
    } catch (err) {
      setError(errorMessage(err, "Could not rename the tutorial"));
    }
  }

  return (
    <section>
      <p className="eyebrow">
        <Link to="/">Dashboard</Link> · Tutorial
      </p>
      <div className="title-row">
        <h1>{tutorial.name}</h1>
        <span className={`status status-${tutorial.status}`}>{STATUS_LABELS[tutorial.status]}</span>
      </div>
      <p className="lede">
        {formatDuration(tutorial.durationMs)} · {formatDate(tutorial.createdAt)} · {clicks.length} clicks
        {tutorial.sourceUrl ? ` · ${tutorial.sourceUrl}` : ""}
      </p>
      {tutorial.status === "failed" && tutorial.error && !running ? (
        <p className="banner error">{tutorial.error} Your earlier work is kept — you can try again.</p>
      ) : null}
      {error ? <p className="banner error">{error}</p> : null}

      <ol className="flow">
        <li className="done">Record</li>
        <li className={hasScript ? "done" : "current"}>Generate Script</li>
        <li className={stage.hasFinal ? "done" : hasScript ? "current" : ""}>Edit Script</li>
        <li className={!stage.hasFinal ? "" : needsUpdate ? "current" : "done"}>Create Video</li>
      </ol>

      <div className="panel">
        {!tutorial.recordingFile ? (
          <p className="banner warn">
            No recording yet. <Link to={`/record/${id}`}>Record the tutorial</Link>
          </p>
        ) : stage.hasFinal && !running ? (
          <video className="final-video" src={finalVideoUrl(tutorial)} controls playsInline />
        ) : (
          <CursorOverlayPlayer className="large" src={recordingUrl(tutorial)} clicks={clicks} showCursor />
        )}

        {job ? <JobProgress job={job} /> : null}

        <div className="controls">
          {tutorial.recordingFile && !hasScript ? (
            <button
              className="primary"
              onClick={() => void onPrepareScript(stage.hasAnalysis ? "rewrite" : "full")}
              disabled={running}
            >
              {job?.kind === "script" ? "Generating…" : "Generate Script"}
            </button>
          ) : null}
          {stage.hasFinal && !running ? (
            <a className={`button ${needsUpdate ? "" : "primary"}`} href={finalVideoUrl(tutorial, true)}>
              Download MP4
            </a>
          ) : null}
          <Link className="button" to={`/record/${id}`}>
            Record Again
          </Link>
          {tutorial.recordingFile ? (
            <a className="button" href={`${recordingUrl(tutorial)}&download=1`}>
              Download Original
            </a>
          ) : null}
        </div>
        {!hasScript && tutorial.recordingFile ? (
          <p className="note small">
            Generate Script finds the steps in your recording and writes the narration. You can edit every line before
            the video is made.
          </p>
        ) : null}
        {hasScript && !stage.hasFinal && !running ? (
          <p className="note small">
            Script ready. Review and edit it below, then click <a href="#create-video">Create Video</a>.
          </p>
        ) : null}
      </div>

      {hasScript && script ? (
        <>
          <div className="panel" id="script">
            <div className="panel-head">
              <div>
                <h2>Script</h2>
              </div>
              <button onClick={() => void onPrepareScript("rewrite")} disabled={running || stepsDirty}>
                Rewrite Script
              </button>
              <button onClick={() => void onPrepareScript("full")} disabled={running}>
                Start Over
              </button>
            </div>
            <ScriptEditor
              tutorialId={id}
              script={script}
              outdated={stage.scriptOutdated}
              disabled={running}
              onSaved={onSaved}
              onDirtyChange={setScriptDirty}
            />
          </div>

          <div className="panel" id="create-video">
            <h2>{stage.hasFinal ? "Video" : "Create the video"}</h2>
            <p className="note small">
              Records the voice, adds the smooth cursor and step subtitles, and exports an MP4. Only lines you changed get
              a new voice recording.
            </p>
            <details className="edit-section nested">
              <summary>
                Voice · {voices.find((option) => option.id === voice)?.label ?? voice} · {speed}×
              </summary>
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
            </details>
            {videoBlocker && !running ? <p className="banner warn">{videoBlocker}</p> : null}
            {stage.hasFinal && !needsUpdate && !running ? (
              <p className="banner">The video is up to date. Change the script or voice to update it.</p>
            ) : (
              <div className="controls">
                <button className="primary" onClick={() => void onCreateVideo()} disabled={running || Boolean(videoBlocker)}>
                  {job?.kind === "video" ? "Creating…" : stage.hasFinal ? "Update Video" : "Create Video"}
                </button>
              </div>
            )}
          </div>
        </>
      ) : null}

      {analysis ? (
        <details className="panel edit-section">
          <summary>Steps · {analysis.steps.length}</summary>
          <StepsEditor
            tutorialId={id}
            analysis={analysis}
            disabled={running}
            onSaved={onSaved}
            onDirtyChange={setStepsDirty}
          />
        </details>
      ) : null}

      <details className="panel edit-section">
        <summary>Name</summary>
        <div className="inline">
          <input value={name} onChange={(event) => setName(event.target.value)} aria-label="Tutorial name" />
          <button onClick={() => void onRename()} disabled={!name.trim() || name.trim() === tutorial.name}>
            Rename
          </button>
        </div>
        <p className="note small">
          The introduction uses this name, e.g. "Open TalentHub Candidates". It is applied the next time the script is
          written (Rewrite Script).
        </p>
      </details>
    </section>
  );
}

import { Router } from "express";
import { randomUUID } from "node:crypto";
import { DEFAULT_VOICE, type Script, type ScriptMode, type Step } from "../../../shared/pipelineTypes.js";
import { runAnalysis } from "../services/analysis/index.js";
import {
  audioPath,
  finalVideoPath,
  readAnalysis,
  readScript,
  readVoiceTrack,
  voiceState,
  writeAnalysis,
  writeScript,
} from "../services/artifacts.js";
import { jobFor, startJob } from "../services/jobs.js";
import { renderFinalVideo } from "../services/render/finalRenderer.js";
import { createVideo, prepareScript, STAGE_COUNTS } from "../services/pipelineTasks.js";
import { privacyView, readPrivacy, redactText, savePrivacy } from "../services/privacy.js";
import { approveScript, generateScript, regenerateStepLine, syncScriptToSteps } from "../services/scriptWriter.js";
import { updateTutorial } from "../services/storage.js";
import { assertVoice, generateVoice, regenerateSegment } from "../services/voice.js";
import { checkId, handle, HttpError, sendMedia } from "./http.js";
import { requireTutorial, tutorialView } from "./tutorials.js";

/** Prepare script (analyse + write) and create video (voice + render), plus per-stage routes. Mounted under /api/tutorials. */
export const pipelineRouter = Router();
pipelineRouter.param("id", checkId);

// ---- Two buttons: Generate Script, then Create Video ----------------------

pipelineRouter.post(
  "/:id/prepare-script",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const mode: ScriptMode = req.body?.mode === "rewrite" ? "rewrite" : "full";
    const analyses = mode === "full" || !(await readAnalysis(tutorial.id));
    await startJob(
      tutorial.id,
      "script",
      analyses ? "analysing" : "processing",
      async (report) => {
        await prepareScript(tutorial.id, mode, report);
        return "script_ready";
      },
      STAGE_COUNTS.script,
    );
    res.status(202).json(await tutorialView(await requireTutorial(tutorial.id)));
  }),
);

pipelineRouter.post(
  "/:id/create-video",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const [analysis, script, track] = await Promise.all([
      readAnalysis(tutorial.id),
      readScript(tutorial.id),
      readVoiceTrack(tutorial.id),
    ]);
    if (!script) throw new HttpError(400, "Generate the script first.");
    if (script.analysisUpdatedAt !== analysis?.updatedAt) {
      throw new HttpError(400, "The steps changed after the script was written. Generate the script again first.");
    }
    if (!script.segments.some((segment) => segment.narration.trim())) throw new HttpError(400, "The script has no narration.");
    const voice = String(req.body?.voice || track?.voice || DEFAULT_VOICE);
    const speed = Number(req.body?.speed ?? track?.speed ?? 1);
    assertVoice(voice, speed);
    await startJob(
      tutorial.id,
      "video",
      "processing",
      async (report) => {
        await createVideo(tutorial.id, voice, speed, report);
        return "completed";
      },
      STAGE_COUNTS.video,
    );
    res.status(202).json(await tutorialView(await requireTutorial(tutorial.id)));
  }),
);

async function requireIdle(id: string) {
  const tutorial = await requireTutorial(id);
  if (jobFor(id)) throw new HttpError(409, "Another task is running for this tutorial. Please wait.");
  if (!tutorial.recordingFile) throw new HttpError(400, "Record the tutorial first.");
  return tutorial;
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** New step ids share the "added-" prefix: they were made in the editor, not found by analysis. */
const newStepId = () => `added-${randomUUID().slice(0, 8)}`;

/** A step ends where the next one starts (used to bound splitting and the timeline). */
function withEndTimes(steps: Step[], durationMs: number): Step[] {
  return steps.map((step, index) => ({ ...step, endT: steps[index + 1]?.t ?? durationMs }));
}

/** Keeps a step list in time order; equal times keep the order they came in. */
function sortSteps(steps: Step[]): Step[] {
  return [...steps].sort((a, b) => a.t - b.t);
}

// ---- Analysis -------------------------------------------------------------

pipelineRouter.post(
  "/:id/analyse",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    await startJob(tutorial.id, "analyse", "analysing", async (report) => {
      await runAnalysis(tutorial.id, report);
      return "analysed";
    });
    res.status(202).json(await tutorialView((await requireTutorial(tutorial.id))));
  }),
);

pipelineRouter.get(
  "/:id/analysis",
  handle(async (req, res) => {
    await requireTutorial(req.params.id);
    const analysis = await readAnalysis(req.params.id);
    if (!analysis) throw new HttpError(404, "This video has not been analysed yet.");
    res.json(analysis);
  }),
);

// ---- Privacy (hide personal details) ----------------------------------------

pipelineRouter.get(
  "/:id/privacy",
  handle(async (req, res) => {
    await requireTutorial(req.params.id);
    res.json(await privacyView(req.params.id));
  }),
);

/** Saves the hide toggle and the reviewed list; when hiding is on the script is cleaned too. */
pipelineRouter.put(
  "/:id/privacy",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    res.json(await savePrivacy(tutorial.id, req.body));
  }),
);

/** Saves reviewed steps: edited titles, resolved "uncertain" flags, removed steps. The script follows along. */
pipelineRouter.put(
  "/:id/analysis/steps",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const analysis = await readAnalysis(tutorial.id);
    if (!analysis) throw new HttpError(404, "This video has not been analysed yet.");
    const edits = Array.isArray(req.body?.steps) ? (req.body.steps as Partial<Step>[]) : null;
    if (!edits) throw new HttpError(400, "steps must be a list");

    const byId = new Map(analysis.steps.map((step) => [step.id, step]));
    const kept = analysis.steps.filter((step) => edits.some((edit) => edit.id === step.id));
    const edited = kept.map((step) => {
      const edit = edits.find((candidate) => candidate.id === step.id)!;
      const rawT = Number(edit.t);
      const t = Number.isFinite(rawT) ? Math.max(0, Math.min(analysis.durationMs, Math.round(rawT))) : step.t;
      return {
        ...byId.get(step.id)!,
        title: text(edit.title, 120) || step.title,
        uncertain: Boolean(edit.uncertain),
        t,
      };
    });
    const steps = withEndTimes(sortSteps(edited), analysis.durationMs);
    const saved = { ...analysis, steps, updatedAt: new Date().toISOString() };
    await writeAnalysis(tutorial.id, saved);
    const script = await syncScriptToSteps(tutorial.id, analysis, saved);
    await updateTutorial(tutorial.id, { status: script ? "script_ready" : "analysed", error: null });
    res.json(saved);
  }),
);

/** Adds a step at a chosen recording time, with its subtitle title and optional narration. Saved at once. */
pipelineRouter.post(
  "/:id/analysis/steps",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const analysis = await readAnalysis(tutorial.id);
    if (!analysis) throw new HttpError(404, "This video has not been analysed yet.");
    const t = Math.round(Number(req.body?.t));
    if (!Number.isFinite(t) || t < 0 || t > analysis.durationMs) throw new HttpError(400, "Pick a time within the recording.");
    const title = text(req.body?.title, 120);
    if (!title) throw new HttpError(400, "Give the step a title.");

    const earlier = analysis.steps.filter((step) => step.t <= t).at(-1);
    const added: Step = {
      id: `added-${randomUUID().slice(0, 8)}`,
      t,
      endT: t,
      kind: "custom",
      title,
      page: earlier?.page ?? "",
      fields: [],
      target: "",
      destination: "",
      activityIds: [],
      uncertain: false,
      narration: text(req.body?.narration, 1200),
    };
    const ordered = [...analysis.steps, added].sort((a, b) => a.t - b.t);
    const steps = ordered.map((step, i) => ({ ...step, endT: ordered[i + 1]?.t ?? analysis.durationMs }));
    const saved = { ...analysis, steps, updatedAt: new Date().toISOString() };
    await writeAnalysis(tutorial.id, saved);
    const script = await syncScriptToSteps(tutorial.id, analysis, saved);
    await updateTutorial(tutorial.id, { status: script ? "script_ready" : "analysed", error: null });
    res.status(201).json({ step: steps.find((step) => step.id === added.id), scriptUpdated: Boolean(script) });
  }),
);

/** Copies a step (and its script line) right after itself. Saved at once. */
pipelineRouter.post(
  "/:id/analysis/steps/:stepId/duplicate",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const analysis = await readAnalysis(tutorial.id);
    if (!analysis) throw new HttpError(404, "This video has not been analysed yet.");
    const index = analysis.steps.findIndex((step) => step.id === req.params.stepId);
    if (index === -1) throw new HttpError(404, "That step no longer exists.");
    const source = analysis.steps[index];
    const copy: Step = {
      ...source,
      id: newStepId(),
      title: `${source.title} (copy)`.slice(0, 120),
      uncertain: false,
      activityIds: [],
    };
    const raw = [...analysis.steps];
    raw.splice(index + 1, 0, copy);
    const steps = withEndTimes(raw, analysis.durationMs);
    const saved = { ...analysis, steps, updatedAt: new Date().toISOString() };
    await writeAnalysis(tutorial.id, saved);
    const script = await syncScriptToSteps(tutorial.id, analysis, saved);
    await updateTutorial(tutorial.id, { status: script ? "script_ready" : "analysed", error: null });
    res.status(201).json({ step: steps.find((step) => step.id === copy.id), scriptUpdated: Boolean(script) });
  }),
);

/** Splits a step at a time inside it: the first half keeps the step, the second half is a new step. */
pipelineRouter.post(
  "/:id/analysis/steps/:stepId/split",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const analysis = await readAnalysis(tutorial.id);
    if (!analysis) throw new HttpError(404, "This video has not been analysed yet.");
    const index = analysis.steps.findIndex((step) => step.id === req.params.stepId);
    if (index === -1) throw new HttpError(404, "That step no longer exists.");
    const source = analysis.steps[index];
    const at = Math.round(Number(req.body?.t));
    if (!Number.isFinite(at) || at <= source.t || at >= source.endT) {
      throw new HttpError(400, "Pick a time inside the step.");
    }
    const second: Step = {
      ...source,
      id: newStepId(),
      t: at,
      title: `${source.title} (2)`.slice(0, 120),
      uncertain: false,
      activityIds: [],
      narration: "",
    };
    const raw = [...analysis.steps];
    raw.splice(index + 1, 0, second);
    const steps = withEndTimes(raw, analysis.durationMs);
    const saved = { ...analysis, steps, updatedAt: new Date().toISOString() };
    await writeAnalysis(tutorial.id, saved);
    const script = await syncScriptToSteps(tutorial.id, analysis, saved);
    await updateTutorial(tutorial.id, { status: script ? "script_ready" : "analysed", error: null });
    res.status(201).json({ step: steps.find((step) => step.id === second.id), scriptUpdated: Boolean(script) });
  }),
);

/** Rewrites the script line of one step (not the whole script). */
pipelineRouter.post(
  "/:id/steps/:stepId/regenerate",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const script = await regenerateStepLine(tutorial.id, req.params.stepId);
    await updateTutorial(tutorial.id, { status: "script_ready", error: null });
    res.json(script);
  }),
);

// ---- Script ---------------------------------------------------------------

/** Adds a narration line of its own (no step) at a chosen time. Saved at once. */
pipelineRouter.post(
  "/:id/script/segments",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const [script, analysis, privacy] = await Promise.all([
      readScript(tutorial.id),
      readAnalysis(tutorial.id),
      readPrivacy(tutorial.id),
    ]);
    if (!script) throw new HttpError(404, "Generate the script first.");
    const durationMs = analysis?.durationMs ?? tutorial.durationMs;
    const t = Math.round(Number(req.body?.t));
    if (!Number.isFinite(t) || t < 0 || t > durationMs) throw new HttpError(400, "Pick a time within the recording.");
    const narration = text(req.body?.narration, 1200);
    if (!narration) throw new HttpError(400, "Write what the voice should say.");
    const clean = (value: string) => (privacy.enabled ? redactText(value, privacy.items) : value);
    const segment: Script["segments"][number] = {
      id: `note-${randomUUID().slice(0, 8)}`,
      kind: "note",
      stepId: null,
      t,
      subtitle: clean(text(req.body?.subtitle, 120)),
      narration: clean(narration),
    };
    const segments = [...script.segments];
    const before = segments.findIndex((other) => other.kind === "outro" || (other.kind !== "intro" && other.t > t));
    segments.splice(before === -1 ? segments.length : before, 0, segment);
    const saved: Script = {
      ...script,
      segments,
      approved: false,
      approvedAt: null,
      updatedAt: new Date().toISOString(),
    };
    await writeScript(tutorial.id, saved);
    await updateTutorial(tutorial.id, { status: "script_ready", error: null });
    res.status(201).json(saved);
  }),
);

pipelineRouter.post(
  "/:id/script/generate",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    try {
      const script = await generateScript(tutorial.id);
      await updateTutorial(tutorial.id, { status: "script_ready", error: null });
      res.json(script);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await updateTutorial(tutorial.id, { error: `Script generation failed: ${message}` });
      throw err;
    }
  }),
);

pipelineRouter.get(
  "/:id/script",
  handle(async (req, res) => {
    await requireTutorial(req.params.id);
    const script = await readScript(req.params.id);
    if (!script) throw new HttpError(404, "No script has been generated yet.");
    res.json(script);
  }),
);

/** Saves edited subtitles/narration. Omitted segments are removed. Editing clears approval. */
pipelineRouter.put(
  "/:id/script",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const script = await readScript(tutorial.id);
    if (!script) throw new HttpError(404, "No script has been generated yet.");
    const edits = Array.isArray(req.body?.segments) ? (req.body.segments as Partial<Script["segments"][number]>[]) : null;
    if (!edits) throw new HttpError(400, "segments must be a list");

    const segments = script.segments
      .filter((segment) => edits.some((edit) => edit.id === segment.id))
      .map((segment) => {
        const edit = edits.find((candidate) => candidate.id === segment.id)!;
        return { ...segment, subtitle: text(edit.subtitle, 120), narration: text(edit.narration, 1200) };
      });
    const saved: Script = { ...script, segments, approved: false, approvedAt: null, updatedAt: new Date().toISOString() };
    await writeScript(tutorial.id, saved);
    await updateTutorial(tutorial.id, { status: "script_ready", error: null });
    res.json(saved);
  }),
);

pipelineRouter.post(
  "/:id/script/approve",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const saved = await approveScript(tutorial.id);
    await updateTutorial(tutorial.id, { status: "script_approved", error: null });
    res.json(saved);
  }),
);

// ---- Voice ----------------------------------------------------------------

pipelineRouter.get(
  "/:id/voice",
  handle(async (req, res) => {
    await requireTutorial(req.params.id);
    const [script, track] = await Promise.all([readScript(req.params.id), readVoiceTrack(req.params.id)]);
    res.json(voiceState(script, track));
  }),
);

pipelineRouter.post(
  "/:id/voice",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const voice = String(req.body?.voice ?? "");
    const speed = Number(req.body?.speed ?? 1);
    assertVoice(voice, speed);
    const script = await readScript(tutorial.id);
    if (!script?.approved) throw new HttpError(400, "Approve the script before generating voice.");
    await startJob(tutorial.id, "voice", "processing", async (report) => {
      await generateVoice(tutorial.id, voice, speed, report);
      return "voice_generated";
    });
    res.status(202).json(await tutorialView(await requireTutorial(tutorial.id)));
  }),
);

pipelineRouter.post(
  "/:id/voice/segments/:segmentId",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    await regenerateSegment(tutorial.id, req.params.segmentId);
    const state = voiceState(await readScript(tutorial.id), await readVoiceTrack(tutorial.id));
    if (state.complete) await updateTutorial(tutorial.id, { status: "voice_generated", error: null });
    res.json(state);
  }),
);

pipelineRouter.get(
  "/:id/voice/segments/:segmentId/audio",
  handle(async (req, res) => {
    await requireTutorial(req.params.id);
    const track = await readVoiceTrack(req.params.id);
    const audio = track?.segments[req.params.segmentId];
    if (!audio) throw new HttpError(404, "No audio for this segment yet.");
    await sendMedia(req, res, audioPath(req.params.id, audio.file));
  }),
);

// ---- Final video ----------------------------------------------------------

pipelineRouter.post(
  "/:id/render",
  handle(async (req, res) => {
    const tutorial = await requireIdle(req.params.id);
    const [script, track] = await Promise.all([readScript(tutorial.id), readVoiceTrack(tutorial.id)]);
    if (!script?.approved) throw new HttpError(400, "Approve the script first.");
    if (!voiceState(script, track).complete) throw new HttpError(400, "Generate the voice for every segment first.");
    await startJob(tutorial.id, "render", "processing", async (report) => {
      await renderFinalVideo(tutorial.id, report);
      return "completed";
    });
    res.status(202).json(await tutorialView(await requireTutorial(tutorial.id)));
  }),
);

pipelineRouter.get(
  "/:id/final",
  handle(async (req, res) => {
    const tutorial = await requireTutorial(req.params.id);
    const name = `${tutorial.name.replace(/[^\w\- ]+/g, "").trim() || "tutorial"}.mp4`;
    await sendMedia(req, res, finalVideoPath(tutorial.id), req.query.download ? name : undefined);
  }),
);

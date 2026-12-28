import {
  renumberStepSubtitles,
  type Analysis,
  type Script,
  type ScriptSegment,
  type Step,
} from "../../../shared/pipelineTypes.js";
import { getScriptProvider, mockProvider, type ScriptDraft } from "./ai/index.js";
import { readAnalysis, readScript, writeScript } from "./artifacts.js";
import { readPrivacy, redactSegments, redactText } from "./privacy.js";
import { readTutorial } from "./storage.js";

const VERBS =
  /^(open|create|add|edit|update|delete|remove|apply|submit|view|find|search|approve|reject|manage|set|sign|log|change|use|request|upload|download|export|import|assign|check|navigate|go|access|book|schedule|review)\b/i;
const DEFAULT_NAME = /^Tutorial \d/;

function lowerFirst(text: string) {
  return text ? text[0].toLowerCase() + text.slice(1) : text;
}

function upperFirst(text: string) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/** "Open TalentHub Candidates (draft)" -> "open TalentHub Candidates". */
export function tutorialGoal(name: string, steps: Step[]) {
  const cleaned = name.replace(/\([^)]*\)/g, "").replace(/\s+/g, " ").trim();
  if (cleaned && !DEFAULT_NAME.test(cleaned)) {
    return VERBS.test(cleaned) ? lowerFirst(cleaned) : `work with ${cleaned}`;
  }
  const last = [...steps].reverse().find((step) => step.destination || step.target);
  const place = last?.destination || last?.target;
  return place ? `open ${place}` : "complete this task";
}

function segmentsFrom(draft: ScriptDraft, steps: Step[], title: string, durationMs: number): ScriptSegment[] {
  const narrationFor = new Map(draft.steps.map((step) => [step.id, step.narration.trim()]));
  return [
    { id: "intro", kind: "intro", stepId: null, t: 0, subtitle: title, narration: draft.intro.trim() },
    ...steps.map<ScriptSegment>((step, i) => ({
      id: step.id,
      kind: "step",
      stepId: step.id,
      t: step.t,
      subtitle: `Step ${i + 1}: ${step.title}`,
      narration: narrationFor.get(step.id) ?? "",
    })),
    { id: "outro", kind: "outro", stepId: null, t: durationMs, subtitle: "", narration: draft.outro.trim() },
  ];
}

export async function generateScript(id: string): Promise<Script> {
  const [tutorial, analysis] = await Promise.all([readTutorial(id), readAnalysis(id)]);
  if (!tutorial) throw new Error("Tutorial not found");
  if (!analysis) throw new Error("Analyse the video before generating a script.");
  if (!analysis.steps.length) throw new Error("The analysis found no steps. Add or re-record the activity first.");

  const privacy = await readPrivacy(id);
  const clean = (text: string) => (privacy.enabled ? redactText(text, privacy.items) : text);
  const steps = analysis.steps.map((step) => ({
    ...step,
    title: clean(step.title),
    page: clean(step.page),
    fields: step.fields.map(clean),
    target: clean(step.target),
    destination: clean(step.destination),
  }));
  const goal = clean(tutorialGoal(tutorial.name, steps));
  const request = {
    goal,
    steps: steps.map(({ id: stepId, kind, title, page, fields, target, destination, uncertain }) => ({
      id: stepId,
      kind,
      title,
      page,
      fields,
      target,
      destination,
      uncertain,
    })),
  };

  const provider = await getScriptProvider();
  const draft = await provider.write(request);
  // Fill gaps (e.g. a step the AI skipped) so every step has narration.
  const fallback = await mockProvider.write(request);
  const merged: ScriptDraft = {
    intro: draft.intro.trim() || fallback.intro,
    outro: draft.outro.trim() || fallback.outro,
    steps: fallback.steps.map((step) => ({
      id: step.id,
      narration:
        analysis.steps.find((candidate) => candidate.id === step.id)?.narration?.trim() ||
        draft.steps.find((candidate) => candidate.id === step.id)?.narration.trim() ||
        step.narration,
    })),
  };

  const title = DEFAULT_NAME.test(tutorial.name) ? upperFirst(goal) : clean(tutorial.name.trim());
  const now = new Date().toISOString();
  const segments = segmentsFrom(merged, steps, title, analysis.durationMs);
  const script: Script = {
    createdAt: now,
    updatedAt: now,
    provider: provider.label,
    analysisUpdatedAt: analysis.updatedAt,
    approved: false,
    approvedAt: null,
    segments: privacy.enabled ? redactSegments(segments, privacy.items) : segments,
  };
  await writeScript(id, script);
  return script;
}

/** Puts a line for each newly added step among the step lines, in time order (before the closing line). */
function insertAddedSteps(segments: ScriptSegment[], added: Step[]) {
  const result = [...segments];
  for (const step of added) {
    const segment: ScriptSegment = {
      id: step.id,
      kind: "step",
      stepId: step.id,
      t: step.t,
      subtitle: `Step 1: ${step.title}`,
      narration: step.narration?.trim() || `Next, ${lowerFirst(step.title)}.`,
    };
    const before = result.findIndex((other) => other.kind === "outro" || (other.kind === "step" && other.t > step.t));
    result.splice(before === -1 ? result.length : before, 0, segment);
  }
  return result;
}

/**
 * After the steps are saved: drops the lines of removed steps, adds lines for added steps, renumbers "Step N:"
 * subtitles and applies renamed step titles. Narration edits are kept. A script that was already out of date is left
 * for Rewrite Script.
 */
export async function syncScriptToSteps(id: string, previous: Analysis, analysis: Analysis): Promise<Script | null> {
  const script = await readScript(id);
  if (!script || script.analysisUpdatedAt !== previous.updatedAt) return null;
  const steps = new Map(analysis.steps.map((step) => [step.id, step]));
  const oldTitles = new Map(previous.steps.map((step) => [step.id, step.title]));
  const privacy = await readPrivacy(id);
  const clean = (text: string) => (privacy.enabled ? redactText(text, privacy.items) : text);

  const kept = script.segments.filter((segment) => segment.kind !== "step" || steps.has(segment.stepId ?? ""));
  const added = analysis.steps.filter((step) => !oldTitles.has(step.id));
  const segments = renumberStepSubtitles(
    insertAddedSteps(kept, added).map((segment) => {
      const step = segment.kind === "step" ? steps.get(segment.stepId ?? "") : undefined;
      const match = segment.subtitle.match(/^(Step \d+:\s*)(.*)$/);
      const oldTitle = step ? (oldTitles.get(step.id) ?? "") : "";
      if (!step || !match || (match[2] !== oldTitle && match[2] !== clean(oldTitle))) return segment;
      return { ...segment, subtitle: `${match[1]}${step.title}` };
    }),
  );

  const cleaned = privacy.enabled ? redactSegments(segments, privacy.items) : segments;
  const changed = JSON.stringify(cleaned) !== JSON.stringify(script.segments);
  const synced: Script = {
    ...script,
    segments: cleaned,
    analysisUpdatedAt: analysis.updatedAt,
    ...(changed ? { approved: false, approvedAt: null, updatedAt: new Date().toISOString() } : {}),
  };
  await writeScript(id, synced);
  return synced;
}

export async function approveScript(id: string): Promise<Script> {
  const script = await readScript(id);
  if (!script) throw new Error("No script has been generated yet.");
  if (!script.segments.some((segment) => segment.narration.trim())) throw new Error("The script has no narration.");
  const now = new Date().toISOString();
  const approved: Script = { ...script, approved: true, approvedAt: now, updatedAt: now };
  await writeScript(id, approved);
  return approved;
}

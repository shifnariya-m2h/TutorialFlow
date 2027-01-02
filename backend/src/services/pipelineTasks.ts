import type { ScriptMode } from "../../../shared/pipelineTypes.js";
import { runAnalysis } from "./analysis/index.js";
import { readAnalysis, readScript } from "./artifacts.js";
import type { ReportProgress } from "./jobs.js";
import { renderFinalVideo } from "./render/finalRenderer.js";
import { approveScript, generateScript } from "./scriptWriter.js";
import { generateVoice } from "./voice.js";

/**
 * Stage counts for the two button tasks. The UI shows one card per stage
 * (`components/JobProgress.tsx`), so these numbers must match the labels there.
 */
export const STAGE_COUNTS = { script: 2, video: 4 } as const;

/** Maps a sub-task's 0..1 progress into a slice of the whole task, tagging it with its stage. */
const part =
  (report: ReportProgress, from: number, to: number, stage?: number): ReportProgress =>
  (progress, message) =>
    report(from + (to - from) * progress, message, stage);

/** Generate Script: analyse the recording (first time or `full`), then write a script for the user to edit. */
export async function prepareScript(id: string, mode: ScriptMode, report: ReportProgress) {
  if (mode === "full" || !(await readAnalysis(id))) {
    await runAnalysis(id, part(report, 0, 0.9, 0));
  }
  report(0.92, "Writing the script…", 1);
  await generateScript(id);
  report(1, "Script ready", 1);
}

/**
 * Create Video: approve the edited script, record the voice and render the MP4.
 * Stages: 0 voice, 1 timeline and subtitles, 2 rendering, 3 finishing the file.
 * Voice clips are reused for lines whose text, voice and speed are unchanged.
 */
export async function createVideo(id: string, voice: string, speed: number, report: ReportProgress) {
  const [analysis, script] = await Promise.all([readAnalysis(id), readScript(id)]);
  if (!script) throw new Error("Generate the script first.");
  if (script.analysisUpdatedAt !== analysis?.updatedAt) {
    throw new Error("The steps changed after the script was written. Generate the script again first.");
  }
  if (!script.approved) await approveScript(id);
  await generateVoice(id, voice, speed, part(report, 0, 0.5, 0));
  await renderFinalVideo(id, (progress, message) => {
    const stage = progress < 0.06 ? 1 : progress < 0.97 ? 2 : 3;
    report(0.5 + 0.5 * progress, message, stage);
  });
  report(1, "Video ready", 3);
}

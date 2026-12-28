import type { ScriptMode } from "../../../shared/pipelineTypes.js";
import { runAnalysis } from "./analysis/index.js";
import { readAnalysis, readScript } from "./artifacts.js";
import type { ReportProgress } from "./jobs.js";
import { renderFinalVideo } from "./render/finalRenderer.js";
import { approveScript, generateScript } from "./scriptWriter.js";
import { generateVoice } from "./voice.js";

const part =
  (report: ReportProgress, from: number, to: number): ReportProgress =>
  (progress, message) =>
    report(from + (to - from) * progress, message);

/** Generate Script: analyse the recording (first time or `full`), then write a script for the user to edit. */
export async function prepareScript(id: string, mode: ScriptMode, report: ReportProgress) {
  if (mode === "full" || !(await readAnalysis(id))) {
    await runAnalysis(id, part(report, 0, 0.9));
  }
  report(0.92, "Writing the script…");
  await generateScript(id);
  report(1, "Script ready");
}

/**
 * Create Video: approve the edited script, record the voice and render the MP4.
 * Voice clips are reused for lines whose text, voice and speed are unchanged.
 */
export async function createVideo(id: string, voice: string, speed: number, report: ReportProgress) {
  const [analysis, script] = await Promise.all([readAnalysis(id), readScript(id)]);
  if (!script) throw new Error("Generate the script first.");
  if (script.analysisUpdatedAt !== analysis?.updatedAt) {
    throw new Error("The steps changed after the script was written. Generate the script again first.");
  }
  if (!script.approved) await approveScript(id);
  await generateVoice(id, voice, speed, part(report, 0, 0.5));
  await renderFinalVideo(id, part(report, 0.5, 1));
}

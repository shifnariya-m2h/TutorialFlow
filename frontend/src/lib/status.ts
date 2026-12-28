import type { Tutorial, TutorialStatus } from "../types";

export type StatusTone = "neutral" | "info" | "attention" | "success" | "danger";

const TONES: Record<TutorialStatus, StatusTone> = {
  draft: "neutral",
  recorded: "info",
  analysing: "info",
  analysed: "info",
  script_ready: "attention",
  script_approved: "info",
  voice_generated: "info",
  processing: "info",
  completed: "success",
  failed: "danger",
};

export function statusTone(status: TutorialStatus) {
  return TONES[status];
}

/** One short line telling the user what to do next with this tutorial. */
export function nextStepText(tutorial: Tutorial) {
  if (tutorial.job) return tutorial.job.message || "Working…";
  if (tutorial.status === "failed") return "Something failed. Open to retry.";
  if (!tutorial.recordingFile) return "Next: record the task";
  const { stage } = tutorial;
  if (!stage.hasScript) return "Next: generate the script";
  if (!stage.hasFinal) return "Next: edit script, create video";
  if (stage.finalOutdated || stage.scriptOutdated || !stage.scriptApproved) return "Has changes not in the video";
  return "";
}

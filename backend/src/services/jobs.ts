import type { Job, JobKind } from "../../../shared/pipelineTypes.js";
import type { TutorialStatus } from "../types.js";
import { listTutorials, updateTutorial } from "./storage.js";

const running = new Map<string, Job>();

const LABELS: Record<JobKind, string> = {
  script: "Script generation",
  video: "Video creation",
  analyse: "Video analysis",
  voice: "Voice generation",
  render: "Video processing",
};

/** `stage` is a 0-based stage index for tasks that report stages (see `stageCount` in `startJob`). */
export type ReportProgress = (progress: number, message: string, stage?: number) => void;

export function jobFor(id: string) {
  return running.get(id) ?? null;
}

export function anyJobRunning() {
  return running.size > 0;
}

/**
 * Runs a long task in the background. Progress lives in memory and is merged into
 * tutorial responses; only the final status is written to disk.
 */
export async function startJob(
  id: string,
  kind: JobKind,
  runningStatus: TutorialStatus,
  task: (report: ReportProgress) => Promise<TutorialStatus>,
  stageCount = 0,
) {
  if (running.has(id)) throw new Error("Another task is already running for this tutorial.");
  const job: Job = {
    kind,
    progress: 0,
    message: "Starting…",
    startedAt: new Date().toISOString(),
    ...(stageCount > 0 ? { stage: 0, stageCount } : {}),
  };
  running.set(id, job);
  await updateTutorial(id, { status: runningStatus, error: null });

  void (async () => {
    try {
      const finalStatus = await task((progress, message, stage) => {
        job.progress = Math.max(0, Math.min(1, progress));
        job.message = message;
        if (stage !== undefined && job.stageCount) {
          job.stage = Math.max(0, Math.min(job.stageCount - 1, stage));
        }
      });
      await updateTutorial(id, { status: finalStatus, error: null });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[job ${kind}] ${id}:`, err);
      await updateTutorial(id, { status: "failed", error: `${LABELS[kind]} failed: ${message}` });
    } finally {
      running.delete(id);
    }
  })();

  return job;
}

/** Marks tasks that were running when the server stopped as failed so they can be retried. */
export async function recoverInterruptedJobs() {
  for (const tutorial of await listTutorials()) {
    if (tutorial.status === "analysing" || tutorial.status === "processing") {
      await updateTutorial(tutorial.id, {
        status: "failed",
        error: "The previous task was interrupted when the server stopped. Please retry.",
      });
    }
  }
}

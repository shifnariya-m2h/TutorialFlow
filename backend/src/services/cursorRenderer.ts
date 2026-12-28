import path from "node:path";
import { normalizeClicks } from "../../../shared/cursorPath.js";
import { mtime } from "./artifacts.js";
import { probeVideo } from "./ffmpeg.js";
import { composeVideo } from "./render/videoComposer.js";
import { readClicks, readTutorial, recordingPath, tutorialDir } from "./storage.js";

export const CURSOR_VIDEO_FILE = "cursor.mp4";

const inFlight = new Map<string, Promise<void>>();

/** Builds `cursor.mp4` (original + burned-in synthetic cursor). The original is never modified. */
async function render(tutorialId: string) {
  const tutorial = await readTutorial(tutorialId);
  if (!tutorial?.recordingFile) throw new Error("This tutorial has no recording yet.");

  const points = normalizeClicks(await readClicks(tutorialId));
  if (!points.length) throw new Error("No clicks were captured, so there is no cursor to add.");

  const source = recordingPath(tutorialId, tutorial.recordingFile);
  const video = await probeVideo(source);
  await composeVideo({
    source,
    output: path.join(tutorialDir(tutorialId), CURSOR_VIDEO_FILE),
    workDir: path.join(tutorialDir(tutorialId), "cursor-work"),
    video,
    outputDurationMs: video.durationSec * 1000,
    cursorPoints: points,
  });
}

/** Renders the cursor video if it is missing or older than the recording or clicks. */
export async function ensureCursorVideo(tutorialId: string) {
  const tutorial = await readTutorial(tutorialId);
  if (!tutorial?.recordingFile) throw new Error("This tutorial has no recording yet.");

  const dir = tutorialDir(tutorialId);
  const outputTime = await mtime(path.join(dir, CURSOR_VIDEO_FILE));
  const inputTime = Math.max(
    await mtime(recordingPath(tutorialId, tutorial.recordingFile)),
    await mtime(path.join(dir, "clicks.json")),
  );
  if (outputTime && outputTime >= inputTime) return;

  let job = inFlight.get(tutorialId);
  if (!job) {
    job = render(tutorialId).finally(() => inFlight.delete(tutorialId));
    inFlight.set(tutorialId, job);
  }
  await job;
}

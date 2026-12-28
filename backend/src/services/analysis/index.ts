import fs from "node:fs/promises";
import path from "node:path";
import type { Analysis } from "../../../../shared/pipelineTypes.js";
import { readNavigation, writeAnalysis } from "../artifacts.js";
import { extractOcrFrame, probeVideo } from "../ffmpeg.js";
import type { ReportProgress } from "../jobs.js";
import { updateAutoItems, writeMotion, writeScreenText, type ScreenText } from "../privacy.js";
import { readClicks, readTutorial, recordingPath, tutorialDir } from "../storage.js";
import { buildAnalysis, type OcrFrame } from "./activityBuilder.js";
import { measureMotion } from "./motion.js";
import { createOcr, OCR_WORKERS } from "./ocr.js";
import { detectSceneChanges } from "./sceneDetector.js";

const MAX_OCR_FRAMES = 40;
const SETTLE_AFTER_CLICK_MS = 1200;

/** Like `Promise.all(items.map(fn))` with at most `limit` running at once; results keep input order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

/**
 * Local analysis: screen-change detection + OCR + recorded clicks/navigation.
 * Nothing leaves the machine here.
 */
export async function runAnalysis(id: string, report: ReportProgress) {
  const tutorial = await readTutorial(id);
  if (!tutorial?.recordingFile) throw new Error("This tutorial has no recording yet.");
  const source = recordingPath(id, tutorial.recordingFile);
  const [clicks, navigation, video] = await Promise.all([readClicks(id), readNavigation(id), probeVideo(source)]);
  const durationMs = Math.round(video.durationSec * 1000);
  const lastFrameMs = Math.max(0, durationMs - 200);

  report(0.05, "Detecting screen changes…");
  const { scenes, changes } = await detectSceneChanges(source);

  const wanted: { t: number; purpose: OcrFrame["purpose"] }[] = [{ t: 300, purpose: "scene" }];
  for (const t of scenes) wanted.push({ t, purpose: "scene" });
  for (const click of clicks) {
    const settled = click.t + SETTLE_AFTER_CLICK_MS;
    if (!scenes.some((t) => Math.abs(t - settled) < 600)) wanted.push({ t: settled, purpose: "scene" });
    if (!click.label) wanted.push({ t: Math.max(0, click.t - 150), purpose: "before-click" });
  }
  let selected = wanted
    .map((frame) => ({ ...frame, t: Math.min(Math.max(0, Math.round(frame.t)), lastFrameMs) }))
    .sort((a, b) => a.t - b.t);
  if (selected.length > MAX_OCR_FRAMES) {
    const step = selected.length / MAX_OCR_FRAMES;
    selected = Array.from({ length: MAX_OCR_FRAMES }, (_, i) => selected[Math.floor(i * step)]);
  }

  const workDir = path.join(tutorialDir(id), "analysis-work");
  await fs.rm(workDir, { recursive: true, force: true });
  await fs.mkdir(workDir, { recursive: true });
  report(0.15, "Loading text recognition…");
  const ocr = await createOcr();
  // Runs while the OCR workers read frames; it lets blur boxes follow text that scrolls or slides.
  const motion = measureMotion(source, { width: video.width, height: video.height, durationMs }).catch(() => null);

  let frames: OcrFrame[] = [];
  try {
    let done = 0;
    report(0.15, `Reading screen text (0 of ${selected.length})…`);
    frames = await mapLimit(selected, OCR_WORKERS, async (frame, i) => {
      const image = path.join(workDir, `frame${i}.png`);
      await extractOcrFrame(source, frame.t, image, workDir);
      const lines = await ocr.read(image);
      done += 1;
      report(0.15 + 0.8 * (done / selected.length), `Reading screen text (${done} of ${selected.length})…`);
      return { ...frame, lines };
    });
  } finally {
    await ocr.close().catch(() => undefined);
    await fs.rm(workDir, { recursive: true, force: true });
  }

  report(0.96, "Looking for personal details…");
  const round = Math.round;
  const screen: ScreenText = {
    durationMs,
    width: video.width,
    height: video.height,
    changes,
    frames: frames.map((frame) => ({
      t: frame.t,
      lines: frame.lines.map((line) =>
        line.words.map((word) => ({ text: word.text, x0: round(word.x0), y0: round(word.y0), x1: round(word.x1), y1: round(word.y1) })),
      ),
    })),
  };
  const field = await motion;
  if (field) await writeMotion(id, field);
  await writeScreenText(id, screen);
  await updateAutoItems(id, screen);

  report(0.97, "Building activity steps…");
  const built = buildAnalysis({
    clicks,
    navigation,
    frames,
    durationMs,
    video: { width: video.width, height: video.height },
  });
  const now = new Date().toISOString();
  const analysis: Analysis = { createdAt: now, updatedAt: now, durationMs, ...built };
  await writeAnalysis(id, analysis);
  return analysis;
}

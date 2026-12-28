import { streamGrayFrames } from "../ffmpeg.js";

const FPS = 5;
const WIDTH = 96;
const HEIGHT = 54;
/** Mean absolute pixel difference (0..1) that counts as "the screen changed". */
const CHANGE_THRESHOLD = 0.02;
/** Below this the screen is considered settled again. */
const STABLE_THRESHOLD = 0.004;
const STABLE_FRAMES = 2;
const MIN_GAP_MS = 800;

/** A visible screen change: when it started moving and when it settled again (recording ms). */
export interface ScreenChange {
  startMs: number;
  settledMs: number;
}

/**
 * `scenes`: times at which the screen settled after a visible change.
 * `changes`: every change with its start, so callers know when the screen was still.
 */
export async function detectSceneChanges(source: string): Promise<{ scenes: number[]; changes: ScreenChange[] }> {
  const scenes: number[] = [];
  const changes: ScreenChange[] = [];
  let previous: Buffer | null = null;
  let changing = false;
  let changeStart = 0;
  let stableCount = 0;
  let lastIndex = 0;

  await streamGrayFrames(source, { fps: FPS, width: WIDTH, height: HEIGHT }, (pixels, index) => {
    lastIndex = index;
    const frame = Buffer.from(pixels);
    if (previous) {
      let total = 0;
      for (let i = 0; i < frame.length; i++) total += Math.abs(frame[i] - previous[i]);
      const diff = total / (frame.length * 255);

      if (diff > CHANGE_THRESHOLD) {
        if (!changing) changeStart = Math.round(((index - 1) / FPS) * 1000);
        changing = true;
        stableCount = 0;
      } else if (changing && diff < STABLE_THRESHOLD) {
        stableCount += 1;
        if (stableCount >= STABLE_FRAMES) {
          const t = Math.round((index / FPS) * 1000);
          if (!scenes.length || t - scenes[scenes.length - 1] >= MIN_GAP_MS) scenes.push(t);
          changes.push({ startMs: changeStart, settledMs: t });
          changing = false;
          stableCount = 0;
        }
      }
    }
    previous = frame;
  });
  if (changing) changes.push({ startMs: changeStart, settledMs: Math.round(((lastIndex + 1) / FPS) * 1000) });

  return { scenes, changes };
}

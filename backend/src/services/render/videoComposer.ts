import fs from "node:fs/promises";
import path from "node:path";
import { CURSOR_TIMING, cursorAt, type CursorPoint } from "../../../../shared/cursorPath.js";
import { CURSOR_STYLE } from "../../../../shared/cursorShape.js";
import { rasterizeCursor } from "../cursorSprite.js";
import { runFfmpeg } from "../ffmpeg.js";
import { replaceFile } from "../files.js";
import type { BlurRegion } from "../../../../shared/pipelineTypes.js";
import type { Freeze } from "./syncPlan.js";

const FPS = 30;
const PRESS_LEVELS = 5;
const OFFSCREEN = -10000;

const FONT_CANDIDATES = ["seguisb.ttf", "segoeui.ttf", "arial.ttf"].map((name) =>
  path.join(process.env.WINDIR ?? "C:\\Windows", "Fonts", name),
);

export interface ComposeOptions {
  source: string;
  output: string;
  workDir: string;
  video: { width: number; height: number; durationSec: number };
  freezes?: Freeze[];
  tailMs?: number;
  outputDurationMs: number;
  /** Cursor click points in output time. */
  cursorPoints?: CursorPoint[];
  subtitles?: { text: string; startMs: number; endMs: number }[];
  /** Full-length narration track; when absent the source audio (if any) is kept. */
  audioPath?: string;
  /** Areas to blur (personal details), in recording pixels and recording time. */
  blur?: BlurRegion[];
  onProgress?: (fraction: number) => void;
}

const seconds = (ms: number) => (ms / 1000).toFixed(3);
const even = (n: number) => Math.max(0, Math.round(n / 2) * 2);

/**
 * Blurs personal details on the source frames (recording time), before holds and overlays, so held frames stay
 * blurred. One blurred copy of each frame is laid over the original through a mask that has a white box wherever a
 * detail is on screen (one overlay in total: an overlay per region measured about 15x slower).
 */
function blurChain(regions: BlurRegion[], video: ComposeOptions["video"]) {
  const boxes = regions
    .map((region) => {
      const x = Math.min(even(region.x), video.width - 2);
      const y = Math.min(even(region.y), video.height - 2);
      const w = Math.min(even(region.w + 1), video.width - x);
      const h = Math.min(even(region.h + 1), video.height - y);
      return `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=white:t=fill:enable='between(t,${seconds(region.startMs)},${seconds(region.endMs)})'`;
    });
  if (!boxes.length) return { filters: [], label: "0:v" };
  const radius = Math.max(6, Math.round(video.height * 0.012));
  const size = `${video.width}x${video.height}`;
  return {
    filters: [
      `[0:v]fps=${FPS},setsar=1,split=2[plain][toblur]`,
      `color=c=black:s=${size}:r=${FPS}:d=${(video.durationSec + 1).toFixed(3)},format=gray,${boxes.join(",")},` +
        `lut=c0='if(gt(val,100),255,0)'[mask]`,
      `[toblur]boxblur=luma_radius=${radius}:luma_power=2:chroma_radius=${Math.ceil(radius / 2)}:chroma_power=2[blurred]`,
      `[blurred][mask]alphamerge[masked]`,
      `[plain][masked]overlay=0:0[private]`,
    ],
    label: "private",
  };
}

/** Frame holds: `loop` filters applied latest-first so earlier frame indexes stay valid. */
function baseChain({ video, freezes = [], tailMs = 0 }: ComposeOptions) {
  const frameCount = Math.max(1, Math.floor(video.durationSec * FPS));
  const filters = [`fps=${FPS}`, "setsar=1"];
  let tail = tailMs;
  const loops: { start: number; frames: number }[] = [];
  for (const freeze of freezes) {
    const start = Math.round((freeze.atMs / 1000) * FPS);
    const frames = Math.round((freeze.durationMs / 1000) * FPS);
    if (frames <= 0) continue;
    if (start >= frameCount - 1) tail += freeze.durationMs;
    else loops.push({ start, frames });
  }
  for (const loop of loops.sort((a, b) => b.start - a.start)) {
    filters.push(`loop=loop=${loop.frames}:size=1:start=${loop.start}`);
  }
  filters.push(`setpts=N/(${FPS}*TB)`);
  if (tail > 0) filters.push(`tpad=stop_mode=clone:stop_duration=${seconds(tail)}`);
  return filters.join(",");
}

async function subtitleFilters(options: ComposeOptions) {
  const cues = options.subtitles ?? [];
  if (!cues.length) return [];
  const font = await (async () => {
    for (const candidate of FONT_CANDIDATES) {
      if (await fs.stat(candidate).then(() => true, () => false)) return candidate;
    }
    throw new Error("No subtitle font found in the Windows Fonts folder.");
  })();
  await fs.copyFile(font, path.join(options.workDir, "font.ttf"));

  const { height } = options.video;
  const fontSize = Math.max(14, Math.round(height * 0.03));
  const padding = Math.round(fontSize * 0.55);
  const margin = Math.round(height * 0.045);
  return Promise.all(
    cues.map(async (cue, i) => {
      const file = `sub${i}.txt`;
      await fs.writeFile(path.join(options.workDir, file), cue.text, "utf8");
      return (
        `drawtext=fontfile=font.ttf:textfile=${file}:expansion=none:fontsize=${fontSize}:fontcolor=white:` +
        `box=1:boxcolor=black@0.62:boxborderw=${padding}:x=(w-text_w)/2:y=h-text_h-${margin}:` +
        `enable='between(t,${seconds(cue.startMs)},${seconds(cue.endMs)})'`
      );
    }),
  );
}

async function cursorInputs(options: ComposeOptions) {
  const points = options.cursorPoints ?? [];
  if (!points.length) return null;
  const { width, height } = options.video;
  const levels = Array.from(
    { length: PRESS_LEVELS },
    (_, i) => 1 - ((1 - CURSOR_TIMING.pressScale) * i) / (PRESS_LEVELS - 1),
  );
  const sprites = levels.map((scale) => rasterizeCursor(height * CURSOR_STYLE.heightRatio, scale));
  await Promise.all(sprites.map((sprite, i) => fs.writeFile(path.join(options.workDir, `cursor${i}.png`), sprite.png)));

  // One overlay per press level; only the active one is on screen.
  const commands: string[] = [];
  const last = levels.map(() => ({ x: OFFSCREEN, y: OFFSCREEN }));
  const frameCount = Math.ceil((options.outputDurationMs / 1000) * FPS) + 1;
  for (let frame = 0; frame < frameCount; frame++) {
    const state = cursorAt(points, (frame / FPS) * 1000);
    let active = -1;
    let x = OFFSCREEN;
    let y = OFFSCREEN;
    if (state) {
      active = levels.reduce(
        (best, level, i) => (Math.abs(level - state.scale) < Math.abs(levels[best] - state.scale) ? i : best),
        0,
      );
      x = Math.round(state.x * width - sprites[active].tipX);
      y = Math.round(state.y * height - sprites[active].tipY);
    }
    const parts: string[] = [];
    levels.forEach((_, i) => {
      const nx = i === active ? x : OFFSCREEN;
      const ny = i === active ? y : OFFSCREEN;
      if (last[i].x !== nx) parts.push(`overlay@c${i} x ${nx}`);
      if (last[i].y !== ny) parts.push(`overlay@c${i} y ${ny}`);
      last[i] = { x: nx, y: ny };
    });
    if (parts.length) commands.push(`${Math.max(0, frame / FPS - 0.0005).toFixed(4)} ${parts.join(", ")};`);
  }
  await fs.writeFile(path.join(options.workDir, "cursor.cmd"), commands.join("\n"), "utf8");
  return levels.length;
}

/** Builds an MP4 from the original recording. The source file is only read. */
export async function composeVideo(options: ComposeOptions) {
  await fs.rm(options.workDir, { recursive: true, force: true });
  await fs.mkdir(options.workDir, { recursive: true });
  try {
    const subtitles = await subtitleFilters(options);
    const cursorCount = await cursorInputs(options);

    const blur = blurChain(options.blur ?? [], options.video);
    const filters = [...blur.filters, `[${blur.label}]${[baseChain(options), ...subtitles].join(",")}[base]`];
    const inputs = ["-i", options.source];
    let label = "base";
    if (cursorCount) {
      filters.push(`[base]sendcmd=f=cursor.cmd[c0]`);
      for (let i = 0; i < cursorCount; i++) {
        inputs.push("-loop", "1", "-framerate", String(FPS), "-i", `cursor${i}.png`);
        const next = i === cursorCount - 1 ? "out" : `c${i + 1}`;
        filters.push(`[c${i}][${i + 1}:v]overlay@c${i}=x=${OFFSCREEN}:y=${OFFSCREEN}:shortest=1[${next}]`);
      }
      label = "out";
    }

    const audioArgs = options.audioPath
      ? ["-map", `${cursorCount ? cursorCount + 1 : 1}:a`, "-c:a", "aac", "-b:a", "160k"]
      : ["-map", "0:a?", "-c:a", "copy"];
    if (options.audioPath) inputs.push("-i", options.audioPath);

    const tempOutput = path.join(options.workDir, "output.tmp.mp4");
    // From a file: many blur regions would exceed the Windows command-line length limit.
    await fs.writeFile(path.join(options.workDir, "graph.txt"), filters.join(";\n"), "utf8");
    await runFfmpeg(
      [
        "-y",
        ...inputs,
        "-filter_complex_script",
        "graph.txt",
        "-map",
        `[${label}]`,
        ...audioArgs,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
        "-r",
        String(FPS),
        "-t",
        seconds(options.outputDurationMs),
        "-movflags",
        "+faststart",
        tempOutput,
      ],
      options.workDir,
      (time) => options.onProgress?.(Math.min(1, (time * 1000) / options.outputDurationMs)),
    );
    await fs.rm(options.output, { force: true });
    await replaceFile(tempOutput, options.output);
  } finally {
    await fs.rm(options.workDir, { recursive: true, force: true });
  }
}

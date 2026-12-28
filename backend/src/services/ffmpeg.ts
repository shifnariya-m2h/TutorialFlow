import ffmpeg from "@ffmpeg-installer/ffmpeg";
import { spawn, type ChildProcess } from "node:child_process";

const running = new Set<ChildProcess>();

function startFfmpeg(args: string[], options: { cwd?: string }) {
  const child = spawn(ffmpeg.path, args, { ...options, windowsHide: true });
  running.add(child);
  child.on("close", () => running.delete(child));
  return child;
}

/** Ends every FFmpeg process (app shutdown). */
export function stopAllFfmpeg() {
  for (const child of running) child.kill();
}

/** Runs FFmpeg. `onTime` receives the output position (seconds) parsed from progress lines. */
export function runFfmpeg(args: string[], cwd: string, onTime?: (seconds: number) => void) {
  return new Promise<string>((resolve, reject) => {
    const child = startFfmpeg(args, { cwd });
    let stderr = "";
    child.stderr!.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      stderr = (stderr + text).slice(-8000);
      if (onTime) {
        const match = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (match) onTime(Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]));
      }
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stderr);
      else reject(new Error(`FFmpeg failed (${code}): ${stderr.trim().split("\n").slice(-3).join(" ")}`));
    });
  });
}

/** Reads video size and duration from FFmpeg's input summary (no ffprobe is bundled). */
export async function probeVideo(filePath: string) {
  const output = await new Promise<string>((resolve, reject) => {
    const child = startFfmpeg(["-hide_banner", "-i", filePath], {});
    let stderr = "";
    child.stderr!.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    child.on("error", reject);
    child.on("close", () => resolve(stderr));
  });

  const size = output.match(/Video:.*?(\d{2,5})x(\d{2,5})/);
  const duration = output.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!size || !duration) throw new Error("Could not read the recording's video details.");

  return {
    width: Number(size[1]),
    height: Number(size[2]),
    durationSec: Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]),
  };
}

/** Streams decoded grayscale frames of a fixed small size. */
export function streamGrayFrames(
  filePath: string,
  options: { fps: number; width: number; height: number },
  onFrame: (pixels: Buffer, index: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const frameBytes = options.width * options.height;
    const child = startFfmpeg(
      [
        "-hide_banner",
        "-i",
        filePath,
        "-vf",
        `fps=${options.fps},scale=${options.width}:${options.height},format=gray`,
        "-f",
        "rawvideo",
        "-pix_fmt",
        "gray",
        "-",
      ],
      {},
    );
    let pending = Buffer.alloc(0);
    let index = 0;
    child.stdout!.on("data", (chunk: Buffer) => {
      pending = Buffer.concat([pending, chunk]);
      while (pending.length >= frameBytes) {
        onFrame(pending.subarray(0, frameBytes), index++);
        pending = pending.subarray(frameBytes);
      }
    });
    child.stderr!.resume();
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg failed (${code}) while reading frames.`))));
  });
}

/** Saves one frame as a 2× upscaled grayscale PNG (better OCR accuracy). */
export function extractOcrFrame(source: string, tMs: number, outputPath: string, cwd: string) {
  return runFfmpeg(
    [
      "-y",
      "-ss",
      (tMs / 1000).toFixed(3),
      "-i",
      source,
      "-frames:v",
      "1",
      "-vf",
      "scale=iw*2:ih*2:flags=lanczos,format=gray",
      outputPath,
    ],
    cwd,
  );
}

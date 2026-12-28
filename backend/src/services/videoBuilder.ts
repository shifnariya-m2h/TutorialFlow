import fs from "node:fs/promises";
import path from "node:path";
import { runFfmpeg } from "./ffmpeg.js";
import { replaceFile } from "./files.js";

export interface FrameEntry {
  file: string;
  t: number;
}

/** Reads width/height from a JPEG SOF marker. */
export function jpegSize(buffer: Buffer): { width: number; height: number } | null {
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) return null;
    const marker = buffer[offset + 1];
    const length = buffer.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

/**
 * Builds a constant-30fps MP4 from screencast frames. Each frame is shown until the next
 * frame's timestamp; the last frame is held until `endMs`.
 */
export async function buildVideoFromFrames(options: {
  framesDir: string;
  frames: FrameEntry[];
  endMs: number;
  size: { width: number; height: number };
  outputPath: string;
}) {
  const { framesDir, endMs, outputPath } = options;
  const frames = options.frames.filter((frame, index, all) => all[index + 1]?.t !== frame.t);
  if (!frames.length) throw new Error("No video frames were captured.");

  const width = options.size.width - (options.size.width % 2);
  const height = options.size.height - (options.size.height % 2);
  const lines = ["ffconcat version 1.0"];

  frames.forEach((frame, index) => {
    const start = index === 0 ? 0 : frame.t;
    const next = frames[index + 1]?.t ?? Math.max(endMs, frame.t + 100);
    lines.push(`file '${frame.file}'`, `duration ${Math.max(0.001, (next - start) / 1000).toFixed(3)}`);
  });
  lines.push(`file '${frames[frames.length - 1].file}'`);

  const listPath = path.join(framesDir, "frames.ffconcat");
  await fs.writeFile(listPath, lines.join("\n"), "utf8");

  const tempOutput = `${outputPath}.tmp.mp4`;
  await runFfmpeg(
    [
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      "frames.ffconcat",
      "-vf",
      `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:white,setsar=1,fps=30,format=yuv420p`,
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "20",
      "-movflags",
      "+faststart",
      tempOutput,
    ],
    framesDir,
  );
  await replaceFile(tempOutput, outputPath);
}

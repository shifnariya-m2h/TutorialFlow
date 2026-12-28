import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createScheduler, createWorker } from "tesseract.js";
import { config } from "../../config.js";

export interface OcrBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWord extends OcrBox {
  text: string;
}

export interface OcrLine extends OcrBox {
  text: string;
  confidence: number;
  words: OcrWord[];
}

/** OCR frames are upscaled 2×; boxes are returned in original video pixels. */
const UPSCALE = 2;

/** Each Tesseract worker is single-threaded, so a few run side by side (more than 6 measured no faster). */
export const OCR_WORKERS = Math.max(1, Math.min(6, Math.floor(os.cpus().length / 2)));

export async function createOcr(workers = OCR_WORKERS) {
  const scheduler = createScheduler();
  const cachePath = path.join(config.modelsDir, "tesseract");
  // Tesseract only caches the language file when the folder exists; otherwise it downloads it on every run.
  await fs.mkdir(cachePath, { recursive: true });
  const created = await Promise.allSettled(Array.from({ length: workers }, () => createWorker("eng", 1, { cachePath })));
  for (const result of created) if (result.status === "fulfilled") scheduler.addWorker(result.value);
  const failed = created.find((result) => result.status === "rejected");
  if (failed) {
    await scheduler.terminate().catch(() => undefined);
    throw failed.reason;
  }

  return {
    async read(imagePath: string): Promise<OcrLine[]> {
      const { data } = await scheduler.addJob("recognize", imagePath, {}, { text: true, blocks: true });
      return (data.blocks ?? [])
        .flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
        .map((line) => ({
          text: line.text.replace(/\s+/g, " ").trim(),
          confidence: line.confidence,
          x0: line.bbox.x0 / UPSCALE,
          y0: line.bbox.y0 / UPSCALE,
          x1: line.bbox.x1 / UPSCALE,
          y1: line.bbox.y1 / UPSCALE,
          words: line.words
            .map((word) => ({
              text: word.text.trim(),
              x0: word.bbox.x0 / UPSCALE,
              y0: word.bbox.y0 / UPSCALE,
              x1: word.bbox.x1 / UPSCALE,
              y1: word.bbox.y1 / UPSCALE,
            }))
            .filter((word) => word.text),
        }))
        .filter((line) => line.text);
    },
    close: () => scheduler.terminate(),
  };
}

/** Trims OCR noise such as stray symbols and single letters at either end. */
export function cleanOcrText(text: string) {
  return text
    .replace(/[^\p{L}\p{N}&'’()\-/ .,:]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:[^\p{L}\p{N}]+|\p{L}\s)+/u, "")
    .replace(/(?:[^\p{L}\p{N})]+|\s\p{L})+$/u, "")
    .trim();
}

export function isReadable(text: string) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return text.length >= 3 && letters >= 3 && letters / text.length >= 0.6;
}

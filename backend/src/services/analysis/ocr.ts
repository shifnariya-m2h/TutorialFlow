import path from "node:path";
import { createWorker, type Worker } from "tesseract.js";
import { config } from "../../config.js";

export interface OcrLine {
  text: string;
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** OCR frames are upscaled 2×; boxes are returned in original video pixels. */
const UPSCALE = 2;

export async function createOcr() {
  const worker: Worker = await createWorker("eng", 1, {
    cachePath: path.join(config.dataDir, "models", "tesseract"),
  });

  return {
    async read(imagePath: string): Promise<OcrLine[]> {
      const { data } = await worker.recognize(imagePath, {}, { text: true, blocks: true });
      return (data.blocks ?? [])
        .flatMap((block) => block.paragraphs.flatMap((paragraph) => paragraph.lines))
        .map((line) => ({
          text: line.text.replace(/\s+/g, " ").trim(),
          confidence: line.confidence,
          x0: line.bbox.x0 / UPSCALE,
          y0: line.bbox.y0 / UPSCALE,
          x1: line.bbox.x1 / UPSCALE,
          y1: line.bbox.y1 / UPSCALE,
        }))
        .filter((line) => line.text);
    },
    close: () => worker.terminate(),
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

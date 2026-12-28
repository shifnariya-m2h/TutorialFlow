// Verifies tesseract.js OCR runs in Node. Usage: node scripts/check-ocr.mjs <image.png>
import path from "node:path";
import { createWorker } from "tesseract.js";

const image = process.argv[2];
const started = Date.now();
const worker = await createWorker("eng", 1, { cachePath: path.resolve("data/models/tesseract") });
console.log(`worker ready in ${Date.now() - started} ms`);

const t = Date.now();
const { data } = await worker.recognize(image, {}, { text: true, blocks: true });
console.log(`recognised in ${Date.now() - t} ms`);
const lines = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines));
for (const line of lines.slice(0, 25)) {
  const h = line.bbox.y1 - line.bbox.y0;
  console.log(`${line.confidence.toFixed(0).padStart(3)} h=${String(h).padStart(3)} y=${line.bbox.y0} x=${line.bbox.x0} | ${line.text.trim()}`);
}
await worker.terminate();

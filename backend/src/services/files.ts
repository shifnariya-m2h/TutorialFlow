import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const LOCKED = new Set(["EPERM", "EACCES", "EBUSY"]);

/**
 * Moves `from` over `to`. On Windows the target can be briefly locked (antivirus,
 * search indexer, a reader), which makes rename fail with EPERM, so retry for a moment.
 */
export async function replaceFile(from: string, to: string) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await fs.rename(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code ?? "";
      if (!LOCKED.has(code) || attempt >= 20) throw err;
      await new Promise((resolve) => setTimeout(resolve, 50 + attempt * 50));
    }
  }
}

/** Writes JSON to a temp file first so readers never see a half-written file. */
export async function writeJsonFile(filePath: string, value: unknown) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(temp, JSON.stringify(value, null, 2), "utf8");
  await replaceFile(temp, filePath);
}

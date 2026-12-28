import fs from "node:fs/promises";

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

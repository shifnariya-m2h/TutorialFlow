import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { writeJsonFile } from "./files.js";

/** Electron utility process channel to the desktop shell (absent in web dev mode). */
const parentPort = (process as NodeJS.Process & { parentPort?: { postMessage(message: unknown): void } }).parentPort;

/** Web dev mode only. The desktop app keeps the key encrypted with Windows DPAPI (Electron `safeStorage`). */
const secretsFile = path.join(config.dataDir, "secrets.json");

let savedKey = "";

export async function loadGeminiKey() {
  if (config.desktop) {
    savedKey = process.env.TUTORIALFLOW_GEMINI_KEY?.trim() ?? "";
    delete process.env.TUTORIALFLOW_GEMINI_KEY;
    return;
  }
  try {
    const raw = JSON.parse(await fs.readFile(secretsFile, "utf8")) as { geminiApiKey?: unknown };
    savedKey = typeof raw.geminiApiKey === "string" ? raw.geminiApiKey.trim() : "";
  } catch {
    savedKey = "";
  }
}

/** Saved key first; in web dev mode `GEMINI_API_KEY` from `backend/.env` is the fallback. */
export function geminiApiKey() {
  return savedKey || config.geminiApiKey;
}

export async function saveGeminiKey(key: string) {
  savedKey = key.trim();
  if (config.desktop) {
    if (!parentPort) throw new Error("The desktop app is not connected; the key was not saved.");
    parentPort.postMessage({ type: "save-gemini-key", key: savedKey });
  } else if (savedKey) {
    await writeJsonFile(secretsFile, { geminiApiKey: savedKey });
  } else {
    await fs.rm(secretsFile, { force: true });
  }
}

import fs from "node:fs/promises";
import { config } from "../config.js";
import type { Settings } from "../types.js";
import { writeJsonFile } from "./files.js";

const defaults: Settings = { lastUrl: config.defaultSiteUrl, geminiModel: config.geminiModel };

export async function readSettings(): Promise<Settings> {
  try {
    const raw = await fs.readFile(config.settingsFile, "utf8");
    return { ...defaults, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return { ...defaults };
  }
}

export async function updateSettings(patch: Partial<Settings>) {
  const next = { ...(await readSettings()), ...patch };
  await writeJsonFile(config.settingsFile, next);
  return next;
}

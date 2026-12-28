import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import type { ClickEvent, TutorialRecord } from "../types.js";
import { writeJsonFile } from "./files.js";

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

export function tutorialDir(id: string) {
  return path.join(config.tutorialsDir, id);
}

function metaPath(id: string) {
  return path.join(tutorialDir(id), "tutorial.json");
}

export async function initStorage() {
  await ensureDir(config.tutorialsDir);
}

export async function listTutorials(): Promise<TutorialRecord[]> {
  await ensureDir(config.tutorialsDir);
  const entries = await fs.readdir(config.tutorialsDir, { withFileTypes: true });
  const tutorials = await Promise.all(
    entries.filter((entry) => entry.isDirectory()).map((entry) => readTutorial(entry.name)),
  );
  return tutorials
    .filter((tutorial): tutorial is TutorialRecord => tutorial !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function readTutorial(id: string): Promise<TutorialRecord | null> {
  try {
    const raw = await fs.readFile(metaPath(id), "utf8");
    const parsed = JSON.parse(raw) as TutorialRecord;
    return { ...parsed, sourceUrl: parsed.sourceUrl ?? null };
  } catch {
    return null;
  }
}

export async function writeTutorial(tutorial: TutorialRecord) {
  await writeJsonFile(metaPath(tutorial.id), tutorial);
}

const updates = new Map<string, Promise<unknown>>();

/** Runs read-modify-write updates for one tutorial one at a time, so concurrent patches are not lost. */
function serialised<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const run = (updates.get(id) ?? Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => undefined);
  updates.set(id, tail);
  void tail.then(() => {
    if (updates.get(id) === tail) updates.delete(id);
  });
  return run;
}

export async function createTutorial(name?: string): Promise<TutorialRecord> {
  const now = new Date().toISOString();
  const tutorial: TutorialRecord = {
    id: crypto.randomUUID(),
    name: name?.trim() || `Tutorial ${new Date().toLocaleString()}`,
    createdAt: now,
    updatedAt: now,
    status: "draft",
    sourceUrl: null,
    durationMs: 0,
    recordingFile: null,
    clickCount: 0,
    error: null,
  };
  await writeTutorial(tutorial);
  return tutorial;
}

export async function updateTutorial(
  id: string,
  patch: Partial<TutorialRecord>,
): Promise<TutorialRecord | null> {
  return serialised(id, async () => {
    const current = await readTutorial(id);
    if (!current) return null;
    const next: TutorialRecord = {
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString(),
    };
    await writeTutorial(next);
    return next;
  });
}

export async function deleteTutorial(id: string) {
  await fs.rm(tutorialDir(id), { recursive: true, force: true });
}

export function recordingPath(id: string, filename = "original.webm") {
  return path.join(tutorialDir(id), filename);
}

export async function writeClicks(id: string, clicks: ClickEvent[]) {
  await writeJsonFile(path.join(tutorialDir(id), "clicks.json"), clicks);
}

export async function readClicks(id: string): Promise<ClickEvent[]> {
  try {
    const raw = await fs.readFile(path.join(tutorialDir(id), "clicks.json"), "utf8");
    return JSON.parse(raw) as ClickEvent[];
  } catch {
    return [];
  }
}


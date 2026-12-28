import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Analysis, Script, Stage, VoiceState } from "../../../shared/pipelineTypes.js";
import type { NavigationEvent } from "../types.js";
import { replaceFile } from "./files.js";
import { readTutorial, tutorialDir } from "./storage.js";

export interface VoiceTrack {
  voice: string;
  speed: number;
  updatedAt: string;
  segments: Record<string, { file: string; durationMs: number; hash: string }>;
}

export const FINAL_VIDEO_FILE = "final.mp4";

const file = (id: string, name: string) => path.join(tutorialDir(id), name);

async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

async function writeJson(filePath: string, value: unknown) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(temp, JSON.stringify(value, null, 2), "utf8");
  await replaceFile(temp, filePath);
}

export async function mtime(filePath: string) {
  try {
    return (await fs.stat(filePath)).mtimeMs;
  } catch {
    return 0;
  }
}

export const readAnalysis = (id: string) => readJson<Analysis>(file(id, "analysis.json"));
export const writeAnalysis = (id: string, value: Analysis) => writeJson(file(id, "analysis.json"), value);
export const readScript = (id: string) => readJson<Script>(file(id, "script.json"));
export const writeScript = (id: string, value: Script) => writeJson(file(id, "script.json"), value);
export const readVoiceTrack = (id: string) => readJson<VoiceTrack>(file(id, "voice.json"));
export const writeVoiceTrack = (id: string, value: VoiceTrack) => writeJson(file(id, "voice.json"), value);
export const readNavigation = async (id: string) =>
  (await readJson<NavigationEvent[]>(file(id, "navigation.json"))) ?? [];
export const writeNavigation = (id: string, value: NavigationEvent[]) => writeJson(file(id, "navigation.json"), value);

export const audioDir = (id: string) => file(id, "audio");
export const audioPath = (id: string, name: string) => path.join(audioDir(id), name);
export const finalVideoPath = (id: string) => file(id, FINAL_VIDEO_FILE);

export function narrationHash(voice: string, speed: number, text: string) {
  return crypto.createHash("sha1").update(`${voice}|${speed}|${text.trim()}`).digest("hex");
}

/** Removes everything derived from a recording. Called when a new recording replaces it. */
export async function clearDerived(id: string) {
  const names = ["analysis.json", "script.json", "voice.json", "audio", FINAL_VIDEO_FILE, "cursor.mp4"];
  await Promise.all(names.map((name) => fs.rm(file(id, name), { recursive: true, force: true })));
}

export function voiceState(script: Script | null, track: VoiceTrack | null): VoiceState {
  const segments = (script?.segments ?? [])
    .filter((segment) => segment.narration.trim())
    .map((segment) => {
      const audio = track?.segments[segment.id];
      const fresh = Boolean(audio && track && audio.hash === narrationHash(track.voice, track.speed, segment.narration));
      return { id: segment.id, hasAudio: Boolean(audio), stale: Boolean(audio) && !fresh, durationMs: audio?.durationMs ?? 0 };
    });
  return {
    voice: track?.voice ?? null,
    speed: track?.speed ?? 1,
    segments,
    complete: segments.length > 0 && segments.every((segment) => segment.hasAudio && !segment.stale),
  };
}

export async function describeStage(id: string): Promise<Stage> {
  const [tutorial, analysis, script, track] = await Promise.all([
    readTutorial(id),
    readAnalysis(id),
    readScript(id),
    readVoiceTrack(id),
  ]);
  const voice = voiceState(script, track);
  const finalTime = await mtime(finalVideoPath(id));
  const inputsTime = Math.max(await mtime(file(id, "script.json")), await mtime(file(id, "voice.json")));
  return {
    hasRecording: Boolean(tutorial?.recordingFile),
    hasAnalysis: Boolean(analysis),
    hasScript: Boolean(script),
    scriptApproved: Boolean(script?.approved),
    scriptOutdated: Boolean(script && analysis && script.analysisUpdatedAt !== analysis.updatedAt),
    voiceComplete: voice.complete,
    hasFinal: finalTime > 0,
    finalOutdated: finalTime > 0 && finalTime < inputsTime,
  };
}

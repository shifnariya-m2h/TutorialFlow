import fs from "node:fs/promises";
import path from "node:path";
import { VOICES } from "../../../shared/pipelineTypes.js";
import { config } from "../config.js";
import {
  audioDir,
  audioPath,
  narrationHash,
  readScript,
  readVoiceTrack,
  writeVoiceTrack,
  type VoiceTrack,
} from "./artifacts.js";
import type { ReportProgress } from "./jobs.js";
import { encodeWav, loadVoiceModel, synthesize } from "./tts.js";

const PREVIEW_TEXT = "Hi! I'll be your guide.";

export function assertVoice(voice: string, speed: number) {
  if (!VOICES.some((option) => option.id === voice)) throw new Error("Unknown voice.");
  if (!(speed >= 0.7 && speed <= 1.3)) throw new Error("Speed must be between 0.7 and 1.3.");
}

async function approvedScript(id: string) {
  const script = await readScript(id);
  if (!script) throw new Error("Generate and approve a script first.");
  if (!script.approved) throw new Error("Approve the script before generating voice.");
  return script;
}

async function synthesizeSegment(id: string, track: VoiceTrack, segmentId: string, narration: string) {
  const hash = narrationHash(track.voice, track.speed, narration);
  const audio = await synthesize(narration, track.voice, track.speed);
  const file = `${segmentId}-${hash.slice(0, 10)}.wav`;
  await fs.mkdir(audioDir(id), { recursive: true });
  await fs.writeFile(audioPath(id, file), encodeWav(audio.samples, audio.sampleRate));
  track.segments[segmentId] = {
    file,
    hash,
    durationMs: Math.round((audio.samples.length / audio.sampleRate) * 1000),
  };
  track.updatedAt = new Date().toISOString();
  await writeVoiceTrack(id, track);
}

async function removeUnusedAudio(id: string, track: VoiceTrack) {
  const used = new Set(Object.values(track.segments).map((segment) => segment.file));
  const files = await fs.readdir(audioDir(id)).catch(() => [] as string[]);
  await Promise.all(files.filter((file) => !used.has(file)).map((file) => fs.rm(audioPath(id, file), { force: true })));
}

/** Generates missing or outdated narration. Up-to-date segments are kept as they are. */
export async function generateVoice(id: string, voice: string, speed: number, report: ReportProgress) {
  assertVoice(voice, speed);
  const script = await approvedScript(id);
  const existing = await readVoiceTrack(id);
  const track: VoiceTrack =
    existing && existing.voice === voice && existing.speed === speed
      ? existing
      : { voice, speed, updatedAt: new Date().toISOString(), segments: {} };
  const segments = script.segments.filter((segment) => segment.narration.trim());
  const scriptIds = new Set(segments.map((segment) => segment.id));
  for (const segmentId of Object.keys(track.segments)) if (!scriptIds.has(segmentId)) delete track.segments[segmentId];
  await writeVoiceTrack(id, track);

  report(0.02, "Loading the voice model…");
  await loadVoiceModel((fraction) =>
    report(0.02, `Downloading the voice model (first time only)… ${Math.round(fraction * 100)}%`),
  );
  for (const [i, segment] of segments.entries()) {
    const current = track.segments[segment.id];
    if (current?.hash === narrationHash(voice, speed, segment.narration)) {
      const exists = await fs.stat(audioPath(id, current.file)).then(() => true, () => false);
      if (exists) continue;
    }
    report(0.05 + 0.93 * (i / segments.length), `Generating narration ${i + 1} of ${segments.length}…`);
    await synthesizeSegment(id, track, segment.id, segment.narration);
  }
  await removeUnusedAudio(id, track);
}

export async function regenerateSegment(id: string, segmentId: string) {
  const script = await approvedScript(id);
  const track = await readVoiceTrack(id);
  if (!track) throw new Error("Generate the voice first.");
  const segment = script.segments.find((candidate) => candidate.id === segmentId);
  if (!segment?.narration.trim()) throw new Error("That script segment has no narration.");
  await synthesizeSegment(id, track, segment.id, segment.narration);
  await removeUnusedAudio(id, track);
}

/** Short sample per voice, generated once and cached. */
export async function voicePreviewPath(voice: string) {
  assertVoice(voice, 1);
  const file = path.join(config.dataDir, "voice-previews", `${voice}-${narrationHash(voice, 1, PREVIEW_TEXT).slice(0, 8)}.wav`);
  try {
    await fs.access(file);
  } catch {
    const audio = await synthesize(PREVIEW_TEXT, voice, 1);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, encodeWav(audio.samples, audio.sampleRate));
  }
  return file;
}

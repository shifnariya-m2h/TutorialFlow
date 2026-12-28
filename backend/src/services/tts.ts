import { env } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import fs from "node:fs/promises";
import path from "node:path";
import type { VoiceModelState } from "../../../shared/pipelineTypes.js";
import { config } from "../config.js";

const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
/** The fp32 weights (about 330 MB) are the last and largest file of the first-use download. */
const MODEL_FILE = path.join(config.modelsDir, ...MODEL_ID.split("/"), "onnx", "model.onnx");
const SENTENCE_GAP_MS = 180;
const MAX_CHUNK_CHARS = 350;
/** The loaded model holds about 1 GB; free it when no voice work has happened for this long. */
const UNLOAD_AFTER_MS = 5 * 60 * 1000;

let model: Promise<KokoroTTS> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
let unloadTimer: NodeJS.Timeout | null = null;

function scheduleUnload() {
  if (unloadTimer) clearTimeout(unloadTimer);
  unloadTimer = setTimeout(() => {
    unloadTimer = null;
    const loaded = model;
    if (pending > 0 || !loaded) return;
    model = null;
    void loaded.then((tts) => tts.model.dispose()).catch(() => undefined);
  }, UNLOAD_AFTER_MS);
  unloadTimer.unref();
}

/** 0–1 while the model is being downloaded, otherwise null. */
let downloadProgress: number | null = null;
let loadError: string | null = null;
const downloadListeners = new Set<(fraction: number) => void>();

const modelDownloaded = () => fs.stat(MODEL_FILE).then((stat) => stat.size > 0, () => false);

async function fetchModel() {
  env.cacheDir = config.modelsDir;
  const downloading = !(await modelDownloaded());
  const files = new Map<string, { loaded: number; total: number }>();
  if (downloading) downloadProgress = 0;
  loadError = null;
  try {
    // fp32 is about 3x faster than q8 on CPU (onnxruntime has no fast int8 path for this model).
    return await KokoroTTS.from_pretrained(MODEL_ID, {
      dtype: "fp32",
      device: "cpu",
      progress_callback: (info) => {
        if (!downloading || info.status !== "progress") return;
        files.set(info.file, { loaded: info.loaded, total: info.total });
        let loaded = 0;
        let total = 0;
        for (const file of files.values()) {
          loaded += file.loaded;
          total += file.total;
        }
        downloadProgress = total ? loaded / total : 0;
        for (const listener of downloadListeners) listener(downloadProgress);
      },
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "";
    loadError = downloading
      ? `Could not download the voice model. Check your internet connection and try again. ${reason}`.trim()
      : `Could not load the voice model. ${reason}`.trim();
    throw new Error(loadError);
  } finally {
    downloadProgress = null;
  }
}

function loadModel() {
  if (!model) {
    model = fetchModel().catch((err: unknown) => {
      model = null;
      throw err;
    });
  }
  return model;
}

/** Downloads the model on first use (reporting progress) and loads it. Safe to call while a load is running. */
export async function loadVoiceModel(onDownload?: (fraction: number) => void) {
  if (onDownload) downloadListeners.add(onDownload);
  pending += 1;
  try {
    await loadModel();
  } finally {
    if (onDownload) downloadListeners.delete(onDownload);
    pending -= 1;
    scheduleUnload();
  }
}

/** Frees the model and removes its files (about 330 MB). It is downloaded again the next time a voice is needed. */
export async function deleteVoiceModel() {
  if (downloadProgress !== null || pending > 0) throw new Error("The voice model is in use. Try again when it has finished.");
  const loaded = model;
  model = null;
  if (unloadTimer) clearTimeout(unloadTimer);
  unloadTimer = null;
  await loaded?.then((tts) => tts.model.dispose()).catch(() => undefined);
  await fs.rm(path.join(config.modelsDir, ...MODEL_ID.split("/")), { recursive: true, force: true });
  loadError = null;
}

export async function voiceModelState(): Promise<VoiceModelState> {
  if (downloadProgress !== null) return { status: "downloading", progress: downloadProgress, error: null };
  if (await modelDownloaded()) return { status: "ready", progress: 1, error: null };
  return { status: loadError ? "error" : "missing", progress: 0, error: loadError };
}

function splitSentences(text: string) {
  const sentences = text.replace(/\s+/g, " ").trim().match(/[^.!?]+[.!?]*\s*/g) ?? [];
  const chunks: string[] = [];
  for (const sentence of sentences.map((s) => s.trim()).filter(Boolean)) {
    const last = chunks[chunks.length - 1];
    if (last && last.length + sentence.length < MAX_CHUNK_CHARS / 2) chunks[chunks.length - 1] = `${last} ${sentence}`;
    else chunks.push(sentence);
  }
  return chunks;
}

export interface SpeechAudio {
  samples: Float32Array;
  sampleRate: number;
}

/**
 * Generates speech for one narration segment. Calls are serialised: one generation already runs on every
 * CPU core, and running several side by side (same model or separate processes) measured slower.
 */
export function synthesize(text: string, voice: string, speed: number): Promise<SpeechAudio> {
  const run = async () => {
    const tts = await loadModel();
    const parts: Float32Array[] = [];
    let sampleRate = 24000;
    for (const chunk of splitSentences(text)) {
      const audio = await tts.generate(chunk, { voice: voice as never, speed });
      sampleRate = audio.sampling_rate;
      parts.push(audio.audio);
    }
    const gap = Math.round((SENTENCE_GAP_MS / 1000) * sampleRate);
    const total = parts.reduce((sum, part) => sum + part.length, 0) + gap * Math.max(0, parts.length - 1);
    const samples = new Float32Array(total);
    let offset = 0;
    parts.forEach((part, i) => {
      samples.set(part, offset);
      offset += part.length + (i < parts.length - 1 ? gap : 0);
    });
    return { samples, sampleRate };
  };
  pending += 1;
  const result = queue.then(run, run).finally(() => {
    pending -= 1;
    scheduleUnload();
  });
  queue = result.catch(() => undefined);
  return result;
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array | Int16Array, sampleRate: number) {
  const buffer = Buffer.alloc(44 + samples.length * 2);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + samples.length * 2, 4);
  buffer.write("WAVEfmt ", 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    const value =
      samples instanceof Int16Array ? samples[i] : Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767);
    buffer.writeInt16LE(value, 44 + i * 2);
  }
  return buffer;
}

/** Reads WAVs written by `encodeWav`. */
export function decodeWav(buffer: Buffer) {
  let offset = 12;
  let sampleRate = 24000;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === "fmt ") sampleRate = buffer.readUInt32LE(offset + 12);
    if (id === "data") {
      const data = buffer.subarray(offset + 8, offset + 8 + size);
      const samples = new Int16Array(data.length / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = data.readInt16LE(i * 2);
      return { samples, sampleRate };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("Invalid WAV file.");
}

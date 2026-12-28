import fs from "node:fs/promises";
import path from "node:path";
import { normalizeClicks } from "../../../../shared/cursorPath.js";
import { audioPath, finalVideoPath, readScript, readVoiceTrack, voiceState } from "../artifacts.js";
import { probeVideo } from "../ffmpeg.js";
import type { ReportProgress } from "../jobs.js";
import { videoBlurRegions } from "../privacy.js";
import { readClicks, readTutorial, recordingPath, tutorialDir } from "../storage.js";
import { decodeWav, encodeWav } from "../tts.js";
import { planSync, subtitleCues, toOutputTime, type SyncPlan } from "./syncPlan.js";
import { composeVideo } from "./videoComposer.js";

/** Places every narration clip at its planned start in one full-length track. */
async function buildNarrationTrack(id: string, plan: SyncPlan, files: Map<string, string>, output: string) {
  let sampleRate = 24000;
  const clips: { samples: Int16Array; startMs: number }[] = [];
  for (const segment of plan.segments) {
    const file = files.get(segment.id);
    if (!file) continue;
    const decoded = decodeWav(await fs.readFile(audioPath(id, file)));
    sampleRate = decoded.sampleRate;
    clips.push({ samples: decoded.samples, startMs: segment.startMs });
  }

  const track = new Int16Array(Math.ceil((plan.outputDurationMs / 1000) * sampleRate));
  for (const clip of clips) {
    const offset = Math.round((clip.startMs / 1000) * sampleRate);
    for (let i = 0; i < clip.samples.length && offset + i < track.length; i++) {
      track[offset + i] = Math.max(-32768, Math.min(32767, track[offset + i] + clip.samples[i]));
    }
  }
  await fs.writeFile(output, encodeWav(track, sampleRate));
}

export async function renderFinalVideo(id: string, report: ReportProgress) {
  const [tutorial, script, track] = await Promise.all([readTutorial(id), readScript(id), readVoiceTrack(id)]);
  if (!tutorial?.recordingFile) throw new Error("This tutorial has no recording yet.");
  if (!script?.approved) throw new Error("Approve the script first.");
  if (!track || !voiceState(script, track).complete) throw new Error("Generate the voice for every script segment first.");

  report(0.02, "Planning the timeline…");
  const source = recordingPath(id, tutorial.recordingFile);
  const video = await probeVideo(source);
  const files = new Map(Object.entries(track.segments).map(([segmentId, audio]) => [segmentId, audio.file]));
  const plan = planSync(
    script.segments.map((segment) => ({
      id: segment.id,
      kind: segment.kind,
      t: segment.t,
      subtitle: segment.subtitle,
      audioMs: segment.narration.trim() ? (track.segments[segment.id]?.durationMs ?? 0) : 0,
    })),
    video.durationSec * 1000,
  );

  const clicks = normalizeClicks(await readClicks(id));
  const cursorPoints = clicks.map((point) => ({ ...point, t: toOutputTime(plan, point.t) }));

  const workDir = path.join(tutorialDir(id), "final-work");
  const narration = path.join(tutorialDir(id), "narration.tmp.wav");
  try {
    report(0.05, "Mixing narration…");
    await buildNarrationTrack(id, plan, files, narration);
    report(0.08, "Rendering the final video…");
    await composeVideo({
      source,
      output: finalVideoPath(id),
      workDir,
      video,
      freezes: plan.freezes,
      tailMs: plan.tailMs,
      outputDurationMs: plan.outputDurationMs,
      cursorPoints,
      subtitles: subtitleCues(plan),
      audioPath: narration,
      blur: await videoBlurRegions(id),
      onProgress: (fraction) => report(0.08 + 0.9 * fraction, "Rendering the final video…"),
    });
  } finally {
    await fs.rm(narration, { force: true });
  }
}

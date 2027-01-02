import type { SegmentKind } from "../../../../shared/pipelineTypes.js";

export interface PlanInput {
  id: string;
  kind: SegmentKind;
  /** Recording time the segment belongs to (step start, 0 for intro, end for outro). */
  t: number;
  audioMs: number;
  subtitle: string;
}

export interface PlannedSegment extends PlanInput {
  /** Output-video time the narration starts. */
  startMs: number;
  endMs: number;
}

/** Holds the recording's frame at `atMs` (recording time) for `durationMs`. */
export interface Freeze {
  atMs: number;
  durationMs: number;
}

export interface SyncPlan {
  segments: PlannedSegment[];
  freezes: Freeze[];
  /** Extra hold of the last frame at the end. */
  tailMs: number;
  outputDurationMs: number;
}

export const SYNC_TIMING = {
  introStartMs: 300,
  /** Step narration starts this long before the step's first action. */
  leadMs: 900,
  gapMs: 350,
  tailMs: 900,
  /** Never freeze the very first frames (nothing to hold yet). */
  minFreezeAtMs: 100,
};

const ORDER: Record<SegmentKind, number> = { intro: 0, step: 1, note: 1, outro: 2 };

/**
 * Places narration on the output timeline. When narration would overlap the next step,
 * the video holds a frame just before that step's action instead of cutting anything.
 */
export function planSync(inputs: PlanInput[], videoMs: number): SyncPlan {
  const sorted = [...inputs].sort((a, b) => a.t - b.t || ORDER[a.kind] - ORDER[b.kind]);
  const freezes: Freeze[] = [];
  const segments: PlannedSegment[] = [];
  let offset = 0;
  let audioEnd = 0;
  let lastFreezeAt = SYNC_TIMING.minFreezeAtMs;

  for (const input of sorted) {
    const needed = audioEnd ? audioEnd + SYNC_TIMING.gapMs : 0;
    let start: number;

    if (input.kind === "intro") {
      start = SYNC_TIMING.introStartMs;
    } else if (input.kind === "outro") {
      const videoEnd = videoMs + offset;
      start = Math.max(needed, videoEnd - input.audioMs - SYNC_TIMING.tailMs);
    } else {
      const leadAt = Math.max(lastFreezeAt, Math.min(videoMs, input.t - SYNC_TIMING.leadMs));
      start = leadAt + offset;
      if (start < needed) {
        const hold = needed - start;
        const previous = freezes[freezes.length - 1];
        if (previous && previous.atMs === leadAt) previous.durationMs += hold;
        else freezes.push({ atMs: leadAt, durationMs: hold });
        lastFreezeAt = leadAt;
        offset += hold;
        start = needed;
      }
    }

    segments.push({ ...input, startMs: start, endMs: start + input.audioMs });
    if (input.audioMs > 0) audioEnd = Math.max(audioEnd, start + input.audioMs);
  }

  const videoEnd = videoMs + offset;
  const outputDurationMs = Math.max(videoEnd, audioEnd + SYNC_TIMING.tailMs);
  return { segments, freezes, tailMs: outputDurationMs - videoEnd, outputDurationMs };
}

/** Maps a recording time to output time (after holds). */
export function toOutputTime(plan: Pick<SyncPlan, "freezes">, t: number) {
  let shifted = t;
  for (const freeze of plan.freezes) if (t >= freeze.atMs) shifted += freeze.durationMs;
  return shifted;
}

/** Each subtitle stays until the next segment starts. */
export function subtitleCues(plan: SyncPlan) {
  const cues: { text: string; startMs: number; endMs: number }[] = [];
  plan.segments.forEach((segment, i) => {
    const text = segment.subtitle.trim();
    if (!text) return;
    const nextStart = plan.segments.slice(i + 1).find((next) => next.subtitle.trim())?.startMs;
    const endMs = Math.min(nextStart ?? plan.outputDurationMs, plan.outputDurationMs);
    if (endMs > segment.startMs) cues.push({ text, startMs: segment.startMs, endMs });
  });
  return cues;
}

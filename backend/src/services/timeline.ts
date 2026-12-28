import type { Timeline } from "../types.js";

export function pausedDuration(timeline: Timeline, at: number) {
  return timeline.pauses.reduce((total, pause) => {
    if (pause.pausedAt >= at) return total;
    const end = Math.min(pause.resumedAt ?? at, at);
    return total + Math.max(0, end - pause.pausedAt);
  }, 0);
}

/** Converts a wall-clock time (ms) into recording time with pauses removed. */
export function recordingTime(timeline: Timeline, at: number) {
  return Math.max(0, at - timeline.startedAt - pausedDuration(timeline, at));
}

/**
 * Synthetic cursor motion computed from click positions only.
 * Used by the live preview overlay and by the MP4 renderer, so both show identical motion.
 */

export interface CursorClick {
  t: number;
  x: number;
  y: number;
  vw: number;
  vh: number;
}

/** Position is normalised to the recorded viewport (0..1). */
export interface CursorState {
  x: number;
  y: number;
  scale: number;
}

export interface CursorPoint {
  t: number;
  x: number;
  y: number;
}

type Point = CursorPoint;

export const CURSOR_TIMING = {
  /** Cursor arrives this long before the click. */
  leadMs: 140,
  /** Cursor rests on the clicked spot this long before moving on. */
  dwellMs: 250,
  minMoveMs: 380,
  maxMoveMs: 1100,
  pressDownMs: 90,
  pressUpMs: 200,
  pressScale: 0.78,
};

const START: Point = { t: 0, x: 0.5, y: 0.5 };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function easeInOutCubic(p: number) {
  return p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
}

export function normalizeClicks(clicks: CursorClick[]): Point[] {
  return clicks
    .filter((click) => click.vw > 0 && click.vh > 0)
    .map((click) => ({
      t: click.t,
      x: clamp(click.x / click.vw, 0, 1),
      y: clamp(click.y / click.vh, 0, 1),
    }))
    .sort((a, b) => a.t - b.t);
}

function positionAt(points: Point[], t: number) {
  let prevIndex = -1;
  for (let i = 0; i < points.length && points[i].t <= t; i++) prevIndex = i;

  const prev = prevIndex >= 0 ? points[prevIndex] : START;
  const next = points[prevIndex + 1];
  if (!next) return { x: prev.x, y: prev.y };

  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const distance = Math.hypot(dx, dy);
  const dwell = prevIndex >= 0 ? CURSOR_TIMING.dwellMs : 0;
  const moveMs = clamp(
    CURSOR_TIMING.minMoveMs + distance * 900,
    CURSOR_TIMING.minMoveMs,
    CURSOR_TIMING.maxMoveMs,
  );

  let moveEnd = next.t - CURSOR_TIMING.leadMs;
  let moveStart = Math.max(prev.t + dwell, moveEnd - moveMs);
  if (moveEnd <= prev.t + 1) {
    moveStart = prev.t;
    moveEnd = next.t;
  } else if (moveStart >= moveEnd) {
    moveStart = prev.t;
  }

  const p = easeInOutCubic(clamp((t - moveStart) / Math.max(1, moveEnd - moveStart), 0, 1));
  // A slight arc reads as a human hand rather than a straight robotic line.
  const arc = Math.sin(Math.PI * p) * distance * 0.08;
  const nx = distance ? -dy / distance : 0;
  const ny = distance ? dx / distance : 0;

  return {
    x: clamp(prev.x + dx * p + nx * arc, 0, 1),
    y: clamp(prev.y + dy * p + ny * arc, 0, 1),
  };
}

function pressScaleAt(points: Point[], t: number) {
  const { pressDownMs, pressUpMs, pressScale } = CURSOR_TIMING;
  let scale = 1;
  for (const point of points) {
    const delta = t - point.t;
    if (delta < -pressDownMs) break;
    if (delta <= 0) {
      scale = Math.min(scale, 1 - (1 - pressScale) * (1 + delta / pressDownMs));
    } else if (delta <= pressUpMs) {
      scale = Math.min(scale, pressScale + (1 - pressScale) * (delta / pressUpMs));
    }
  }
  return scale;
}

/** Returns null when there are no clicks to follow. */
export function cursorAt(points: Point[], t: number): CursorState | null {
  if (!points.length) return null;
  const { x, y } = positionAt(points, t);
  return { x, y, scale: pressScaleAt(points, t) };
}

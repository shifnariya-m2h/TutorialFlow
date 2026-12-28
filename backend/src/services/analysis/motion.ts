import { streamGrayFrames } from "../ffmpeg.js";

/**
 * How screen content moves from frame to frame (scrolling, sliding panels, a sidebar opening), so blur boxes can follow
 * the text they cover. Frames are compared at half size in tiles; each tile gets a movement or a state.
 */

export const MOTION_FPS = 30;
const SCALE = 2;
/** Tile size in analysed (half-size) pixels. */
const TILE = 16;
/** Tiles per side of a coarse search block. */
const BLOCK = 4;
/** Coarse search range in quarter-size pixels (= 128 video px per frame). */
const SEARCH = 16;
/** A pixel this much brighter or darker counts as changed (video noise stays well below it). */
const DIFF_PIXEL = 24;
/** Mean gradient below this: plain background, its movement cannot be measured. */
const TEXTURE_MIN = 3;
/** Mean difference above this after the best shift: the content was replaced, not moved. */
const LOST_MEAN = 9;

export const STILL = 0;
export const MOVED = 1;
export const LOST = 2;
export const FLAT = 3;

export interface MotionField {
  fps: number;
  /** Analysed frame size; tiles are `tile` analysed pixels square. */
  width: number;
  height: number;
  tile: number;
  cols: number;
  rows: number;
  /**
   * Frames where something changed. `t` is the frame time (ms); `d` is base64 of 7-byte records for every tile that is
   * not plainly still: tile index (u16), dx and dy in half video pixels (i16), state (u8). Movement is from the
   * previous frame to this one.
   */
  frames: { t: number; d: string }[];
}

interface Img {
  px: Uint8Array;
  w: number;
  h: number;
}

function downsample(src: Img): Img {
  const w = src.w >> 1;
  const h = src.h >> 1;
  const px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const r0 = 2 * y * src.w;
    const r1 = r0 + src.w;
    for (let x = 0; x < w; x++) {
      const i = 2 * x;
      px[y * w + x] = (src.px[r0 + i] + src.px[r0 + i + 1] + src.px[r1 + i] + src.px[r1 + i + 1] + 2) >> 2;
    }
  }
  return { px, w, h };
}

/**
 * Mean absolute difference between block (x0, y0, bw, bh) of `a` and the same block moved by (dx, dy) in `b`.
 * Infinity when less than half of the block stays on screen or the mean would exceed `limit`.
 */
function sad(a: Img, b: Img, x0: number, y0: number, bw: number, bh: number, dx: number, dy: number, limit = Infinity) {
  const xs = Math.max(x0, -dx);
  const xe = Math.min(x0 + bw, b.w - dx);
  const ys = Math.max(y0, -dy);
  const ye = Math.min(y0 + bh, b.h - dy);
  if (xe <= xs || ye <= ys) return Infinity;
  const n = (xe - xs) * (ye - ys);
  if (n * 2 < bw * bh) return Infinity;
  const max = limit * n;
  let sum = 0;
  for (let y = ys; y < ye; y++) {
    let ia = y * a.w + xs;
    let ib = (y + dy) * b.w + xs + dx;
    for (let x = xs; x < xe; x++) {
      const d = a.px[ia++] - b.px[ib++];
      sum += d < 0 ? -d : d;
    }
    if (sum > max) return Infinity;
  }
  return sum / n;
}

interface Match {
  dx: number;
  dy: number;
  mean: number;
}

function fullSearch(a: Img, b: Img, x0: number, y0: number, bw: number, bh: number, range: number): Match {
  let best: Match = { dx: 0, dy: 0, mean: sad(a, b, x0, y0, bw, bh, 0, 0) };
  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      if (!dx && !dy) continue;
      const mean = sad(a, b, x0, y0, bw, bh, dx, dy, best.mean);
      if (mean < best.mean) best = { dx, dy, mean };
    }
  }
  return best;
}

/** Steps to the best neighbouring shift until none is better. */
function descend(a: Img, b: Img, x0: number, y0: number, bw: number, bh: number, start: Match): Match {
  let best = start;
  for (let step = 0; step < 8; step++) {
    let next = best;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const mean = sad(a, b, x0, y0, bw, bh, best.dx + ox, best.dy + oy, next.mean);
        if (mean < next.mean) next = { dx: best.dx + ox, dy: best.dy + oy, mean };
      }
    }
    if (next === best) break;
    best = next;
  }
  return best;
}

/** Sub-pixel offset from the differences either side of the best shift (parabola fit). */
function subPixel(minus: number, centre: number, plus: number) {
  if (!Number.isFinite(minus) || !Number.isFinite(plus)) return 0;
  const denom = minus + plus - 2 * centre;
  return denom > 0 ? Math.max(-0.5, Math.min(0.5, (minus - plus) / (2 * denom))) : 0;
}

interface Pyramid {
  half: Img;
  quarter: Img;
  eighth: Img;
}

const pyramid = (half: Img): Pyramid => {
  const quarter = downsample(half);
  return { half, quarter, eighth: downsample(quarter) };
};

/** Movement of every tile from frame `a` to frame `b`, or null when nothing changed. */
function compareFrames(a: Pyramid, b: Pyramid, cols: number, rows: number, previous: Float32Array) {
  const A = a.half;
  const B = b.half;
  const count = cols * rows;
  const changed = new Uint8Array(count);
  let anyChanged = false;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * TILE;
      const y0 = r * TILE;
      const x1 = Math.min(x0 + TILE, A.w);
      const y1 = Math.min(y0 + TILE, A.h);
      let hits = 0;
      for (let y = y0; y < y1 && hits < 2; y++) {
        let i = y * A.w + x0;
        for (let x = x0; x < x1; x++, i++) {
          const d = A.px[i] - B.px[i];
          if (d > DIFF_PIXEL || d < -DIFF_PIXEL) hits++;
        }
      }
      if (hits >= 2) {
        changed[r * cols + c] = 1;
        anyChanged = true;
      }
    }
  }
  if (!anyChanged) return null;

  const textured = new Uint8Array(count);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * TILE;
      const y0 = r * TILE;
      const x1 = Math.min(x0 + TILE, A.w - 1);
      const y1 = Math.min(y0 + TILE, A.h - 1);
      let sum = 0;
      for (let y = y0; y < y1; y++) {
        let i = y * A.w + x0;
        for (let x = x0; x < x1; x++, i++) {
          const gx = A.px[i + 1] - A.px[i];
          const gy = A.px[i + A.w] - A.px[i];
          sum += (gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy);
        }
      }
      if (sum / Math.max(1, (x1 - x0) * (y1 - y0)) >= TEXTURE_MIN) textured[r * cols + c] = 1;
    }
  }

  const tileBox = (index: number) => {
    const x0 = (index % cols) * TILE;
    const y0 = Math.floor(index / cols) * TILE;
    return [x0, y0, Math.min(TILE, A.w - x0), Math.min(TILE, A.h - y0)] as const;
  };
  const dx = new Float32Array(count);
  const dy = new Float32Array(count);
  const state = new Uint8Array(count);
  const vectors: Match[] = [];

  const matchTile = (index: number, candidates: { dx: number; dy: number }[]) => {
    const [x0, y0, bw, bh] = tileBox(index);
    let best: Match = { dx: 0, dy: 0, mean: Infinity };
    const seen = new Set<number>();
    for (const candidate of candidates) {
      const key = (candidate.dx + 512) * 1024 + candidate.dy + 512;
      if (seen.has(key)) continue;
      seen.add(key);
      const mean = sad(A, B, x0, y0, bw, bh, candidate.dx, candidate.dy, best.mean);
      if (mean < best.mean) best = { ...candidate, mean };
    }
    return Number.isFinite(best.mean) ? descend(A, B, x0, y0, bw, bh, best) : best;
  };

  // Cheap first pass: no movement, the tile's own movement last frame, and its neighbours' so far.
  const pending: number[] = [];
  for (let index = 0; index < count; index++) {
    if (!changed[index] || !textured[index]) continue;
    const c = index % cols;
    const candidates = [{ dx: 0, dy: 0 }, { dx: Math.round(previous[index * 2]), dy: Math.round(previous[index * 2 + 1]) }];
    if (c > 0 && state[index - 1] === MOVED) candidates.push({ dx: Math.round(dx[index - 1]), dy: Math.round(dy[index - 1]) });
    if (index >= cols && state[index - cols] === MOVED) {
      candidates.push({ dx: Math.round(dx[index - cols]), dy: Math.round(dy[index - cols]) });
    }
    const best = matchTile(index, candidates);
    if (best.mean <= LOST_MEAN / 3) settle(index, best);
    else pending.push(index);
  }

  // Coarse-to-fine search for the blocks that still have unmatched tiles.
  if (pending.length) {
    const blockCols = Math.ceil(cols / BLOCK);
    const blockSize = BLOCK * TILE;
    const blockVectors = new Map<number, Match>();
    const blockOf = (index: number) => Math.floor(Math.floor(index / cols) / BLOCK) * blockCols + Math.floor((index % cols) / BLOCK);
    for (const index of pending) {
      const block = blockOf(index);
      if (blockVectors.has(block)) continue;
      const bx = (block % blockCols) * blockSize;
      const by = Math.floor(block / blockCols) * blockSize;
      const bw = Math.min(blockSize, A.w - bx);
      const bh = Math.min(blockSize, A.h - by);
      const coarse = fullSearch(a.eighth, b.eighth, bx >> 2, by >> 2, Math.max(1, bw >> 2), Math.max(1, bh >> 2), SEARCH);
      const quarter = descend(a.quarter, b.quarter, bx >> 1, by >> 1, Math.max(1, bw >> 1), Math.max(1, bh >> 1), {
        dx: coarse.dx * 2,
        dy: coarse.dy * 2,
        mean: sad(a.quarter, b.quarter, bx >> 1, by >> 1, Math.max(1, bw >> 1), Math.max(1, bh >> 1), coarse.dx * 2, coarse.dy * 2),
      });
      const start = { dx: quarter.dx * 2, dy: quarter.dy * 2 };
      const fine = descend(A, B, bx, by, bw, bh, { ...start, mean: sad(A, B, bx, by, bw, bh, start.dx, start.dy) });
      blockVectors.set(block, fine);
      if (Number.isFinite(fine.mean)) vectors.push(fine);
    }
    for (const index of pending) {
      const block = blockOf(index);
      const candidates = [{ dx: 0, dy: 0 }];
      const br = Math.floor(block / blockCols);
      const bc = block % blockCols;
      for (let or = -1; or <= 1; or++) {
        for (let oc = -1; oc <= 1; oc++) {
          const vector = blockVectors.get((br + or) * blockCols + bc + oc);
          if (vector && bc + oc >= 0 && bc + oc < blockCols) candidates.push(vector);
        }
      }
      for (const vector of vectors.slice(0, 12)) candidates.push(vector);
      settle(index, matchTile(index, candidates));
    }
  }

  function settle(index: number, best: Match) {
    if (!Number.isFinite(best.mean) || best.mean > LOST_MEAN) {
      state[index] = LOST;
      return;
    }
    if (!best.dx && !best.dy) return;
    const [x0, y0, bw, bh] = tileBox(index);
    const sx = subPixel(
      sad(A, B, x0, y0, bw, bh, best.dx - 1, best.dy),
      best.mean,
      sad(A, B, x0, y0, bw, bh, best.dx + 1, best.dy),
    );
    const sy = subPixel(
      sad(A, B, x0, y0, bw, bh, best.dx, best.dy - 1),
      best.mean,
      sad(A, B, x0, y0, bw, bh, best.dx, best.dy + 1),
    );
    dx[index] = best.dx + sx;
    dy[index] = best.dy + sy;
    state[index] = MOVED;
  }

  for (let index = 0; index < count; index++) {
    if (changed[index] && !textured[index]) state[index] = FLAT;
  }
  return { dx, dy, state };
}

function encodeFrame(dx: Float32Array, dy: Float32Array, state: Uint8Array, toVideoX: number, toVideoY: number) {
  const records: number[] = [];
  for (let index = 0; index < state.length; index++) {
    if (state[index] === STILL && !dx[index] && !dy[index]) continue;
    records.push(index);
  }
  if (!records.length) return null;
  const buffer = Buffer.alloc(records.length * 7);
  records.forEach((index, i) => {
    const offset = i * 7;
    buffer.writeUInt16LE(index, offset);
    buffer.writeInt16LE(Math.round(dx[index] * toVideoX * 2), offset + 2);
    buffer.writeInt16LE(Math.round(dy[index] * toVideoY * 2), offset + 4);
    buffer.writeUInt8(state[index], offset + 6);
  });
  return buffer.toString("base64");
}

/** Measures movement across the whole recording. Runs on the main thread; about 1–3 s per 10 s of video. */
export async function measureMotion(
  source: string,
  video: { width: number; height: number; durationMs: number },
  onProgress?: (fraction: number) => void,
): Promise<MotionField> {
  const width = Math.max(TILE, Math.round(video.width / SCALE / 4) * 4);
  const height = Math.max(TILE, Math.round(video.height / SCALE / 4) * 4);
  const cols = Math.ceil(width / TILE);
  const rows = Math.ceil(height / TILE);
  const toVideoX = video.width / width;
  const toVideoY = video.height / height;
  const field: MotionField = { fps: MOTION_FPS, width, height, tile: TILE, cols, rows, frames: [] };
  let previous: Pyramid | null = null;
  let lastVectors = new Float32Array(cols * rows * 2);
  let lastReport = 0;

  await streamGrayFrames(source, { fps: MOTION_FPS, width, height }, (pixels, index) => {
    const current = pyramid({ px: new Uint8Array(pixels), w: width, h: height });
    if (previous) {
      const result = compareFrames(previous, current, cols, rows, lastVectors);
      const vectors = new Float32Array(cols * rows * 2);
      if (result) {
        for (let i = 0; i < cols * rows; i++) {
          if (result.state[i] !== MOVED) continue;
          vectors[i * 2] = result.dx[i];
          vectors[i * 2 + 1] = result.dy[i];
        }
        const d = encodeFrame(result.dx, result.dy, result.state, toVideoX, toVideoY);
        if (d) field.frames.push({ t: Math.round((index * 1000) / MOTION_FPS), d });
      }
      lastVectors = vectors;
    }
    previous = current;
    const t = (index * 1000) / MOTION_FPS;
    if (onProgress && t - lastReport >= 1000) {
      lastReport = t;
      onProgress(Math.min(1, t / Math.max(1, video.durationMs)));
    }
  });
  return field;
}

export interface DecodedMotionFrame {
  t: number;
  dx: Float32Array;
  dy: Float32Array;
  state: Uint8Array;
}

/** Expands the stored records into per-tile arrays (video pixels). */
export function decodeMotion(field: MotionField): DecodedMotionFrame[] {
  const count = field.cols * field.rows;
  return field.frames.map((frame) => {
    const buffer = Buffer.from(frame.d, "base64");
    const dx = new Float32Array(count);
    const dy = new Float32Array(count);
    const state = new Uint8Array(count);
    for (let offset = 0; offset + 7 <= buffer.length; offset += 7) {
      const index = buffer.readUInt16LE(offset);
      if (index >= count) continue;
      dx[index] = buffer.readInt16LE(offset + 2) / 2;
      dy[index] = buffer.readInt16LE(offset + 4) / 2;
      state[index] = buffer.readUInt8(offset + 6);
    }
    return { t: frame.t, dx, dy, state };
  });
}

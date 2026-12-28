import zlib from "node:zlib";
import { CURSOR_ARROW, CURSOR_STYLE } from "../../../shared/cursorShape.js";

export interface CursorSprite {
  png: Buffer;
  width: number;
  height: number;
  /** Hotspot position inside the sprite. */
  tipX: number;
  tipY: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function insidePolygon(points: Array<[number, number]>, x: number, y: number) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distanceToOutline(points: Array<[number, number]>, x: number, y: number) {
  let best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[j];
    const [bx, by] = points[i];
    const dx = bx - ax;
    const dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

function boxBlur(src: Float32Array, width: number, height: number, radius: number) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const span = radius * 2 + 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += src[y * width + Math.min(width - 1, Math.max(0, x + k))];
      tmp[y * width + x] = sum / span;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[Math.min(height - 1, Math.max(0, y + k)) * width + x];
      out[y * width + x] = sum / span;
    }
  }
  return out;
}

function encodePng(width: number, height: number, rgba: Buffer) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Rasterises the cursor as an anti-aliased PNG. All scales share the same canvas size and
 * hotspot so a press animation can swap sprites without moving the tip.
 */
export function rasterizeCursor(cursorHeight: number, scale: number): CursorSprite {
  const baseUnit = cursorHeight / 20;
  const unit = baseUnit * scale;
  const pad = Math.ceil(CURSOR_STYLE.shadowBlurPx + baseUnit * CURSOR_STYLE.strokeWidth) + 2;
  const width = Math.ceil(13 * baseUnit) + pad * 2;
  const height = Math.ceil(20 * baseUnit) + pad * 2;
  const points = CURSOR_ARROW.map(([x, y]) => [pad + x * unit, pad + y * unit] as [number, number]);
  const halfStroke = (CURSOR_STYLE.strokeWidth * unit) / 2;

  const fill = hexToRgb(CURSOR_STYLE.fill);
  const stroke = hexToRgb(CURSOR_STYLE.stroke);
  const samples = 4;
  const shapeAlpha = new Float32Array(width * height);
  const color = new Float32Array(width * height * 3);

  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      let covered = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = px + (sx + 0.5) / samples;
          const y = py + (sy + 0.5) / samples;
          let rgb: [number, number, number] | null = null;
          if (distanceToOutline(points, x, y) <= halfStroke) rgb = stroke;
          else if (insidePolygon(points, x, y)) rgb = fill;
          if (!rgb) continue;
          covered++;
          r += rgb[0];
          g += rgb[1];
          b += rgb[2];
        }
      }
      const index = py * width + px;
      shapeAlpha[index] = covered / (samples * samples);
      if (covered) {
        color[index * 3] = r / covered;
        color[index * 3 + 1] = g / covered;
        color[index * 3 + 2] = b / covered;
      }
    }
  }

  const shifted = new Float32Array(width * height);
  const offset = Math.round(CURSOR_STYLE.shadowOffsetYPx);
  for (let y = offset; y < height; y++) {
    shifted.set(shapeAlpha.subarray((y - offset) * width, (y - offset + 1) * width), y * width);
  }
  const radius = Math.max(1, Math.round(CURSOR_STYLE.shadowBlurPx / 2));
  const shadow = boxBlur(boxBlur(shifted, width, height, radius), width, height, radius);

  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const a = shapeAlpha[i];
    const s = shadow[i] * CURSOR_STYLE.shadowAlpha;
    const outA = a + s * (1 - a);
    if (outA <= 0) continue;
    rgba[i * 4] = Math.round((color[i * 3] * a) / outA);
    rgba[i * 4 + 1] = Math.round((color[i * 3 + 1] * a) / outA);
    rgba[i * 4 + 2] = Math.round((color[i * 3 + 2] * a) / outA);
    rgba[i * 4 + 3] = Math.round(outA * 255);
  }

  return { png: encodePng(width, height, rgba), width, height, tipX: pad, tipY: pad };
}

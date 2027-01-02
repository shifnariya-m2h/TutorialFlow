// Builds src/assets/hero-animation.json: the landing-page illustration as a Lottie animation.
// Run with: node scripts/build-hero-animation.mjs   (from frontend/)
// How to read it: the browser window and its contents, a button that is clicked, the synthetic
// cursor that glides to it, and the tutorial timeline panel with a live waveform. 760x520, 4 s, loop.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FPS = 30;
const FRAMES = 120; // 4 s
const SIZE = [760, 520];

// Palette from the app's design tokens.
const NAVY = [15, 41, 66];
const TEAL = [0, 103, 129];
const TINT = [222, 244, 255];
const CHIP = [238, 241, 248];
const BORDER = [203, 213, 225];
const SURFACE_MUTED = [248, 250, 252];
const HAIRLINE = [226, 232, 240];
const SLATE = [148, 163, 184];

const rgba = (rgb, a = 1) => [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, a];
const stat = (value) => ({ a: 0, k: value });

/** A keyframe list with the same easing on every channel. */
function keys(frames, { inX = 0.6, inY = 1, outX = 0.4, outY = 0 } = {}) {
  const list = frames.map(([t, value], index) => {
    const vector = Array.isArray(value) ? value : [value];
    const frame = { t, s: vector };
    if (index < frames.length - 1) {
      frame.i = { x: vector.map(() => inX), y: vector.map(() => inY) };
      frame.o = { x: vector.map(() => outX), y: vector.map(() => outY) };
    }
    return frame;
  });
  return { a: 1, k: list };
}

const move = (frames) => keys(frames.map(([t, p]) => [t, [p[0], p[1], 0]]));
const fade = (frames) => keys(frames);
const grow = (frames) => keys(frames.map(([t, s]) => [t, [s, s, 100]]));

function groupTransform(overrides = {}) {
  return {
    ty: "tr",
    p: stat(overrides.p ?? [0, 0]),
    a: stat(overrides.a ?? [0, 0]),
    s: stat(overrides.s ?? [100, 100]),
    r: stat(overrides.r ?? 0),
    o: stat(overrides.o ?? 100),
    sk: stat(0),
    sa: stat(0),
  };
}

function group(name, items) {
  return { ty: "gr", nm: name, it: [...items, groupTransform()], np: items.length + 1, cix: 2, bm: 0, hd: false };
}

function fill(color, opacity = 100) {
  return { ty: "fl", nm: "fill", c: stat(rgba(color)), o: stat(opacity), r: 1, bm: 0 };
}

function stroke(color, width, opacity = 100) {
  return { ty: "st", nm: "stroke", c: stat(rgba(color)), o: stat(opacity), w: stat(width), lc: 2, lj: 2, ml: 4, bm: 0 };
}

function gradient(from, to, start, end) {
  return {
    ty: "gf",
    nm: "gradient",
    o: stat(100),
    r: 1,
    bm: 0,
    g: { p: 2, k: stat([0, ...rgba(from, 1).slice(0, 3), 1, ...rgba(to, 1).slice(0, 3), 0, 1]) },
    s: stat(start),
    e: stat(end),
    t: 1,
  };
}

function rect(name, p, size, radius, fills, strokes) {
  const items = [{ ty: "rc", nm: "rect", d: 1, s: stat(size), p: stat(p), r: stat(radius), hd: false }];
  if (fills) items.push(...fills);
  if (strokes) items.push(...strokes);
  return group(name, items);
}

function ellipse(name, p, size, fills, strokes) {
  const items = [{ ty: "el", nm: "ellipse", d: 1, s: stat(size), p: stat(p), hd: false }];
  if (fills) items.push(...fills);
  if (strokes) items.push(...strokes);
  return group(name, items);
}

let indent = 0;
function shapeLayer(name, shapes, ks = {}) {
  indent += 1;
  return {
    ddd: 0,
    ind: indent,
    ty: 4,
    nm: name,
    sr: 1,
    ks: {
      o: ks.o ?? stat(100),
      r: stat(0),
      p: ks.p ?? stat([0, 0, 0]),
      a: ks.a ?? stat([0, 0, 0]),
      s: ks.s ?? stat([100, 100, 100]),
    },
    ao: 0,
    // lottie-web prepends SVG nodes, so the list is reversed to keep "first drawn" at the back.
    shapes: [...shapes].reverse(),
    ip: 0,
    op: FRAMES,
    st: 0,
    bm: 0,
  };
}

// ---- Window ----------------------------------------------------------------

const windowLayer = shapeLayer(
  "Browser window",
  [
    rect("window", [340, 210], [600, 360], 18, [fill([255, 255, 255])], [stroke(BORDER, 2)]),
    rect("window bar", [340, 47], [600, 34], 18, [fill(SURFACE_MUTED)]),
    rect("window bar base", [340, 58], [600, 12], 0, [fill(SURFACE_MUTED)]),
    rect("window bar line", [340, 64.5], [600, 1], 0, [fill(HAIRLINE)]),
    ellipse("window dot 1", [64, 47], [10, 10], [fill(BORDER)]),
    ellipse("window dot 2", [82, 47], [10, 10], [fill(BORDER)]),
    ellipse("window dot 3", [100, 47], [10, 10], [fill(BORDER)]),
    rect("url bar", [266, 47], [300, 20], 10, [fill([255, 255, 255])], [stroke(BORDER, 1.5)]),
    rect("sidebar", [142, 231], [180, 306], 14, [gradient(NAVY, TEAL, [52, 78], [232, 384])]),
    rect("sidebar heading", [112, 112], [120, 10], 5, [fill([255, 255, 255], 62)]),
    rect("sidebar line 1", [100, 142], [86, 8], 4, [fill([255, 255, 255], 30)]),
    rect("sidebar line 2", [104, 166], [94, 8], 4, [fill([255, 255, 255], 30)]),
    rect("sidebar line 3", [96, 190], [78, 8], 4, [fill([255, 255, 255], 30)]),
    rect("row 1", [420, 132], [300, 16], 8, [fill(CHIP)]),
    rect("row 2", [420, 162], [300, 16], 8, [fill(CHIP)]),
    rect("row 3", [420, 192], [220, 16], 8, [fill(CHIP)]),
  ],
  {
    // Shapes are drawn in composition coordinates, so the intro slide is a small offset.
    p: move([
      [0, [0, 14]],
      [20, [0, 0]],
      [FRAMES, [0, 0]],
    ]),
    o: fade([
      [0, 0],
      [12, 100],
      [FRAMES, 100],
    ]),
  },
);

// ---- Button (clicked mid-animation) ----------------------------------------

const buttonLayer = shapeLayer(
  "Primary button",
  [
    rect("button", [330, 262], [112, 34], 10, [fill(TEAL)]),
    rect("button label", [330, 262], [46, 8], 4, [fill([255, 255, 255], 90)]),
  ],
  {
    o: fade([
      [0, 0],
      [16, 100],
      [FRAMES, 100],
    ]),
    s: grow([
      [0, 100],
      [56, 100],
      [61, 94],
      [68, 100],
      [FRAMES, 100],
    ]),
  },
);

// Click feedback

const rippleLayer = shapeLayer("Click ripple", [ellipse("ripple", [0, 0], [44, 44], [fill(TEAL)])], {
  p: stat([330, 262, 0]),
  s: grow([
    [0, 30],
    [58, 30],
    [80, 210],
    [FRAMES, 210],
  ]),
  o: fade([
    [0, 0],
    [57, 0],
    [59, 42],
    [80, 0],
    [FRAMES, 0],
  ]),
});

// ---- Timeline panel + waveform ----------------------------------------------

const panelLayer = shapeLayer(
  "Timeline panel",
  [
    rect("panel", [590, 400], [320, 170], 16, [fill([255, 255, 255])], [stroke(BORDER, 2)]),
    rect("panel title", [462, 338], [48, 8], 4, [fill(SLATE, 80)]),
    rect("track", [590, 372], [276, 16], 8, [fill(CHIP)]),
    rect("track segment 1", [500, 372], [64, 16], 8, [fill(TINT)]),
    rect("track segment 2", [560, 372], [40, 16], 8, [fill(TEAL)]),
  ],
  {
    p: move([
      [0, [0, 20]],
      [24, [0, 20]],
      [44, [0, 0]],
      [FRAMES, [0, 0]],
    ]),
    o: fade([
      [0, 0],
      [24, 0],
      [42, 100],
      [FRAMES, 100],
    ]),
  },
);

const BAR_COUNT = 14;
const BAR_BASE_Y = 452;
const BAR_START_X = 470;
const BAR_GAP = 18;
const bars = [];
for (let i = 0; i < BAR_COUNT; i += 1) {
  const x = BAR_START_X + i * BAR_GAP;
  // Two out-of-phase ripple patterns so the waveform does not look uniform.
  const pattern = i % 2 === 0 ? [55, 100, 44, 84, 55] : [84, 44, 100, 55, 84];
  const frames = [0, 30, 60, 90, FRAMES].map((t, index) => [t, pattern[index]]);
  bars.push(
    shapeLayer(
      `wave bar ${i + 1}`,
      [rect("bar", [0, 0], [10, 40], 3, [fill(TEAL, 60)])],
      {
        a: stat([0, 20, 0]),
        p: move([
          [0, [x, BAR_BASE_Y + 20]],
          [24, [x, BAR_BASE_Y + 20]],
          [44, [x, BAR_BASE_Y]],
          [FRAMES, [x, BAR_BASE_Y]],
        ]),
        s: keys(frames.map(([t, scale]) => [t, [100, scale, 100]])),
        o: fade([
          [0, 0],
          [24, 0],
          [42, 100],
          [FRAMES, 100],
        ]),
      },
    ),
  );
}

// ---- Synthetic cursor -------------------------------------------------------

const CURSOR_SCALE = 1.3;
const ARROW_POINTS = [
  [0, 0],
  [0, 17],
  [4.5, 13],
  [7.8, 20],
  [10.4, 18.8],
  [7.1, 11.8],
  [12, 11.8],
];
const ARROW = {
  ty: "sh",
  nm: "arrow",
  ind: 0,
  ks: {
    a: 0,
    k: {
      c: true,
      v: ARROW_POINTS.map(([x, y]) => [x * CURSOR_SCALE, y * CURSOR_SCALE]),
      i: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
      o: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
      ],
    },
  },
};

const cursorLayer = shapeLayer("Cursor", [group("cursor", [ARROW, fill([255, 255, 255]), stroke(NAVY, 2)])], {
  p: move([
    [0, [620, 352]],
    [16, [620, 352]],
    [20, [616, 350]],
    [56, [352, 268]],
    [62, [346, 262]],
    [68, [352, 268]],
    [92, [352, 268]],
    [112, [596, 344]],
    [FRAMES, [620, 352]],
  ]),
  s: grow([
    [0, 100],
    [58, 100],
    [62, 86],
    [68, 100],
    [FRAMES, 100],
  ]),
  o: fade([
    [0, 0],
    [14, 0],
    [24, 100],
    [98, 100],
    [112, 0],
    [FRAMES, 0],
  ]),
});

// Layer order is top to bottom.
const layers = [cursorLayer, rippleLayer, ...bars.reverse(), panelLayer, buttonLayer, windowLayer];

const animation = {
  v: "5.13.0",
  fr: FPS,
  ip: 0,
  op: FRAMES,
  w: SIZE[0],
  h: SIZE[1],
  nm: "TutorialFlow hero",
  ddd: 0,
  assets: [],
  layers,
  markers: [],
};

const here = path.dirname(fileURLToPath(import.meta.url));
const target = path.resolve(here, "../src/assets/hero-animation.json");
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, `${JSON.stringify(animation)}\n`);
console.log(`wrote ${path.relative(process.cwd(), target)} (${layers.length} layers, ${FRAMES} frames at ${FPS} fps)`);

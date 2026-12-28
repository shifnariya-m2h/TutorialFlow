/**
 * Synthetic cursor appearance. The preview canvas and the MP4 renderer both draw from this,
 * so the downloaded video matches the preview.
 */

/** Arrow outline in a 20-unit-tall box with the hotspot at (0, 0). */
export const CURSOR_ARROW: Array<[number, number]> = [
  [0, 0],
  [0, 17],
  [4.4, 13.2],
  [7.4, 19.6],
  [10.2, 18.4],
  [7.3, 12.1],
  [13, 12.1],
];

export const CURSOR_STYLE = {
  /** Cursor height as a fraction of the video height. */
  heightRatio: 0.034,
  fill: "#ffffff",
  stroke: "#111827",
  /** Stroke width in arrow units. */
  strokeWidth: 1.4,
  shadowAlpha: 0.35,
  shadowBlurPx: 3,
  shadowOffsetYPx: 1,
};

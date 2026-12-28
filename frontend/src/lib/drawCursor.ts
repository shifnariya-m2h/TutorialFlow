import { CURSOR_ARROW, CURSOR_STYLE } from "../../../shared/cursorShape";

/** Draws the synthetic cursor with its tip at (x, y) in canvas pixels. */
export function drawCursor(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, scale: number) {
  const unit = (height / 20) * scale;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(unit, unit);
  ctx.beginPath();
  CURSOR_ARROW.forEach(([px, py], index) => (index ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.shadowColor = `rgba(0, 0, 0, ${CURSOR_STYLE.shadowAlpha})`;
  ctx.shadowBlur = CURSOR_STYLE.shadowBlurPx / unit;
  ctx.shadowOffsetY = CURSOR_STYLE.shadowOffsetYPx / unit;
  ctx.fillStyle = CURSOR_STYLE.fill;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineJoin = "round";
  ctx.lineWidth = CURSOR_STYLE.strokeWidth;
  ctx.strokeStyle = CURSOR_STYLE.stroke;
  ctx.stroke();
  ctx.restore();
}

import { useEffect, useMemo, useRef } from "react";
import { cursorAt, normalizeClicks } from "../../../shared/cursorPath";
import { CURSOR_STYLE } from "../../../shared/cursorShape";
import { drawCursor } from "../lib/drawCursor";
import type { BlurRegion, ClickEvent } from "../types";

interface Props {
  src: string;
  clicks: ClickEvent[];
  showCursor: boolean;
  className?: string;
  /** Jump to `t` (ms) whenever `key` changes. */
  seek?: { t: number; key: number } | null;
  /** Areas the final video blurs (recording pixels and ms), previewed here. */
  blur?: BlurRegion[];
  /** Called with the playhead (ms) when it moves or the video is seeked. */
  onTimeChange?: (ms: number) => void;
}

const NO_BLUR: BlurRegion[] = [];

/** Plays the original recording with the smooth synthetic cursor drawn on top. */
export function CursorOverlayPlayer({ src, clicks, showCursor, className, seek, blur = NO_BLUR, onTimeChange }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const points = useMemo(() => normalizeClicks(clicks), [clicks]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !seek) return;
    const apply = () => {
      video.currentTime = Math.max(0, seek.t / 1000 - 0.5);
      video.pause();
    };
    if (video.readyState >= 1) apply();
    else video.addEventListener("loadedmetadata", apply, { once: true });
    return () => video.removeEventListener("loadedmetadata", apply);
  }, [seek]);

  useEffect(() => {
    let frame = 0;
    let drawn = "";

    const render = () => {
      frame = requestAnimationFrame(render);
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;

      const dpr = window.devicePixelRatio || 1;
      const width = video.clientWidth;
      const height = video.clientHeight;
      // Paused or hidden video: nothing moved, so skip the redraw.
      const key = `${video.currentTime}|${width}|${height}|${dpr}|${video.videoWidth}|${video.readyState}`;
      if (key === drawn) return;
      drawn = key;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!video.videoWidth) return;

      // Map into the letterboxed video area inside the element.
      const fit = Math.min(width / video.videoWidth, height / video.videoHeight);
      const contentW = video.videoWidth * fit;
      const contentH = video.videoHeight * fit;
      const left = (width - contentW) / 2;
      const top = (height - contentH) / 2;

      const nowMs = video.currentTime * 1000;
      const active = blur.filter((region) => nowMs >= region.startMs && nowMs <= region.endMs);
      if (active.length && video.readyState >= 2) {
        const margin = 12;
        for (const region of active) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(left + region.x * fit, top + region.y * fit, region.w * fit, region.h * fit);
          ctx.clip();
          ctx.filter = `blur(${Math.max(3, contentH * 0.012)}px)`;
          ctx.drawImage(
            video,
            region.x - margin,
            region.y - margin,
            region.w + margin * 2,
            region.h + margin * 2,
            left + (region.x - margin) * fit,
            top + (region.y - margin) * fit,
            (region.w + margin * 2) * fit,
            (region.h + margin * 2) * fit,
          );
          ctx.restore();
        }
      }

      if (!showCursor) return;
      const state = cursorAt(points, nowMs);
      if (!state) return;

      drawCursor(ctx, left + state.x * contentW, top + state.y * contentH, contentH * CURSOR_STYLE.heightRatio, state.scale);
    };

    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [points, showCursor, blur]);

  return (
    <div className={`cursor-player ${className ?? ""}`}>
      <video
        ref={videoRef}
        src={src}
        controls
        playsInline
        onTimeUpdate={(event) => onTimeChange?.(Math.round(event.currentTarget.currentTime * 1000))}
        onSeeked={(event) => onTimeChange?.(Math.round(event.currentTarget.currentTime * 1000))}
      />
      <canvas ref={canvasRef} />
    </div>
  );
}

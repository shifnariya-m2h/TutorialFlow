import type { ReactNode } from "react";
import { formatDuration } from "../lib/format";

export interface TimelinePill {
  id: string;
  /** Recording time in ms. */
  t: number;
  label: string;
}

interface Props {
  durationMs: number;
  pills: TimelinePill[];
  /** Recording time (ms) of the playhead, when known. */
  playheadMs?: number;
  onSeek?: (t: number) => void;
  /** Highlighted pill, e.g. the step being edited. */
  activeId?: string | null;
  /** Blurred stretches in recording ms. */
  regions?: { startMs: number; endMs: number }[];
  /** Row under the track, e.g. the narration track name. */
  track?: ReactNode;
  caption?: ReactNode;
  ariaLabel?: string;
}

/** Recording timeline: ruler, one pill per step, optional privacy regions and a track row. */
export function Timeline({ durationMs, pills, playheadMs, onSeek, activeId, regions, track, caption, ariaLabel }: Props) {
  const total = Math.max(1, durationMs);
  const ordered = [...pills].sort((a, b) => a.t - b.t);
  const ruler = [0, 0.25, 0.5, 0.75, 1].map((fraction) => formatDuration(total * fraction));
  const playhead = playheadMs === undefined ? null : Math.max(0, Math.min(1, playheadMs / total));
  // With many steps only the number fits in each pill; the title stays in the tooltip.
  const dense = ordered.length > 8;

  return (
    <div className="timeline" role="group" aria-label={ariaLabel ?? "Recording timeline"}>
      <div className="timeline-ruler" aria-hidden="true">
        {ruler.map((label, index) => (
          <span key={index}>{label}</span>
        ))}
      </div>
      <div className="timeline-track">
        <div className="timeline-segments">
          {ordered.length && ordered[0].t > 0 ? (
            <span className="timeline-gap" style={{ flexGrow: ordered[0].t }} aria-hidden="true" />
          ) : null}
          {ordered.map((pill, index) => {
            const end = ordered[index + 1]?.t ?? total;
            const span = Math.max(1, end - pill.t);
            const share = span / total;
            const label = dense ? (share >= 0.022 ? String(index + 1) : "") : pill.label;
            const title = `${pill.label} · ${formatDuration(pill.t)}`;
            // Too narrow for any text: keep the clickable strip, drop the label.
            if (!label) {
              return <span key={pill.id} className="timeline-tick" style={{ flexGrow: span }} title={title} />;
            }
            return (
              <button
                key={pill.id}
                type="button"
                className={`timeline-pill ${activeId === pill.id ? "active" : ""}`}
                style={{ flexGrow: span }}
                onClick={() => onSeek?.(pill.t)}
                disabled={!onSeek}
                title={title}
              >
                <span className="timeline-pill-label">{label}</span>
              </button>
            );
          })}
        </div>
        {regions?.map((region, index) => (
          <span
            key={index}
            className="timeline-region"
            style={{
              left: `${(region.startMs / total) * 100}%`,
              width: `${Math.max(0.6, ((region.endMs - region.startMs) / total) * 100)}%`,
            }}
          />
        ))}
        {playhead === null ? null : <span className="timeline-playhead" style={{ left: `${playhead * 100}%` }} />}
      </div>
      {track}
      {caption ? <p className="timeline-caption">{caption}</p> : null}
    </div>
  );
}

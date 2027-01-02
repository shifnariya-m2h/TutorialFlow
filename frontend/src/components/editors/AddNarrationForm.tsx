import { useState, type FormEvent } from "react";
import { addNarration } from "../../lib/api";
import { errorMessage, formatTimeInput, parseTimeInput } from "../../lib/format";
import { useToast } from "../Toast";

interface Props {
  tutorialId: string;
  /** Recording length (ms). */
  durationMs: number;
  /** Current position of the recording player (ms). */
  playhead?: () => number;
  /** Why adding is not possible right now. */
  blocked?: string | null;
  /** Jump the recording to this time (ms). */
  onSeek?: (t: number) => void;
  /** Called after the line was added (reload the script). */
  onAdded: () => void;
  onClose: () => void;
}

/** Adds a spoken line that has no step: it plays at the chosen moment and shows its subtitle when set. */
export function AddNarrationForm({ tutorialId, durationMs, playhead, blocked, onSeek, onAdded, onClose }: Props) {
  const notify = useToast();
  const [time, setTime] = useState(() => formatTimeInput(Math.min(playhead?.() ?? 0, durationMs)));
  const [subtitle, setSubtitle] = useState("");
  const [narration, setNarration] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = parseTimeInput(time);
  const timeError =
    time.trim() && (t === null || t > durationMs) ? `Enter a time between 00:00 and ${formatTimeInput(durationMs)}.` : null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (t === null || timeError || !narration.trim() || saving || blocked) return;
    setSaving(true);
    setError(null);
    try {
      await addNarration(tutorialId, { t, subtitle: subtitle.trim(), narration: narration.trim() });
      notify("Narration added to the script.");
      onAdded();
      onClose();
    } catch (err) {
      setError(errorMessage(err, "Could not add the narration"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="add-step-form" onSubmit={(event) => void onSubmit(event)}>
      <strong>Narration line (no step)</strong>
      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}
      <label className="field">
        Time in the recording
        <div className="inline-field">
          <input
            className="time-input"
            value={time}
            onChange={(event) => setTime(event.target.value)}
            onBlur={() => (t !== null && !timeError ? onSeek?.(t) : undefined)}
            placeholder="mm:ss"
            aria-invalid={Boolean(timeError)}
            autoFocus
          />
          {playhead ? (
            <button type="button" className="small" onClick={() => setTime(formatTimeInput(Math.min(playhead(), durationMs)))}>
              Use video position
            </button>
          ) : null}
        </div>
        <span className="hint">{timeError ?? "The voice says this line at this point in the recording."}</span>
      </label>
      <label className="field">
        Subtitle (optional)
        <input
          value={subtitle}
          maxLength={120}
          onChange={(event) => setSubtitle(event.target.value)}
          placeholder="Shown on screen. Leave empty for none."
        />
      </label>
      <label className="field">
        Narration
        <textarea
          rows={2}
          maxLength={1200}
          value={narration}
          onChange={(event) => setNarration(event.target.value)}
          placeholder="What the voice should say"
        />
      </label>
      <div className="add-step-actions">
        {blocked ? <span className="note small grow">{blocked}</span> : <span className="grow" />}
        <button type="button" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button
          type="submit"
          className="primary"
          disabled={saving || Boolean(blocked) || t === null || Boolean(timeError) || !narration.trim()}
        >
          {saving ? "Adding…" : "Add narration"}
        </button>
      </div>
    </form>
  );
}

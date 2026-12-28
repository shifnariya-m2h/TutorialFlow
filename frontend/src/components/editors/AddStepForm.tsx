import { useState, type FormEvent } from "react";
import { addStep } from "../../lib/api";
import { errorMessage, formatDuration } from "../../lib/format";
import { useToast } from "../Toast";

interface Props {
  tutorialId: string;
  /** Recording length (ms). */
  durationMs: number;
  /** Current position of the recording player (ms). */
  playhead: () => number;
  /** Why adding is not possible right now (running task, unsaved edits). */
  blocked: string | null;
  /** Called when the form opens, e.g. to show the recording so its position can be used. */
  onOpen?: () => void;
  /** Jump the recording to this time (ms). */
  onSeek?: (t: number) => void;
  onAdded: (scriptUpdated: boolean) => void;
}

function formatTime(ms: number) {
  return `${formatDuration(ms)}.${Math.floor((ms % 1000) / 100)}`;
}

/** "1:23", "01:23.4" or "83.4" (seconds) to ms; null if it is not a time. */
function parseTime(value: string) {
  const match = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(value);
  if (!match) return null;
  const minutes = Number(match[1] ?? 0);
  const seconds = Number(match[2]);
  if (match[1] !== undefined && seconds >= 60) return null;
  return Math.round((minutes * 60 + seconds) * 1000);
}

/** Adds a step (and its script line) at a chosen time in the recording. */
export function AddStepForm({ tutorialId, durationMs, playhead, blocked, onOpen, onSeek, onAdded }: Props) {
  const position = () => formatTime(Math.min(playhead(), durationMs));
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const [time, setTime] = useState("");
  const [title, setTitle] = useState("");
  const [narration, setNarration] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = parseTime(time);
  const timeError =
    time.trim() && (t === null || t > durationMs) ? `Enter a time between 00:00 and ${formatTime(durationMs)}.` : null;

  function show() {
    setTime(position());
    setTitle("");
    setNarration("");
    setError(null);
    setOpen(true);
    onOpen?.();
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (t === null || timeError || !title.trim() || saving || blocked) return;
    setSaving(true);
    setError(null);
    try {
      const result = await addStep(tutorialId, { t, title: title.trim(), narration: narration.trim() });
      notify(
        result.scriptUpdated
          ? "Step added. Its line is in the script."
          : "Step added. Click Rewrite Script to add it to the script.",
      );
      setOpen(false);
      onAdded(result.scriptUpdated);
    } catch (err) {
      setError(errorMessage(err, "Could not add the step"));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <div className="add-step">
        <button type="button" className="ghost small" onClick={show} disabled={Boolean(blocked)} title={blocked ?? undefined}>
          + Add step
        </button>
        {blocked ? <span className="note small">{blocked}</span> : null}
      </div>
    );
  }

  return (
    <form className="add-step-form" onSubmit={(event) => void onSubmit(event)}>
      <strong>New step</strong>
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
          <button type="button" className="small" onClick={() => setTime(position())}>
            Use video position
          </button>
        </div>
        <span className="hint">{timeError ?? "Pause the recording where the step starts, or type a time."}</span>
      </label>
      <label className="field">
        Title (shown as the subtitle)
        <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} placeholder="Open the Reports page" />
      </label>
      <label className="field">
        Narration
        <textarea
          rows={2}
          maxLength={1200}
          value={narration}
          onChange={(event) => setNarration(event.target.value)}
          placeholder="Optional. Leave empty to have a line written from the title."
        />
      </label>
      <div className="add-step-actions">
        {blocked ? <span className="note small grow">{blocked}</span> : <span className="grow" />}
        <button type="button" onClick={() => setOpen(false)} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={saving || Boolean(blocked) || t === null || Boolean(timeError) || !title.trim()}>
          {saving ? "Adding…" : "Add Step"}
        </button>
      </div>
    </form>
  );
}

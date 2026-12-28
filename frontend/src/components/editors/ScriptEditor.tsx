import { useEffect, useState } from "react";
import { saveScript } from "../../lib/api";
import { errorMessage, formatDuration } from "../../lib/format";
import type { Script, ScriptSegment } from "../../types";

interface Props {
  tutorialId: string;
  script: Script;
  outdated: boolean;
  disabled: boolean;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

function label(segment: ScriptSegment, stepNumber: number) {
  if (segment.kind === "intro") return "Introduction";
  if (segment.kind === "outro") return "Closing";
  return `Step ${stepNumber}`;
}

/** Edit narration (spoken) and subtitles (on screen). */
export function ScriptEditor({ tutorialId, script, outdated, disabled, onSaved, onDirtyChange }: Props) {
  const [segments, setSegments] = useState<ScriptSegment[]>(script.segments);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSegments(script.segments);
    setDirty(false);
  }, [script]);

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  function update(segmentId: string, patch: Partial<ScriptSegment>) {
    setSegments((current) => current.map((segment) => (segment.id === segmentId ? { ...segment, ...patch } : segment)));
    setDirty(true);
  }

  function remove(segmentId: string) {
    setSegments((current) => current.filter((segment) => segment.id !== segmentId));
    setDirty(true);
  }

  async function onSave() {
    setSaving(true);
    setError(null);
    try {
      await saveScript(tutorialId, segments.map(({ id, subtitle, narration }) => ({ id, subtitle, narration })));
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Could not save the script"));
    } finally {
      setSaving(false);
    }
  }

  let stepNumber = 0;

  return (
    <div>
      <p className="note small">
        Written by {script.provider}. Narration is spoken; the subtitle is shown on screen. Only changed lines get a new
        voice recording.
      </p>
      {outdated ? (
        <p className="banner warn">The steps changed after this script was written. Click Rewrite Script to update it.</p>
      ) : null}
      {error ? <p className="banner error">{error}</p> : null}
      <div className="segment-list">
        {segments.map((segment) => {
          if (segment.kind === "step") stepNumber += 1;
          return (
            <div key={segment.id} className="segment">
              <div className="segment-head">
                <strong>{label(segment, stepNumber)}</strong>
                <span className="time">{formatDuration(segment.t)}</span>
                <button className="linkish danger-text" onClick={() => remove(segment.id)} disabled={disabled}>
                  Remove
                </button>
              </div>
              <label className="field">
                Subtitle
                <input
                  value={segment.subtitle}
                  onChange={(event) => update(segment.id, { subtitle: event.target.value })}
                  disabled={disabled}
                />
              </label>
              <label className="field">
                Narration
                <textarea
                  rows={2}
                  value={segment.narration}
                  onChange={(event) => update(segment.id, { narration: event.target.value })}
                  disabled={disabled}
                />
              </label>
            </div>
          );
        })}
      </div>
      {dirty ? (
        <div className="controls end">
          <button
            onClick={() => {
              setSegments(script.segments);
              setDirty(false);
            }}
            disabled={saving}
          >
            Undo
          </button>
          <button className="primary" onClick={() => void onSave()} disabled={disabled || saving}>
            {saving ? "Saving…" : "Save Script"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

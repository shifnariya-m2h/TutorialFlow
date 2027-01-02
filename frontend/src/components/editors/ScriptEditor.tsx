import { useEffect, useState, type ReactNode } from "react";
import { renumberStepSubtitles } from "../../../../shared/pipelineTypes";
import { useSaveShortcut } from "../../hooks/useSaveShortcut";
import { saveScript } from "../../lib/api";
import { errorMessage, formatDuration } from "../../lib/format";
import type { Script, ScriptSegment } from "../../types";
import { AddNarrationForm } from "./AddNarrationForm";
import { Icon } from "../Icon";
import { useToast } from "../Toast";

interface Props {
  tutorialId: string;
  script: Script;
  outdated: boolean;
  disabled: boolean;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Recording length (ms), used to place an added narration line. */
  durationMs?: number;
  /** Current position of the recording player (ms). */
  playhead?: () => number;
  /** Jump the preview to this recording time (ms). */
  onSeek?: (t: number) => void;
  /** Extra toolbar actions, e.g. Rewrite Script. */
  actions?: ReactNode;
  /** Shown under the lines, e.g. the Add step form. */
  footer?: ReactNode;
}

function label(segment: ScriptSegment, stepNumber: number) {
  if (segment.kind === "intro") return "Introduction";
  if (segment.kind === "outro") return "Closing";
  if (segment.kind === "note") return "Narration";
  return `Step ${stepNumber}`;
}

/** Edit narration (spoken) and subtitles (on screen). */
export function ScriptEditor({
  tutorialId,
  script,
  outdated,
  disabled,
  durationMs,
  playhead,
  onSaved,
  onDirtyChange,
  onSeek,
  actions,
  footer,
}: Props) {
  const notify = useToast();
  const [segments, setSegments] = useState<ScriptSegment[]>(script.segments);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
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
    setSegments((current) => renumberStepSubtitles(current.filter((segment) => segment.id !== segmentId)));
    setDirty(true);
  }

  async function onSave() {
    if (saving || disabled) return;
    setSaving(true);
    setError(null);
    try {
      await saveScript(tutorialId, segments.map(({ id, subtitle, narration }) => ({ id, subtitle, narration })));
      notify("Script saved");
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Could not save the script"));
    } finally {
      setSaving(false);
    }
  }

  useSaveShortcut(dirty, () => void onSave());

  let stepNumber = 0;

  return (
    <div>
      <div className="editor-toolbar">
        <p className="note small grow">
          Written by {script.provider}. <strong>Narration</strong> is spoken; the <strong>subtitle</strong> is shown on
          screen.
        </p>
        <div className="editor-toolbar-actions">
          {durationMs !== undefined ? (
            <button
              type="button"
              className="ghost small"
              onClick={() => setAdding(true)}
              disabled={disabled || dirty || adding}
              title={dirty ? "Save or discard your script changes first." : "Add a spoken line that has no step"}
            >
              <Icon name="plus" />
              Add narration
            </button>
          ) : null}
          {actions}
        </div>
      </div>
      {adding && durationMs !== undefined ? (
        <AddNarrationForm
          tutorialId={tutorialId}
          durationMs={durationMs}
          playhead={playhead}
          blocked={dirty ? "Save or discard your script changes first." : null}
          onSeek={onSeek}
          onAdded={onSaved}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {outdated ? (
        <p className="banner warn">The steps changed after this script was written. Click Rewrite Script to update it.</p>
      ) : null}
      {error ? (
        <p className="banner error" role="alert">
          {error} Your changes are still here; try saving again.
        </p>
      ) : null}
      <div className="segment-list">
        {segments.map((segment) => {
          if (segment.kind === "step") stepNumber += 1;
          const title = label(segment, stepNumber);
          return (
            <div key={segment.id} className="segment">
              <div className="segment-head">
                <strong>{title}</strong>
                {onSeek ? (
                  <button
                    type="button"
                    className="time-chip"
                    onClick={() => onSeek(segment.t)}
                    title="Show this moment in the recording"
                    aria-label={`${title}: show ${formatDuration(segment.t)} in the recording`}
                  >
                    ▶ {formatDuration(segment.t)}
                  </button>
                ) : (
                  <span className="time">{formatDuration(segment.t)}</span>
                )}
                <button
                  type="button"
                  className="linkish danger-text"
                  onClick={() => remove(segment.id)}
                  disabled={disabled}
                  aria-label={`Remove ${title}`}
                >
                  Remove
                </button>
              </div>
              <label className="field">
                Subtitle
                <input
                  value={segment.subtitle}
                  onChange={(event) => update(segment.id, { subtitle: event.target.value })}
                  disabled={disabled}
                  placeholder={segment.kind === "outro" ? "No subtitle" : ""}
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
      {footer}
      {dirty ? (
        <div className="save-bar">
          <span className="unsaved">Unsaved changes</span>
          <button
            type="button"
            onClick={() => {
              setSegments(script.segments);
              setDirty(false);
            }}
            disabled={saving}
          >
            Discard
          </button>
          <button type="button" className="primary" onClick={() => void onSave()} disabled={disabled || saving} title="Ctrl+S">
            {saving ? "Saving…" : "Save Script"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

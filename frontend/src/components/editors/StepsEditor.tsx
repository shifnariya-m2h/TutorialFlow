import { useEffect, useState, type ReactNode } from "react";
import { useSaveShortcut } from "../../hooks/useSaveShortcut";
import { saveSteps } from "../../lib/api";
import { errorMessage, formatDuration } from "../../lib/format";
import type { Analysis, Step } from "../../types";
import { useToast } from "../Toast";

interface Props {
  tutorialId: string;
  analysis: Analysis;
  disabled: boolean;
  /** Why saving is not possible right now (saving steps also updates the script). */
  saveBlocked?: string | null;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Jump the preview to this recording time (ms). */
  onSeek?: (t: number) => void;
  /** Shown under the list, e.g. the Add step form. */
  footer?: ReactNode;
}

/** Rename, confirm or remove detected steps. Saving renumbers and renames the step subtitles in the script. */
export function StepsEditor({ tutorialId, analysis, disabled, saveBlocked, onSaved, onDirtyChange, onSeek, footer }: Props) {
  const notify = useToast();
  const [steps, setSteps] = useState<Step[]>(analysis.steps);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSteps(analysis.steps);
    setDirty(false);
  }, [analysis]);

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  function update(stepId: string, patch: Partial<Step>) {
    setSteps((current) => current.map((step) => (step.id === stepId ? { ...step, ...patch } : step)));
    setDirty(true);
  }

  function remove(stepId: string) {
    setSteps((current) => current.filter((step) => step.id !== stepId));
    setDirty(true);
  }

  async function onSave() {
    if (saving || disabled || saveBlocked || !steps.length) return;
    setSaving(true);
    setError(null);
    try {
      await saveSteps(tutorialId, steps.map(({ id, title, uncertain }) => ({ id, title, uncertain })));
      notify("Steps saved. The step subtitles in the script are updated.");
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Could not save the steps"));
    } finally {
      setSaving(false);
    }
  }

  useSaveShortcut(dirty, () => void onSave());

  const uncertain = steps.filter((step) => step.uncertain).length;

  return (
    <div>
      <p className="note small" style={{ marginTop: 0, marginBottom: "0.75rem" }}>
        Detected from your clicks and page changes. Saving updates the step numbers and titles in the script
        subtitles and keeps your narration. Add step puts a new step and script line at a time you choose. Rewrite
        Script writes all lines again from these steps.
      </p>
      {uncertain ? (
        <p className="banner warn">
          {uncertain} step{uncertain > 1 ? "s are" : " is"} uncertain (highlighted). Fix the title and click Looks
          right, or remove it.
        </p>
      ) : null}
      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}
      <ol className="step-list">
        {steps.map((step, i) => (
          <li key={step.id} className={step.uncertain ? "uncertain" : ""}>
            <span className="step-index">{i + 1}</span>
            {onSeek ? (
              <button
                type="button"
                className="time-chip"
                onClick={() => onSeek(step.t)}
                title="Show this moment in the recording"
                aria-label={`Step ${i + 1}: show ${formatDuration(step.t)} in the recording`}
              >
                ▶ {formatDuration(step.t)}
              </button>
            ) : (
              <span className="time">{formatDuration(step.t)}</span>
            )}
            <input
              value={step.title}
              onChange={(event) => update(step.id, { title: event.target.value })}
              aria-label={`Step ${i + 1} title`}
              disabled={disabled}
            />
            {step.uncertain ? (
              <button type="button" className="small" onClick={() => update(step.id, { uncertain: false })} disabled={disabled}>
                Looks right
              </button>
            ) : null}
            <button
              type="button"
              className="linkish danger-text"
              onClick={() => remove(step.id)}
              disabled={disabled}
              aria-label={`Remove step ${i + 1}`}
            >
              Remove
            </button>
          </li>
        ))}
      </ol>
      {footer}
      {dirty ? (
        <div className="save-bar">
          <span className="unsaved">{!steps.length ? "Keep at least one step" : saveBlocked || "Unsaved changes"}</span>
          <button
            type="button"
            onClick={() => {
              setSteps(analysis.steps);
              setDirty(false);
            }}
            disabled={saving}
          >
            Discard
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => void onSave()}
            disabled={disabled || saving || Boolean(saveBlocked) || !steps.length}
            title="Ctrl+S"
          >
            {saving ? "Saving…" : "Save Steps"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

import { useEffect, useState } from "react";
import { saveSteps } from "../../lib/api";
import { errorMessage, formatDuration } from "../../lib/format";
import type { Analysis, Step } from "../../types";

interface Props {
  tutorialId: string;
  analysis: Analysis;
  disabled: boolean;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/** Rename, confirm or remove detected steps. Saved steps are used by Rewrite Script. */
export function StepsEditor({ tutorialId, analysis, disabled, onSaved, onDirtyChange }: Props) {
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
    setSaving(true);
    setError(null);
    try {
      await saveSteps(tutorialId, steps.map(({ id, title, uncertain }) => ({ id, title, uncertain })));
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Could not save the steps"));
    } finally {
      setSaving(false);
    }
  }

  const uncertain = steps.filter((step) => step.uncertain).length;

  return (
    <div>
      <p className="note small">
        Detected from your clicks and page changes. After saving, click Rewrite Script to write new lines from these
        steps (this replaces your script edits).
      </p>
      {uncertain ? (
        <p className="banner warn">
          {uncertain} step{uncertain > 1 ? "s are" : " is"} uncertain. Check the title or remove it.
        </p>
      ) : null}
      {error ? <p className="banner error">{error}</p> : null}
      <ol className="step-list">
        {steps.map((step, i) => (
          <li key={step.id} className={step.uncertain ? "uncertain" : ""}>
            <span className="step-index">{i + 1}</span>
            <span className="time">{formatDuration(step.t)}</span>
            <input
              value={step.title}
              onChange={(event) => update(step.id, { title: event.target.value })}
              aria-label={`Step ${i + 1} title`}
              disabled={disabled}
            />
            {step.uncertain ? (
              <button onClick={() => update(step.id, { uncertain: false })} disabled={disabled}>
                Looks right
              </button>
            ) : null}
            <button className="linkish danger-text" onClick={() => remove(step.id)} disabled={disabled}>
              Remove
            </button>
          </li>
        ))}
      </ol>
      {dirty ? (
        <div className="controls end">
          <button
            onClick={() => {
              setSteps(analysis.steps);
              setDirty(false);
            }}
            disabled={saving}
          >
            Undo
          </button>
          <button className="primary" onClick={() => void onSave()} disabled={disabled || saving || !steps.length}>
            {saving ? "Saving…" : "Save Steps"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

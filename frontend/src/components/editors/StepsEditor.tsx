import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { useSaveShortcut } from "../../hooks/useSaveShortcut";
import { duplicateStep, regenerateStepLine, saveSteps, splitStep } from "../../lib/api";
import { errorMessage, formatDuration, formatTimeInput, parseTimeInput } from "../../lib/format";
import type { Analysis, Step, StepKind } from "../../types";
import { Icon } from "../Icon";
import { Segmented } from "../Segmented";
import { useToast } from "../Toast";

/** Short label for the kind of action a step contains. */
const KIND_LABELS: Record<StepKind, string> = {
  click: "Click",
  fill: "Input",
  page: "Navigate",
  custom: "Custom",
};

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

type Layout = "list" | "bubble";

/**
 * Edit the steps found in the recording: rename, retime, reorder, duplicate, split, remove, and rewrite the
 * script line of a single step. Saving renumbers and renames the step subtitles in the script.
 */
export function StepsEditor({ tutorialId, analysis, disabled, saveBlocked, onSaved, onDirtyChange, onSeek, footer }: Props) {
  const notify = useToast();
  const [steps, setSteps] = useState<Step[]>(analysis.steps);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [layout, setLayout] = useState<Layout>("list");
  const [splitting, setSplitting] = useState<{ stepId: string; value: string } | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  useEffect(() => {
    setSteps(analysis.steps);
    setTimes(Object.fromEntries(analysis.steps.map((step) => [step.id, formatTimeInput(step.t)])));
    setDirty(false);
    setSplitting(null);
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

  /** Commits a typed time; reverts the field when it is not a time inside the recording. */
  function commitTime(step: Step) {
    const draft = times[step.id] ?? formatTimeInput(step.t);
    const parsed = parseTimeInput(draft);
    if (parsed === null || parsed > analysis.durationMs) {
      setTimes((current) => ({ ...current, [step.id]: formatTimeInput(step.t) }));
      return;
    }
    if (parsed !== step.t) update(step.id, { t: parsed });
    setTimes((current) => ({ ...current, [step.id]: formatTimeInput(parsed) }));
  }

  async function onSave() {
    if (saving || disabled || saveBlocked || !steps.length) return;
    setSaving(true);
    setError(null);
    try {
      await saveSteps(
        tutorialId,
        steps.map(({ id, title, uncertain, t }) => ({ id, title, uncertain, t })),
      );
      notify("Steps saved. The step subtitles in the script are updated.");
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Could not save the steps"));
    } finally {
      setSaving(false);
    }
  }

  useSaveShortcut(dirty, () => void onSave());

  /** Duplicate, split and regenerate save at once on the server, so local edits have to be saved first. */
  async function runAction(action: () => Promise<unknown>, done: string, name: string) {
    if (dirty) {
      setError("Save or discard your step changes first.");
      return;
    }
    setWorking(true);
    setError(null);
    try {
      await action();
      notify(done);
      setSplitting(null);
      onSaved();
    } catch (err) {
      setError(errorMessage(err, `Could not ${name}`));
    } finally {
      setWorking(false);
    }
  }

  function startDrag(event: DragEvent, index: number) {
    setDragIndex(index);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", String(index));
  }

  function dragOver(event: DragEvent, index: number) {
    if (dragIndex === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setOverIndex(index);
  }

  /** Moving a card swaps the steps into each other's time slots. */
  function drop(event: DragEvent, index: number) {
    event.preventDefault();
    const from = dragIndex;
    setDragIndex(null);
    setOverIndex(null);
    if (from === null || from === index) return;
    const slots = steps.map((step) => step.t);
    const next = [...steps];
    const [moved] = next.splice(from, 1);
    next.splice(index, 0, moved);
    const retimed = next.map((step, position) => ({ ...step, t: slots[position] ?? step.t }));
    setSteps(retimed);
    setTimes(Object.fromEntries(retimed.map((step) => [step.id, formatTimeInput(step.t)])));
    setDirty(true);
  }

  const uncertain = steps.filter((step) => step.uncertain).length;
  const disabledActions = disabled || working || saving;

  return (
    <div>
      <div className="editor-toolbar">
        <p className="note small grow">
          Detected from your clicks and page changes. Saving updates the step numbers and titles in the script
          subtitles and keeps your narration. Drag the handle to reorder steps: they swap their times.
        </p>
        <Segmented
          label="Step layout"
          value={layout}
          onChange={setLayout}
          disabled={disabledActions}
          options={[
            { value: "list", label: "List" },
            { value: "bubble", label: "Bubble" },
          ]}
        />
      </div>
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
      <ol className={`step-list ${layout === "bubble" ? "bubble" : ""}`}>
        {steps.map((step, i) => (
          <li
            key={step.id}
            className={[
              step.uncertain ? "uncertain" : "",
              dragIndex === i ? "dragging" : "",
              overIndex === i && dragIndex !== null && dragIndex !== i ? "drop-target" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            onDragOver={(event) => dragOver(event, i)}
            onDrop={(event) => drop(event, i)}
          >
            <div className="step-head">
              <span
                className="step-drag"
                role="button"
                tabIndex={-1}
                draggable={!disabledActions}
                onDragStart={(event) => startDrag(event, i)}
                onDragEnd={() => {
                  setDragIndex(null);
                  setOverIndex(null);
                }}
                title="Drag to reorder"
                aria-label={`Reorder step ${i + 1}`}
              >
                <Icon name="more" className="step-grip" />
              </span>
              <span className="step-index">{i + 1}</span>
              <span className="kind-chip">{KIND_LABELS[step.kind] ?? "Step"}</span>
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
              <span className="step-head-fill" />
              <button
                type="button"
                className="linkish"
                onClick={() => void runAction(() => duplicateStep(tutorialId, step.id), "Step duplicated. Edit its title and time.", "duplicate the step")}
                disabled={disabledActions}
                title="Copy this step right after itself"
              >
                Duplicate
              </button>
              <button
                type="button"
                className="linkish"
                onClick={() =>
                  setSplitting({
                    stepId: step.id,
                    value: formatTimeInput(Math.round((step.t + step.endT) / 2)),
                  })
                }
                disabled={disabledActions || step.endT <= step.t + 500}
                title={step.endT <= step.t + 500 ? "This step is too short to split" : "Split this step in two"}
              >
                Split
              </button>
              <button
                type="button"
                className="linkish"
                onClick={() => void runAction(() => regenerateStepLine(tutorialId, step.id), "Line rewritten. Check the Script tab.", "rewrite the line")}
                disabled={disabledActions}
                title="Write this step's script line again"
              >
                Regenerate
              </button>
              <button
                type="button"
                className="linkish danger-text"
                onClick={() => remove(step.id)}
                disabled={disabled}
                aria-label={`Remove step ${i + 1}`}
              >
                Remove
              </button>
            </div>

            <div className="step-fields">
              <label className="field step-title-field">
                Step title
                <input
                  value={step.title}
                  onChange={(event) => update(step.id, { title: event.target.value })}
                  aria-label={`Step ${i + 1} title`}
                  disabled={disabled}
                />
              </label>
              <label className="field step-time-field">
                Timestamp
                <input
                  className="time-input"
                  value={times[step.id] ?? formatTimeInput(step.t)}
                  onChange={(event) => setTimes((current) => ({ ...current, [step.id]: event.target.value }))}
                  onBlur={() => commitTime(step)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitTime(step);
                    }
                  }}
                  aria-label={`Step ${i + 1} time`}
                  aria-invalid={parseTimeInput(times[step.id] ?? formatTimeInput(step.t)) === null}
                  disabled={disabled}
                />
              </label>
            </div>

            {step.uncertain ? (
              <div className="step-extra">
                <button type="button" className="small" onClick={() => update(step.id, { uncertain: false })} disabled={disabled}>
                  Looks right
                </button>
              </div>
            ) : null}

            {splitting?.stepId === step.id ? (
              <form
                className="split-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const at = parseTimeInput(splitting.value);
                  if (at === null || at <= step.t || at >= step.endT) {
                    setError(`Pick a time between ${formatDuration(step.t)} and ${formatDuration(step.endT)}.`);
                    return;
                  }
                  void runAction(
                    () => splitStep(tutorialId, step.id, at),
                    "Step split into two. Adjust both titles.",
                    "split the step",
                  );
                }}
              >
                <label className="field">
                  Split at
                  <div className="inline-field">
                    <input
                      className="time-input"
                      value={splitting.value}
                      onChange={(event) => setSplitting({ stepId: step.id, value: event.target.value })}
                      placeholder="mm:ss"
                      autoFocus
                    />
                    <button
                      type="button"
                      className="small"
                      onClick={() => setSplitting({ stepId: step.id, value: formatTimeInput(Math.round((step.t + step.endT) / 2)) })}
                    >
                      Middle
                    </button>
                  </div>
                  <span className="hint">
                    Between {formatDuration(step.t)} and {formatDuration(step.endT)}.
                  </span>
                </label>
                <div className="add-step-actions">
                  <span className="grow" />
                  <button type="button" onClick={() => setSplitting(null)} disabled={working}>
                    Cancel
                  </button>
                  <button type="submit" className="primary" disabled={working || dirty}>
                    {working ? "Splitting…" : "Split step"}
                  </button>
                </div>
              </form>
            ) : null}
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
              setTimes(Object.fromEntries(analysis.steps.map((step) => [step.id, formatTimeInput(step.t)])));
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

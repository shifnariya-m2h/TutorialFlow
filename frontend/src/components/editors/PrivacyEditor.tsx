import { useEffect, useState } from "react";
import { useSaveShortcut } from "../../hooks/useSaveShortcut";
import { savePrivacy } from "../../lib/api";
import { errorMessage } from "../../lib/format";
import type { PrivacyKind, PrivacyView } from "../../types";
import { useToast } from "../Toast";

interface Props {
  tutorialId: string;
  privacy: PrivacyView;
  /** Steps exist (Generate Script has run at least once). */
  analysed: boolean;
  disabled: boolean;
  /** Why saving is not possible right now (saving can update the script). */
  saveBlocked?: string | null;
  onSaved: (view: PrivacyView) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

type Row = { id?: string; text: string; kind: PrivacyKind; hidden: boolean; source: "auto" | "user"; count: number };

const GROUPS: { kind: PrivacyKind; label: string }[] = [
  { kind: "name", label: "Names" },
  { kind: "email", label: "Emails" },
  { kind: "phone", label: "Phone numbers" },
  { kind: "id", label: "ID numbers" },
  { kind: "other", label: "Other" },
];

const rowsFrom = (view: PrivacyView): Row[] =>
  view.items.map(({ id, text, kind, hidden, source, count }) => ({ id, text, kind, hidden, source, count }));

/** Hide personal details: on/off, the list found in the recording, and words the user adds. */
export function PrivacyEditor({ tutorialId, privacy, analysed, disabled, saveBlocked, onSaved, onDirtyChange }: Props) {
  const notify = useToast();
  const [rows, setRows] = useState<Row[]>(() => rowsFrom(privacy));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newText, setNewText] = useState("");
  const [newKind, setNewKind] = useState<PrivacyKind>("name");

  useEffect(() => {
    setRows(rowsFrom(privacy));
    setDirty(false);
  }, [privacy]);

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  function update(index: number, patch: Partial<Row>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    setDirty(true);
  }

  function add() {
    const text = newText.replace(/\s+/g, " ").trim();
    if (text.length < 2) return;
    if (rows.some((row) => row.text.toLowerCase() === text.toLowerCase())) {
      setError(`"${text}" is already in the list.`);
      return;
    }
    setRows((current) => [...current, { text, kind: newKind, hidden: true, source: "user", count: -1 }]);
    setNewText("");
    setError(null);
    setDirty(true);
  }

  async function save(enabled: boolean, message: string) {
    if (saving || disabled || saveBlocked) return;
    setSaving(true);
    setError(null);
    try {
      const view = await savePrivacy(
        tutorialId,
        enabled,
        rows.map(({ id, text, kind, hidden }) => ({ id, text, kind, hidden })),
      );
      notify(message);
      onSaved(view);
    } catch (err) {
      setError(errorMessage(err, "Could not save the privacy settings"));
    } finally {
      setSaving(false);
    }
  }

  useSaveShortcut(dirty, () => void save(privacy.enabled, "Saved. Click Update Video to apply it."));

  const hiddenCount = rows.filter((row) => row.hidden).length;

  return (
    <div className={privacy.enabled ? "" : "privacy-off"}>
      <label className="privacy-switch">
        <input
          type="checkbox"
          role="switch"
          checked={privacy.enabled}
          disabled={disabled || saving || Boolean(saveBlocked)}
          onChange={(event) =>
            void save(
              event.target.checked,
              event.target.checked
                ? "Personal details will be hidden. Click Update Video to apply it."
                : "Personal details will be shown. Click Update Video to apply it.",
            )
          }
        />
        <span className="privacy-switch-track" aria-hidden="true" />
        <span>
          <strong>Hide personal details</strong>
          <span className="hint">
            Blurs names, emails, phone numbers and ID numbers in the video, and replaces them in the script with words
            like “the person”.
          </span>
        </span>
      </label>
      {saveBlocked ? <p className="note small">{saveBlocked}</p> : null}

      {!analysed ? (
        <p className="note">Personal details are found when you click Generate Script.</p>
      ) : !privacy.scanned ? (
        <p className="banner warn">
          This recording was analysed before privacy scanning was added. Use More → Start over to scan it.
        </p>
      ) : (
        <p className="note small" style={{ marginBottom: "0.75rem" }}>
          Found in your recording. Untick anything that is not personal. Blurred areas show on the Recording tab.
          {!privacy.enabled ? " Hiding is off, so nothing is blurred." : ""}
        </p>
      )}

      {error ? (
        <p className="banner error" role="alert">
          {error}
        </p>
      ) : null}

      {analysed && privacy.scanned && !rows.length ? <p className="note">No personal details were found.</p> : null}

      {GROUPS.map((group) => {
        const items = rows.map((row, index) => ({ row, index })).filter(({ row }) => row.kind === group.kind);
        if (!items.length) return null;
        return (
          <div key={group.kind} className="privacy-group">
            <h3>
              {group.label} <span className="tab-count">{items.length}</span>
            </h3>
            <ul className="privacy-list">
              {items.map(({ row, index }) => (
                <li key={row.id ?? `new-${index}`} className={row.hidden ? "" : "shown"}>
                  <label>
                    <input
                      type="checkbox"
                      checked={row.hidden}
                      onChange={(event) => update(index, { hidden: event.target.checked })}
                      disabled={disabled}
                      aria-label={`Hide ${row.text}`}
                    />
                    <span className="privacy-text">{row.text}</span>
                  </label>
                  <span className="muted small">
                    {row.count < 0
                      ? "new"
                      : row.count === 0
                        ? "not seen on screen"
                        : `on screen ${row.count}×`}
                    {row.source === "user" ? " · added by you" : ""}
                  </span>
                  {row.source === "user" ? (
                    <button
                      type="button"
                      className="linkish danger-text"
                      onClick={() => {
                        setRows((current) => current.filter((_, i) => i !== index));
                        setDirty(true);
                      }}
                      disabled={disabled}
                      aria-label={`Remove ${row.text}`}
                    >
                      Remove
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <form
        className="privacy-add"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          value={newText}
          onChange={(event) => setNewText(event.target.value)}
          placeholder="Add a name or word to hide"
          aria-label="Name or word to hide"
          disabled={disabled}
          maxLength={120}
        />
        <select value={newKind} onChange={(event) => setNewKind(event.target.value as PrivacyKind)} disabled={disabled} aria-label="Kind">
          {GROUPS.map((group) => (
            <option key={group.kind} value={group.kind}>
              {group.label.replace(/s$/, "")}
            </option>
          ))}
        </select>
        <button type="submit" disabled={disabled || newText.trim().length < 2}>
          Add
        </button>
      </form>

      {dirty ? (
        <div className="save-bar">
          <span className="unsaved">{saveBlocked || `Unsaved changes · ${hiddenCount} hidden`}</span>
          <button
            type="button"
            onClick={() => {
              setRows(rowsFrom(privacy));
              setDirty(false);
            }}
            disabled={saving}
          >
            Discard
          </button>
          <button
            type="button"
            className="primary"
            onClick={() => void save(privacy.enabled, "Saved. Click Update Video to apply it.")}
            disabled={disabled || saving || Boolean(saveBlocked)}
            title="Ctrl+S"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      ) : null}
    </div>
  );
}

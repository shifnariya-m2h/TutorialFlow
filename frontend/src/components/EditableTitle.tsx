import { useEffect, useRef, useState } from "react";

interface Props {
  value: string;
  onSave: (value: string) => Promise<void>;
}

/** Page title that can be renamed in place: Enter saves, Escape cancels. */
export function EditableTitle({ value, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  async function commit() {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === value) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await onSave(trimmed);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="editable-title">
        <input
          ref={inputRef}
          value={draft}
          aria-label="Tutorial name"
          disabled={saving}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === "Enter") void commit();
            if (event.key === "Escape") {
              setDraft(value);
              setEditing(false);
            }
          }}
        />
      </div>
    );
  }

  return (
    <div className="editable-title">
      <h1 title={value}>{value}</h1>
      <button type="button" className="ghost small edit-button" onClick={() => setEditing(true)} aria-label="Rename tutorial">
        ✎ Rename
      </button>
    </div>
  );
}

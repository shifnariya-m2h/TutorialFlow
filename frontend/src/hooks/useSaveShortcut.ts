import { useEffect, useRef } from "react";

/** Ctrl+S / Cmd+S calls `onSave` while `enabled` (instead of the browser's "Save page"). */
export function useSaveShortcut(enabled: boolean, onSave: () => void) {
  const saveRef = useRef(onSave);
  saveRef.current = onSave;

  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}

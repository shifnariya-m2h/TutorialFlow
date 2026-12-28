import { useCallback, useEffect, useState } from "react";
import { getRecorderStatus } from "../lib/api";
import type { RecorderStatus } from "../types";

/** Polls the backend recorder so the UI reflects the separate Chrome window. */
export function useRecorderStatus(intervalMs = 500) {
  const [status, setStatus] = useState<RecorderStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getRecorderStatus());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recorder is unavailable");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, refresh]);

  return { status, setStatus, error, refresh };
}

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
    // Sequential, and paused while the tab is hidden; refreshes as soon as the user comes back.
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (!document.hidden) await refresh();
      if (!stopped) timer = window.setTimeout(tick, intervalMs);
    };
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    void tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs, refresh]);

  return { status, setStatus, error, refresh };
}

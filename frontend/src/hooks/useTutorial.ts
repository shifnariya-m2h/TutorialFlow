import { useCallback, useEffect, useRef, useState } from "react";
import { getTutorial } from "../lib/api";
import type { Tutorial } from "../types";

/**
 * Loads a tutorial and polls it while a background task runs.
 * `onJobDone` fires once when a running task finishes (successfully or not).
 */
export function useTutorial(id: string, onJobDone?: (tutorial: Tutorial) => void) {
  const [tutorial, setTutorial] = useState<Tutorial | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const hadJob = useRef(false);
  const onJobDoneRef = useRef(onJobDone);
  onJobDoneRef.current = onJobDone;
  const currentId = useRef(id);
  currentId.current = id;

  const refresh = useCallback(async () => {
    try {
      const next = await getTutorial(id);
      if (currentId.current !== id) return null;
      setTutorial(next);
      setLoadError(null);
      if (hadJob.current && !next.job) onJobDoneRef.current?.(next);
      hadJob.current = Boolean(next.job);
      return next;
    } catch (err) {
      if (currentId.current === id) setLoadError(err instanceof Error ? err.message : "Could not load tutorial");
      return null;
    }
  }, [id]);

  useEffect(() => {
    hadJob.current = false;
    void refresh();
  }, [refresh]);

  const running = Boolean(tutorial?.job);
  useEffect(() => {
    if (!running) return;
    // Wait for each reply before scheduling the next, so a slow server never gets overlapping requests.
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      await refresh();
      if (!stopped) timer = window.setTimeout(tick, 1000);
    };
    timer = window.setTimeout(tick, 1000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [running, refresh]);

  /** Use after starting a task so polling begins immediately. */
  const track = useCallback((next: Tutorial) => {
    hadJob.current = Boolean(next.job);
    setTutorial(next);
  }, []);

  return { tutorial, loadError, refresh, track };
}

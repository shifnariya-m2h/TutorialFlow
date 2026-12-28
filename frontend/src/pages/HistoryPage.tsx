import { useEffect, useState } from "react";
import { TutorialList } from "../components/TutorialList";
import { deleteTutorial, listTutorials } from "../lib/api";
import type { Tutorial } from "../types";

export function HistoryPage() {
  const [tutorials, setTutorials] = useState<Tutorial[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    try {
      setTutorials(await listTutorials());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load tutorials");
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function onDelete(tutorial: Tutorial) {
    if (!window.confirm(`Delete "${tutorial.name}" with its recording, script, voice and videos?`)) return;
    try {
      await deleteTutorial(tutorial.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete tutorial");
    }
  }

  return (
    <section>
      <h1>Tutorial history</h1>
      {error ? <p className="banner error">{error}</p> : null}
      <div className="panel">
        {tutorials.length === 0 ? (
          <p className="empty">No saved tutorials yet.</p>
        ) : (
          <TutorialList tutorials={tutorials} onDelete={(tutorial) => void onDelete(tutorial)} />
        )}
      </div>
    </section>
  );
}

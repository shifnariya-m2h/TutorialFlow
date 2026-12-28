import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { TutorialList } from "../components/TutorialList";
import { createTutorial, listTutorials } from "../lib/api";
import type { Tutorial } from "../types";

export function DashboardPage() {
  const navigate = useNavigate();
  const [tutorials, setTutorials] = useState<Tutorial[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    listTutorials()
      .then(setTutorials)
      .catch((err: Error) => setError(err.message));
  }, []);

  async function onNewTutorial() {
    setCreating(true);
    setError(null);
    try {
      const tutorial = await createTutorial();
      navigate(`/record/${tutorial.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create tutorial");
    } finally {
      setCreating(false);
    }
  }

  return (
    <section>
      <div className="hero">
        <div>
          <p className="eyebrow">Record · Script · Video</p>
          <h1>Create a tutorial video</h1>
          <p className="lede">
            Record any website in Chrome. AutoTuto finds the steps and writes a script for you to edit, then adds a
            natural voice, a smooth cursor and step subtitles, and exports an MP4.{" "}
            <Link to="/how-it-works">How it works</Link>
          </p>
        </div>
        <button className="primary" onClick={onNewTutorial} disabled={creating}>
          {creating ? "Creating…" : "New Tutorial"}
        </button>
      </div>

      {error ? <p className="banner error">{error}</p> : null}

      <div className="panel">
        <div className="panel-head">
          <h2>Recent tutorials</h2>
          <Link to="/history">View all</Link>
        </div>
        {tutorials.length === 0 ? (
          <p className="empty">No tutorials yet. Click New Tutorial to record your first one.</p>
        ) : (
          <TutorialList tutorials={tutorials.slice(0, 6)} />
        )}
      </div>
    </section>
  );
}

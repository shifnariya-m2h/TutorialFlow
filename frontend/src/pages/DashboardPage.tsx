import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../components/Icon";
import { PageHeader } from "../components/PageHeader";
import { useToast } from "../components/Toast";
import { TutorialList, TutorialListSkeleton } from "../components/TutorialList";
import { useNewTutorial } from "../hooks/useNewTutorial";
import { deleteTutorial, listTutorials } from "../lib/api";
import { errorMessage } from "../lib/format";
import type { Tutorial } from "../types";

type Filter = "all" | "in_progress" | "completed" | "failed";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All statuses" },
  { id: "in_progress", label: "In progress" },
  { id: "completed", label: "Completed" },
  { id: "failed", label: "Failed" },
];

function matchesFilter(tutorial: Tutorial, filter: Filter) {
  if (filter === "completed") return tutorial.status === "completed";
  if (filter === "failed") return tutorial.status === "failed";
  if (filter === "in_progress") return tutorial.status !== "completed" && tutorial.status !== "failed";
  return true;
}

/** Tutorials list: start a new tutorial and find, open, download or delete existing ones. */
export function DashboardPage() {
  const notify = useToast();
  const [tutorials, setTutorials] = useState<Tutorial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    listTutorials()
      .then(setTutorials)
      .catch((err) => setError(errorMessage(err, "Could not load tutorials")));
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (tutorials ?? []).filter(
      (tutorial) => matchesFilter(tutorial, filter) && (!needle || tutorial.name.toLowerCase().includes(needle)),
    );
  }, [tutorials, query, filter]);

  const { start: onNewTutorial, creating } = useNewTutorial(setError);

  async function onDelete(tutorial: Tutorial) {
    if (!window.confirm(`Delete "${tutorial.name}"? Its recording, script, voice and videos are removed permanently.`)) {
      return;
    }
    const before = tutorials;
    setTutorials((current) => current?.filter((item) => item.id !== tutorial.id) ?? null);
    try {
      await deleteTutorial(tutorial.id);
      notify(`Deleted "${tutorial.name}"`);
    } catch (err) {
      setTutorials(before);
      notify(errorMessage(err, "Could not delete the tutorial"), "error");
    }
  }

  const hasAny = Boolean(tutorials?.length);

  return (
    <section>
      <PageHeader
        title="Tutorials"
        description={
          <>
            Record any website. TutorialFlow finds the steps and writes a script for you to edit, then adds a natural
            voice, a smooth cursor and step subtitles. <Link to="/how-it-works">How it works</Link>
          </>
        }
        actions={
          <button className="primary" onClick={() => void onNewTutorial()} disabled={creating}>
            {creating ? <span className="spinner" aria-hidden="true" /> : <Icon name="plus" />}
            New Tutorial
          </button>
        }
      />

      {error ? <p className="banner error">{error}</p> : null}

      <div className="panel">
        {hasAny ? (
          <div className="list-toolbar">
            <input
              type="search"
              placeholder="Search by name"
              aria-label="Search tutorials by name"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <select aria-label="Filter by status" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
              {FILTERS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
            <span className="muted">
              {visible.length} of {tutorials?.length}
            </span>
          </div>
        ) : null}

        {tutorials === null && !error ? (
          <TutorialListSkeleton />
        ) : !hasAny ? (
          <div className="empty-state">
            <h2>No tutorials yet</h2>
            <p>Record a task once. TutorialFlow turns it into a narrated video with a smooth cursor and subtitles.</p>
            <div className="controls">
              <button className="primary" onClick={() => void onNewTutorial()} disabled={creating}>
                Record your first tutorial
              </button>
              <Link className="button" to="/how-it-works">
                How it works
              </Link>
            </div>
          </div>
        ) : visible.length === 0 ? (
          <div className="empty-state">
            <p>No tutorials match your search.</p>
            <div className="controls">
              <button
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Clear filters
              </button>
            </div>
          </div>
        ) : (
          <TutorialList tutorials={visible} onDelete={(tutorial) => void onDelete(tutorial)} />
        )}
      </div>
    </section>
  );
}

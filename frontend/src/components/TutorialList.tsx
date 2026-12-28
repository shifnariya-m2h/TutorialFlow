import { Link } from "react-router-dom";
import { finalVideoUrl } from "../lib/api";
import { formatDate, formatDuration } from "../lib/format";
import { nextRoute } from "../lib/stages";
import { STATUS_LABELS, type Tutorial } from "../types";

interface Props {
  tutorials: Tutorial[];
  onDelete?: (tutorial: Tutorial) => void;
}

export function TutorialList({ tutorials, onDelete }: Props) {
  return (
    <ul className="tutorial-list">
      {tutorials.map((tutorial) => (
        <li key={tutorial.id}>
          <div>
            <strong>{tutorial.name}</strong>
            <span>
              {formatDate(tutorial.createdAt)} · {formatDuration(tutorial.durationMs)} · {tutorial.clickCount} clicks
            </span>
          </div>
          <div className="row-actions">
            <span className={`status status-${tutorial.status}`}>
              {tutorial.job ? `${STATUS_LABELS[tutorial.status]} ${Math.round(tutorial.job.progress * 100)}%` : STATUS_LABELS[tutorial.status]}
            </span>
            <Link to={nextRoute(tutorial)}>{tutorial.status === "draft" ? "Record" : "Open"}</Link>
            {tutorial.stage.hasFinal ? <a href={finalVideoUrl(tutorial, true)}>Download</a> : null}
            {onDelete ? (
              <button className="linkish danger-text" onClick={() => onDelete(tutorial)}>
                Delete
              </button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

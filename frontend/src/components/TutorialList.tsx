import { Link } from "react-router-dom";
import { finalVideoUrl } from "../lib/api";
import { formatDuration, formatRelativeDate } from "../lib/format";
import { nextRoute } from "../lib/stages";
import { nextStepText } from "../lib/status";
import type { Tutorial } from "../types";
import { Menu } from "./Menu";
import { StatusBadge } from "./StatusBadge";

interface Props {
  tutorials: Tutorial[];
  onDelete?: (tutorial: Tutorial) => void;
}

export function TutorialList({ tutorials, onDelete }: Props) {
  return (
    <ul className="tutorial-list">
      {tutorials.map((tutorial) => {
        const ready = tutorial.stage.hasFinal && !tutorial.job;
        const openLabel = tutorial.recordingFile ? "Open" : "Record";
        return (
          <li key={tutorial.id}>
            <div className="grow">
              <Link className="tutorial-name" to={nextRoute(tutorial)}>
                {tutorial.name}
              </Link>
              <span className="tutorial-meta">
                {formatRelativeDate(tutorial.createdAt)} · {formatDuration(tutorial.durationMs)} · {tutorial.clickCount}{" "}
                clicks
              </span>
            </div>
            <span className="tutorial-next">{nextStepText(tutorial)}</span>
            <StatusBadge tutorial={tutorial} />
            <div className="row-actions">
              <Link className="button small" to={nextRoute(tutorial)}>
                {openLabel}
              </Link>
              <Menu label="More" className="small ghost">
                {(close) => (
                  <>
                    {ready ? (
                      <a className="button menu-item" href={finalVideoUrl(tutorial, true)} onClick={close}>
                        Download MP4
                      </a>
                    ) : null}
                    <Link className="button menu-item" to={`/record/${tutorial.id}`}>
                      {tutorial.recordingFile ? "Record again" : "Record"}
                    </Link>
                    {onDelete ? (
                      <>
                        <div className="menu-separator" />
                        <button
                          type="button"
                          className="menu-item danger-text"
                          onClick={() => {
                            close();
                            onDelete(tutorial);
                          }}
                          disabled={Boolean(tutorial.job)}
                        >
                          Delete…
                        </button>
                      </>
                    ) : null}
                  </>
                )}
              </Menu>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function TutorialListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul className="tutorial-list" aria-busy="true" aria-label="Loading tutorials">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i}>
          <div className="grow">
            <div className="skeleton skeleton-line" style={{ width: "45%" }} />
            <div className="skeleton skeleton-line" style={{ width: "28%" }} />
          </div>
          <div className="skeleton skeleton-line" style={{ width: 90 }} />
        </li>
      ))}
    </ul>
  );
}

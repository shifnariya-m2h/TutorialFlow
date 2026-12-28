import { statusTone } from "../lib/status";
import { STATUS_LABELS, type Tutorial } from "../types";

export function StatusBadge({ tutorial }: { tutorial: Pick<Tutorial, "status" | "job"> }) {
  const busy = Boolean(tutorial.job);
  const label = STATUS_LABELS[tutorial.status];
  return (
    <span className={`status tone-${statusTone(tutorial.status)} ${busy ? "tone-busy" : ""}`}>
      {busy && tutorial.job ? `${label} ${Math.round(tutorial.job.progress * 100)}%` : label}
    </span>
  );
}

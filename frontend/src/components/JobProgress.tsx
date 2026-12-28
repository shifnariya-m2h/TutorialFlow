import type { Job } from "../types";

export function JobProgress({ job }: { job: Job }) {
  const percent = Math.round(job.progress * 100);
  return (
    <div className="job">
      <div className="job-head">
        <span className="spinner" aria-hidden="true" />
        <span aria-live="polite">{job.message}</span>
        <strong>{percent}%</strong>
      </div>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={job.message}>
        <div style={{ width: `${Math.max(3, percent)}%` }} />
      </div>
    </div>
  );
}

import type { Job } from "../types";

export function JobProgress({ job }: { job: Job }) {
  return (
    <div className="job">
      <div className="job-head">
        <span>{job.message}</span>
        <strong>{Math.round(job.progress * 100)}%</strong>
      </div>
      <div className="progress">
        <div style={{ width: `${Math.max(3, job.progress * 100)}%` }} />
      </div>
    </div>
  );
}

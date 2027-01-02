import { Icon, type IconName } from "./Icon";
import type { Job, JobKind } from "../types";

interface Stage {
  title: string;
  hint: string;
  icon: IconName;
}

/** Stage cards shown while a task runs. Counts must match `STAGE_COUNTS` in backend `pipelineTasks.ts`. */
const STAGES: Partial<Record<JobKind, Stage[]>> = {
  video: [
    { title: "Voice generation", hint: "Synthesizing the narration clips with Kokoro", icon: "mic" },
    { title: "Subtitle processing", hint: "Planning the timeline and the subtitles", icon: "captions" },
    { title: "Video rendering", hint: "Compositing the cursor, subtitles and narration", icon: "video" },
    { title: "Finalizing MP4", hint: "Writing the finished file", icon: "check-circle" },
  ],
  script: [
    { title: "Analyse the recording", hint: "Finding steps, clicks and on-screen text", icon: "search" },
    { title: "Write the script", hint: "Drafting the narration and subtitles", icon: "file-text" },
  ],
};

const TITLES: Partial<Record<JobKind, string>> = {
  video: "Creating your tutorial video",
  script: "Writing your script",
};

function stateOf(index: number, current: number): "done" | "active" | "todo" {
  if (index < current) return "done";
  if (index === current) return "active";
  return "todo";
}

export function JobProgress({ job }: { job: Job }) {
  const percent = Math.round(job.progress * 100);
  const stages = STAGES[job.kind] ?? [];
  const current = job.stage ?? 0;
  const showStages = stages.length > 0 && Boolean(job.stageCount);

  return (
    <div className="job">
      <div className="job-head">
        <span className="job-spinner" aria-hidden="true">
          <span className="spinner" />
        </span>
        <div className="grow">
          <strong>{TITLES[job.kind] ?? "Working on your tutorial"}</strong>
          <span aria-live="polite">{job.message}</span>
        </div>
        {showStages ? (
          <span className="status tone-info">
            Stage {Math.min(current, stages.length - 1) + 1} of {stages.length}
          </span>
        ) : (
          <strong>{percent}%</strong>
        )}
      </div>

      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={job.message}>
        <div style={{ width: `${Math.max(3, percent)}%` }} />
      </div>

      {showStages ? (
        <div className="stage-grid">
          {stages.map((stage, index) => {
            const state = stateOf(index, current);
            return (
              <div key={stage.title} className={`stage-card ${state}`}>
                <span className="stage-icon" aria-hidden="true">
                  {state === "active" ? <span className="spinner" /> : <Icon name={state === "done" ? "check" : stage.icon} />}
                </span>
                <div>
                  <strong>
                    {index + 1}. {stage.title}
                  </strong>
                  <span>{state === "active" ? job.message : stage.hint}</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      <p className="job-foot">Output: MP4 video · Local processing</p>
    </div>
  );
}

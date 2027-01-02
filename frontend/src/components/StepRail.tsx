import type { ReactNode } from "react";
import { Icon } from "./Icon";

export interface RailStep {
  id: string;
  label: string;
  state: "done" | "active" | "todo";
}

interface Props {
  steps: RailStep[];
  /** Short status line on the right, e.g. "Voice: Heart · Normal speed". */
  context?: ReactNode;
  ariaLabel?: string;
}

/** Horizontal 1..4 progress rail with done / active / todo states. */
export function StepRail({ steps, context, ariaLabel = "Progress" }: Props) {
  return (
    <nav className="step-rail" aria-label={ariaLabel}>
      <ol>
        {steps.map((step, index) => (
          <li key={step.id} className={`rail-step ${step.state}`} aria-current={step.state === "active" ? "step" : undefined}>
            {step.state === "done" ? (
              <Icon name="check-circle" className="rail-mark" />
            ) : (
              <span className="rail-mark rail-number" aria-hidden="true">
                {index + 1}
              </span>
            )}
            <span className="rail-label">{step.label}</span>
          </li>
        ))}
      </ol>
      {context ? <p className="rail-context">{context}</p> : null}
    </nav>
  );
}

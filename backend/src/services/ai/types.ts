import type { StepKind } from "../../../../shared/pipelineTypes.js";

/** The only data a script provider receives: step text, never images or OCR dumps. */
export interface ScriptStepInput {
  id: string;
  kind: StepKind;
  title: string;
  page: string;
  fields: string[];
  target: string;
  destination: string;
  uncertain: boolean;
}

export interface ScriptRequest {
  /** What the viewer will learn, e.g. "open TalentHub Candidates". */
  goal: string;
  steps: ScriptStepInput[];
}

export interface ScriptDraft {
  intro: string;
  steps: { id: string; narration: string }[];
  outro: string;
}

export interface ScriptProvider {
  id: string;
  label: string;
  write(request: ScriptRequest): Promise<ScriptDraft>;
}

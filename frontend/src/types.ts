import type { Job, Stage } from "../../shared/pipelineTypes";

export type {
  Activity,
  Analysis,
  AppSettings,
  BlurRegion,
  Job,
  JobKind,
  PrivacyItem,
  PrivacyKind,
  PrivacyView,
  Script,
  ScriptMode,
  ScriptSegment,
  Stage,
  Step,
  StepKind,
  VoiceModelState,
  VoiceOption,
  VoiceState,
} from "../../shared/pipelineTypes";

export type TutorialStatus =
  | "draft"
  | "recorded"
  | "analysing"
  | "analysed"
  | "script_ready"
  | "script_approved"
  | "voice_generated"
  | "processing"
  | "completed"
  | "failed";

export interface Tutorial {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: TutorialStatus;
  sourceUrl: string | null;
  durationMs: number;
  recordingFile: string | null;
  clickCount: number;
  error: string | null;
  job: Job | null;
  stage: Stage;
}

export interface ClickEvent {
  t: number;
  x: number;
  y: number;
  vw: number;
  vh: number;
  dpr: number;
  label: string;
}

export interface RecorderStatus {
  browserOpen: boolean;
  currentUrl: string;
  chromeFound: boolean;
  browserName: "Chrome" | "Edge" | null;
  finishingTutorialId: string | null;
  lastError: string | null;
  recording: {
    tutorialId: string;
    status: "recording" | "paused";
    elapsedMs: number;
    frameCount: number;
    clickCount: number;
  } | null;
}

export const STATUS_LABELS: Record<TutorialStatus, string> = {
  draft: "Draft",
  recorded: "Recorded",
  analysing: "Analysing",
  analysed: "Analysed",
  script_ready: "Script Ready",
  script_approved: "Script Approved",
  voice_generated: "Voice Generated",
  processing: "Processing",
  completed: "Completed",
  failed: "Failed",
};

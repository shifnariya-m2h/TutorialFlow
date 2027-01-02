/** Data shapes shared by the backend (producer) and frontend (editor/viewer). Times are recording ms. */

export type ActivityKind = "page" | "click" | "input";

export interface Activity {
  id: string;
  t: number;
  kind: ActivityKind;
  /** What was clicked or typed into, or the page name for `page`. */
  label: string;
  /** Page the user was on when this happened. */
  page: string;
  uncertain: boolean;
}

/** `custom` = added by the user with a time of their choosing. */
export type StepKind = "fill" | "click" | "page" | "custom";

export interface Step {
  id: string;
  t: number;
  endT: number;
  kind: StepKind;
  /** Short title, also used as the on-screen step subtitle. */
  title: string;
  page: string;
  /** Fields typed into (fill steps). */
  fields: string[];
  /** Control clicked (click steps). */
  target: string;
  /** Page that opened as a result (click/page steps). */
  destination: string;
  activityIds: string[];
  uncertain: boolean;
  /** Narration the user wrote when adding the step; Rewrite Script keeps it. */
  narration?: string;
}

export interface FrameText {
  t: number;
  heading: string;
  texts: string[];
}

export interface Analysis {
  createdAt: string;
  updatedAt: string;
  durationMs: number;
  frames: FrameText[];
  activities: Activity[];
  steps: Step[];
}

/** `note` is a narration line added by hand that does not belong to any step. */
export type SegmentKind = "intro" | "step" | "note" | "outro";

export interface ScriptSegment {
  id: string;
  kind: SegmentKind;
  stepId: string | null;
  t: number;
  subtitle: string;
  narration: string;
}

const STEP_PREFIX = /^Step \d+:\s*/;

/** Keeps the "Step N:" subtitle prefixes in order after steps are removed. Custom subtitles are left alone. */
export function renumberStepSubtitles<T extends Pick<ScriptSegment, "kind" | "subtitle">>(segments: T[]): T[] {
  let n = 0;
  return segments.map((segment) => {
    if (segment.kind !== "step") return segment;
    n += 1;
    return STEP_PREFIX.test(segment.subtitle)
      ? { ...segment, subtitle: segment.subtitle.replace(STEP_PREFIX, `Step ${n}: `) }
      : segment;
  });
}

export interface Script {
  createdAt: string;
  updatedAt: string;
  provider: string;
  /** `Analysis.updatedAt` this script was written from. */
  analysisUpdatedAt: string;
  approved: boolean;
  approvedAt: string | null;
  segments: ScriptSegment[];
}

export interface VoiceOption {
  id: string;
  label: string;
  gender: "female" | "male";
  accent: "American" | "British";
}

export const VOICES: VoiceOption[] = [
  { id: "af_heart", label: "Heart", gender: "female", accent: "American" },
  { id: "af_bella", label: "Bella", gender: "female", accent: "American" },
  { id: "bf_emma", label: "Emma", gender: "female", accent: "British" },
  { id: "am_michael", label: "Michael", gender: "male", accent: "American" },
  { id: "am_fenrir", label: "Fenrir", gender: "male", accent: "American" },
  { id: "bm_george", label: "George", gender: "male", accent: "British" },
];

export const VOICE_SPEEDS = [0.9, 1, 1.1] as const;

export interface VoiceSegmentState {
  id: string;
  hasAudio: boolean;
  stale: boolean;
  durationMs: number;
}

export interface VoiceState {
  voice: string | null;
  speed: number;
  segments: VoiceSegmentState[];
  complete: boolean;
}

export type JobKind = "script" | "video" | "analyse" | "voice" | "render";

export const DEFAULT_VOICE = "af_heart";

/** `full` re-analyses the recording first; `rewrite` writes a new script from the saved steps. */
export type ScriptMode = "full" | "rewrite";

export interface Job {
  kind: JobKind;
  progress: number;
  message: string;
  startedAt: string;
  /** 0-based index of the current stage and how many stages the task has (when it reports them). */
  stage?: number;
  stageCount?: number;
}

export type PrivacyKind = "name" | "email" | "phone" | "id" | "other";

/** A personal detail to blur in the video and remove from the script. */
export interface PrivacyItem {
  id: string;
  text: string;
  kind: PrivacyKind;
  /** `auto` = found in the recording, `user` = added by the user. */
  source: "auto" | "user";
  /** Unticked items are left visible. */
  hidden: boolean;
}

/** Rectangle to blur, in recording pixels and recording ms. */
export interface BlurRegion {
  itemId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  startMs: number;
  endMs: number;
}

export interface PrivacyView {
  enabled: boolean;
  /** False when the recording was analysed before privacy scanning existed (re-analyse to scan). */
  scanned: boolean;
  items: (PrivacyItem & { count: number })[];
  regions: BlurRegion[];
}

/** The Kokoro voice model is downloaded on first use (about 330 MB). */
export interface VoiceModelState {
  status: "missing" | "downloading" | "ready" | "error";
  /** 0–1 while downloading. */
  progress: number;
  error: string | null;
}

/** App settings shown on the Settings page. The Gemini key itself never leaves the backend. */
export interface AppSettings {
  lastUrl: string;
  geminiKeySet: boolean;
  /** Last four characters of the saved key, so the user can tell which key is in use. */
  geminiKeyHint: string;
  geminiModel: string;
  /** Script writer that Generate Script will use. */
  scriptProvider: string;
  dataDir: string;
  desktop: boolean;
  /** Shown on the Settings page (Application information). */
  appVersion: string;
  /** Browser the recorder will launch: "Chrome" or "Edge", null when neither is installed. */
  browserName: "Chrome" | "Edge" | null;
  voiceModel: VoiceModelState;
}

export interface Stage {
  hasRecording: boolean;
  hasAnalysis: boolean;
  hasScript: boolean;
  scriptApproved: boolean;
  scriptOutdated: boolean;
  voiceComplete: boolean;
  hasFinal: boolean;
  finalOutdated: boolean;
}

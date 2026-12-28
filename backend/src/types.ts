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

export interface ClickEvent {
  t: number;
  x: number;
  y: number;
  vw: number;
  vh: number;
  dpr: number;
  label: string;
  /** input | button | link | select | checkbox | tab | menu | other (missing in older recordings). */
  kind?: string;
  path?: string;
}

export interface NavigationEvent {
  t: number;
  /** Origin + path only; query and hash are dropped. */
  url: string;
  title: string;
  heading: string;
}

export interface TutorialRecord {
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
}

export interface PauseInterval {
  pausedAt: number;
  resumedAt: number | null;
}

export interface Timeline {
  startedAt: number;
  pauses: PauseInterval[];
}

export interface Settings {
  lastUrl: string;
  geminiModel: string;
}

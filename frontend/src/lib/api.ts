import type {
  Analysis,
  AppSettings,
  ClickEvent,
  PrivacyItem,
  PrivacyView,
  RecorderStatus,
  Script,
  ScriptMode,
  ScriptSegment,
  Step,
  Tutorial,
  VoiceModelState,
  VoiceOption,
  VoiceState,
} from "../types";

export class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the default message.
    }
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function postJson<T>(url: string, body?: unknown) {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

function putJson<T>(url: string, body: unknown) {
  return request<T>(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Resolves to null on 404 (artifact not created yet). */
async function optional<T>(promise: Promise<T>) {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export function listTutorials() {
  return request<Tutorial[]>("/api/tutorials");
}

export function getTutorial(id: string) {
  return request<Tutorial>(`/api/tutorials/${id}`);
}

export function createTutorial(name?: string) {
  return postJson<Tutorial>("/api/tutorials", { name });
}

export function renameTutorial(id: string, name: string) {
  return request<Tutorial>(`/api/tutorials/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export function deleteTutorial(id: string) {
  return request<void>(`/api/tutorials/${id}`, { method: "DELETE" });
}

export function recordingUrl(tutorial: Pick<Tutorial, "id" | "updatedAt">) {
  return `/api/tutorials/${tutorial.id}/recording?v=${encodeURIComponent(tutorial.updatedAt)}`;
}

export function getClicks(id: string) {
  return request<ClickEvent[]>(`/api/tutorials/${id}/clicks`);
}

export function getSettings() {
  return request<AppSettings>("/api/settings");
}

/** `apiKey: ""` removes the saved key; leave it out to keep the current one. */
export function saveGeminiSettings(changes: { apiKey?: string; model?: string }) {
  return putJson<AppSettings>("/api/settings/gemini", changes);
}

/** The website the recording page opens by default (empty clears it). */
export function saveSiteUrl(url: string) {
  return putJson<AppSettings>("/api/settings/site", { url });
}

/** Starts (or retries) the voice model download; follow progress with `getSettings`. */
export function downloadVoiceModel() {
  return postJson<void>("/api/settings/voice-model");
}

export function deleteVoiceModel() {
  return request<VoiceModelState>("/api/settings/voice-model", { method: "DELETE" });
}

/** Opens the data folder in File Explorer (on the computer running TutorialFlow). */
export function openDataFolder() {
  return postJson<void>("/api/settings/open-data-folder");
}

export function getRecorderStatus() {
  return request<RecorderStatus>("/api/recorder/status");
}

export function openRecorderSite(url: string) {
  return postJson<RecorderStatus>("/api/recorder/open", { url });
}

export function startRecording(tutorialId: string) {
  return postJson<RecorderStatus>("/api/recorder/start", { tutorialId });
}

export function pauseRecording() {
  return postJson<RecorderStatus>("/api/recorder/pause");
}

export function resumeRecording() {
  return postJson<RecorderStatus>("/api/recorder/resume");
}

export function stopRecording() {
  return postJson<Tutorial>("/api/recorder/stop");
}

export function cancelRecording() {
  return postJson<RecorderStatus>("/api/recorder/cancel");
}

// ---- Generate Script, then Create Video ----

export function prepareScript(id: string, mode: ScriptMode) {
  return postJson<Tutorial>(`/api/tutorials/${id}/prepare-script`, { mode });
}

export function createVideo(id: string, voice: string, speed: number) {
  return postJson<Tutorial>(`/api/tutorials/${id}/create-video`, { voice, speed });
}

// ---- Analysis ----

export function getAnalysis(id: string) {
  return optional(request<Analysis>(`/api/tutorials/${id}/analysis`));
}

/** Adds a step at recording time `t` (ms). Saved at once; the script gets a line for it when it is up to date. */
export function addStep(id: string, step: { t: number; title: string; narration: string }) {
  return postJson<{ step: Step; scriptUpdated: boolean }>(`/api/tutorials/${id}/analysis/steps`, step);
}

export function saveSteps(id: string, steps: Pick<Step, "id" | "title" | "uncertain" | "t">[]) {
  return putJson<Analysis>(`/api/tutorials/${id}/analysis/steps`, { steps });
}

/** Copies a step (and its script line) right after itself. Saved at once. */
export function duplicateStep(id: string, stepId: string) {
  return postJson<{ step: Step; scriptUpdated: boolean }>(`/api/tutorials/${id}/analysis/steps/${stepId}/duplicate`);
}

/** Splits a step at `t` inside it: the first half keeps the step, the second half is a new step. */
export function splitStep(id: string, stepId: string, t: number) {
  return postJson<{ step: Step; scriptUpdated: boolean }>(`/api/tutorials/${id}/analysis/steps/${stepId}/split`, { t });
}

/** Rewrites the script line of one step (not the whole script). */
export function regenerateStepLine(id: string, stepId: string) {
  return postJson<Script>(`/api/tutorials/${id}/steps/${stepId}/regenerate`);
}

// ---- Privacy ----

export function getPrivacy(id: string) {
  return request<PrivacyView>(`/api/tutorials/${id}/privacy`);
}

export function savePrivacy(
  id: string,
  enabled: boolean,
  items: (Pick<PrivacyItem, "text" | "kind" | "hidden"> & { id?: string })[],
) {
  return putJson<PrivacyView>(`/api/tutorials/${id}/privacy`, { enabled, items });
}

// ---- Script ----

export function getScript(id: string) {
  return optional(request<Script>(`/api/tutorials/${id}/script`));
}

export function saveScript(id: string, segments: Pick<ScriptSegment, "id" | "subtitle" | "narration">[]) {
  return putJson<Script>(`/api/tutorials/${id}/script`, { segments });
}

/** Adds a narration line of its own (no step) at a chosen time. Saved at once. */
export function addNarration(id: string, segment: { t: number; subtitle: string; narration: string }) {
  return postJson<Script>(`/api/tutorials/${id}/script/segments`, segment);
}

// ---- Voice ----

export function getVoices() {
  return request<{ voices: VoiceOption[]; speeds: number[]; scriptProvider: string }>("/api/voices");
}

export function voicePreviewUrl(voice: string) {
  return `/api/voices/${voice}/preview`;
}

export function getVoiceState(id: string) {
  return request<VoiceState>(`/api/tutorials/${id}/voice`);
}

// ---- Final video ----

export function finalVideoUrl(tutorial: Pick<Tutorial, "id" | "updatedAt">, download = false) {
  return `/api/tutorials/${tutorial.id}/final?v=${encodeURIComponent(tutorial.updatedAt)}${download ? "&download=1" : ""}`;
}

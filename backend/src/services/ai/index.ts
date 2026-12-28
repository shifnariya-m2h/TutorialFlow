import { geminiApiKey } from "../geminiKey.js";
import { readSettings } from "../settings.js";
import { createGeminiProvider } from "./geminiProvider.js";
import { mockProvider } from "./mockProvider.js";
import type { ScriptProvider } from "./types.js";

export { mockProvider };
export type { ScriptDraft, ScriptProvider, ScriptRequest, ScriptStepInput } from "./types.js";

export async function scriptProviderLabel() {
  return geminiApiKey() ? `Gemini (${(await readSettings()).geminiModel})` : "Built-in writer (offline)";
}

export async function getScriptProvider(): Promise<ScriptProvider> {
  const key = geminiApiKey();
  return key ? createGeminiProvider(key, (await readSettings()).geminiModel) : mockProvider;
}

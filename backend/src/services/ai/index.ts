import { config } from "../../config.js";
import { createGeminiProvider } from "./geminiProvider.js";
import { mockProvider } from "./mockProvider.js";
import type { ScriptProvider } from "./types.js";

export { mockProvider };
export type { ScriptDraft, ScriptProvider, ScriptRequest, ScriptStepInput } from "./types.js";

export function getScriptProvider(): ScriptProvider {
  return config.geminiApiKey ? createGeminiProvider(config.geminiApiKey, config.geminiModel) : mockProvider;
}

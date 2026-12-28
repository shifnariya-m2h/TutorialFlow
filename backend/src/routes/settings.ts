import { Router } from "express";
import type { AppSettings } from "../../../shared/pipelineTypes.js";
import { config } from "../config.js";
import { scriptProviderLabel } from "../services/ai/index.js";
import { geminiApiKey, saveGeminiKey } from "../services/geminiKey.js";
import { readSettings, updateSettings } from "../services/settings.js";
import { loadVoiceModel, voiceModelState } from "../services/tts.js";
import { handle, HttpError } from "./http.js";

export const settingsRouter = Router();

async function settingsView(): Promise<AppSettings> {
  const settings = await readSettings();
  const key = geminiApiKey();
  return {
    lastUrl: settings.lastUrl,
    geminiKeySet: Boolean(key),
    geminiKeyHint: key.slice(-4),
    geminiModel: settings.geminiModel,
    scriptProvider: await scriptProviderLabel(),
    dataDir: config.dataDir,
    desktop: config.desktop,
    browserName: config.browserName,
    voiceModel: await voiceModelState(),
  };
}

settingsRouter.get(
  "/",
  handle(async (_req, res) => {
    res.json(await settingsView());
  }),
);

/** `apiKey`: new key, or "" to remove it (omit to keep). `model`: Gemini model name. */
settingsRouter.put(
  "/gemini",
  handle(async (req, res) => {
    const { apiKey, model } = (req.body ?? {}) as { apiKey?: unknown; model?: unknown };
    if (apiKey !== undefined) {
      if (typeof apiKey !== "string" || apiKey.length > 200 || /\s/.test(apiKey.trim())) {
        throw new HttpError(400, "That does not look like a Gemini API key.");
      }
      await saveGeminiKey(apiKey);
    }
    if (model !== undefined) {
      const name = typeof model === "string" ? model.trim() : "";
      if (!/^[\w.-]{1,80}$/.test(name)) throw new HttpError(400, "Enter a Gemini model name, such as gemini-2.5-flash.");
      await updateSettings({ geminiModel: name });
    }
    res.json(await settingsView());
  }),
);

/** Starts the first-use voice model download (or a retry). Progress is in `voiceModel` of GET /api/settings. */
settingsRouter.post(
  "/voice-model",
  handle(async (_req, res) => {
    void loadVoiceModel().catch(() => undefined);
    res.status(204).end();
  }),
);

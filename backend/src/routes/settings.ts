import { Router } from "express";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import type { AppSettings } from "../../../shared/pipelineTypes.js";
import { config } from "../config.js";
import { scriptProviderLabel } from "../services/ai/index.js";
import { geminiApiKey, saveGeminiKey } from "../services/geminiKey.js";
import { anyJobRunning } from "../services/jobs.js";
import { readSettings, updateSettings } from "../services/settings.js";
import { deleteVoiceModel, loadVoiceModel, voiceModelState } from "../services/tts.js";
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
    appVersion: config.appVersion,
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

/** The website the recording page opens by default. */
settingsRouter.put(
  "/site",
  handle(async (req, res) => {
    const { url } = (req.body ?? {}) as { url?: unknown };
    const value = typeof url === "string" ? url.trim() : "";
    if (value) {
      let parsed: URL;
      try {
        parsed = new URL(value);
      } catch {
        throw new HttpError(400, "Enter a full address, such as https://example.com.");
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new HttpError(400, "Only http and https addresses can be recorded.");
      }
    }
    await updateSettings({ lastUrl: value });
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

settingsRouter.delete(
  "/voice-model",
  handle(async (_req, res) => {
    if (anyJobRunning()) throw new HttpError(409, "Wait for the running task to finish before deleting the voice model.");
    try {
      await deleteVoiceModel();
    } catch (err) {
      throw new HttpError(409, err instanceof Error ? err.message : "The voice model is in use.");
    }
    res.json(await voiceModelState());
  }),
);

const FILE_MANAGER: Partial<Record<NodeJS.Platform, string>> = { win32: "explorer.exe", darwin: "open", linux: "xdg-open" };

/** Opens the data folder in the system file manager (File Explorer on Windows). */
settingsRouter.post(
  "/open-data-folder",
  handle(async (_req, res) => {
    const command = FILE_MANAGER[process.platform];
    if (!command) throw new HttpError(400, "Opening folders is not supported on this system.");
    await fs.mkdir(config.dataDir, { recursive: true });
    spawn(command, [config.dataDir], { detached: true, stdio: "ignore" }).on("error", () => undefined).unref();
    res.status(204).end();
  }),
);

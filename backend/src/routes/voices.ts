import { Router } from "express";
import { VOICE_SPEEDS, VOICES } from "../../../shared/pipelineTypes.js";
import { scriptProviderLabel } from "../services/ai/index.js";
import { voicePreviewPath } from "../services/voice.js";
import { handle, sendMedia } from "./http.js";

export const voicesRouter = Router();

voicesRouter.get(
  "/",
  handle(async (_req, res) => {
    res.json({ voices: VOICES, speeds: VOICE_SPEEDS, scriptProvider: await scriptProviderLabel() });
  }),
);

voicesRouter.get(
  "/:voice/preview",
  handle(async (req, res) => {
    await sendMedia(req, res, await voicePreviewPath(req.params.voice));
  }),
);

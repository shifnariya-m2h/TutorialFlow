import { Router, type Response } from "express";
import {
  cancelRecording,
  closeRecorder,
  getStatus,
  openSite,
  pauseRecording,
  resumeRecording,
  startRecording,
  stopRecording,
} from "../services/browserRecorder.js";

export const recorderRouter = Router();

async function respond(res: Response, action: () => Promise<unknown>) {
  try {
    res.json(await action());
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Recorder error" });
  }
}

recorderRouter.get("/status", (_req, res) => {
  res.json(getStatus());
});

recorderRouter.post("/open", (req, res) => respond(res, () => openSite(String(req.body?.url || ""))));

recorderRouter.post("/start", (req, res) =>
  respond(res, () => startRecording(String(req.body?.tutorialId || ""))),
);

recorderRouter.post("/pause", (_req, res) => respond(res, pauseRecording));
recorderRouter.post("/resume", (_req, res) => respond(res, resumeRecording));
recorderRouter.post("/stop", (_req, res) => respond(res, stopRecording));
recorderRouter.post("/cancel", (_req, res) => respond(res, cancelRecording));
recorderRouter.post("/close", (_req, res) => respond(res, closeRecorder));

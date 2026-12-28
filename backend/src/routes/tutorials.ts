import { Router } from "express";
import path from "node:path";
import { describeStage } from "../services/artifacts.js";
import { getStatus } from "../services/browserRecorder.js";
import { CURSOR_VIDEO_FILE, ensureCursorVideo } from "../services/cursorRenderer.js";
import { jobFor } from "../services/jobs.js";
import {
  createTutorial,
  deleteTutorial,
  listTutorials,
  readClicks,
  readTutorial,
  recordingPath,
  tutorialDir,
  updateTutorial,
} from "../services/storage.js";
import type { TutorialRecord } from "../types.js";
import { checkId, handle, HttpError, sendMedia } from "./http.js";

export const tutorialsRouter = Router();
tutorialsRouter.param("id", checkId);

export async function tutorialView(tutorial: TutorialRecord) {
  return { ...tutorial, job: jobFor(tutorial.id), stage: await describeStage(tutorial.id) };
}

export async function requireTutorial(id: string) {
  const tutorial = await readTutorial(id);
  if (!tutorial) throw new HttpError(404, "Tutorial not found");
  return tutorial;
}

tutorialsRouter.get(
  "/",
  handle(async (_req, res) => {
    res.json(await Promise.all((await listTutorials()).map(tutorialView)));
  }),
);

tutorialsRouter.post(
  "/",
  handle(async (req, res) => {
    res.status(201).json(await tutorialView(await createTutorial(req.body?.name)));
  }),
);

tutorialsRouter.get(
  "/:id",
  handle(async (req, res) => {
    res.json(await tutorialView(await requireTutorial(req.params.id)));
  }),
);

tutorialsRouter.patch(
  "/:id",
  handle(async (req, res) => {
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 120) : "";
    if (!name) throw new HttpError(400, "Name is required");
    await requireTutorial(req.params.id);
    res.json(await tutorialView((await updateTutorial(req.params.id, { name }))!));
  }),
);

tutorialsRouter.delete(
  "/:id",
  handle(async (req, res) => {
    const tutorial = await requireTutorial(req.params.id);
    const status = getStatus();
    if (status.recording?.tutorialId === tutorial.id || status.finishingTutorialId === tutorial.id) {
      throw new HttpError(409, "Stop the recording before deleting this tutorial.");
    }
    if (jobFor(tutorial.id)) throw new HttpError(409, "Wait for the running task to finish before deleting.");
    await deleteTutorial(tutorial.id);
    res.status(204).end();
  }),
);

tutorialsRouter.get(
  "/:id/recording",
  handle(async (req, res) => {
    const tutorial = await requireTutorial(req.params.id);
    if (!tutorial.recordingFile) throw new HttpError(404, "Recording not found");
    await sendMedia(req, res, recordingPath(tutorial.id, tutorial.recordingFile), req.query.download ? "original.mp4" : undefined);
  }),
);

tutorialsRouter.post(
  "/:id/cursor-video",
  handle(async (req, res) => {
    await ensureCursorVideo(req.params.id);
    res.json({ ready: true });
  }),
);

tutorialsRouter.get(
  "/:id/cursor-video",
  handle(async (req, res) => {
    const tutorial = await requireTutorial(req.params.id);
    await sendMedia(req, res, path.join(tutorialDir(tutorial.id), CURSOR_VIDEO_FILE), req.query.download ? "with-cursor.mp4" : undefined);
  }),
);

tutorialsRouter.get(
  "/:id/clicks",
  handle(async (req, res) => {
    await requireTutorial(req.params.id);
    res.json(await readClicks(req.params.id));
  }),
);

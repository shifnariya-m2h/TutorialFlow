import { Router } from "express";
import { readSettings } from "../services/settings.js";

export const settingsRouter = Router();

settingsRouter.get("/", async (_req, res) => {
  res.json(await readSettings());
});

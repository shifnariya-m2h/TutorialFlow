import cors from "cors";
import express from "express";
import { config } from "./config.js";
import { pipelineRouter } from "./routes/pipeline.js";
import { recorderRouter } from "./routes/recorder.js";
import { settingsRouter } from "./routes/settings.js";
import { tutorialsRouter } from "./routes/tutorials.js";
import { voicesRouter } from "./routes/voices.js";
import { recoverInterruptedJobs } from "./services/jobs.js";
import { initStorage } from "./services/storage.js";

const app = express();

app.use(cors({ origin: config.allowedOrigins }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "autotuto-backend" });
});

app.use("/api/tutorials", tutorialsRouter);
app.use("/api/tutorials", pipelineRouter);
app.use("/api/recorder", recorderRouter);
app.use("/api/settings", settingsRouter);
app.use("/api/voices", voicesRouter);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(500).json({ error: err.message || "Unexpected server error" });
});

await initStorage();
await recoverInterruptedJobs();

app.listen(config.port, () => {
  console.log(`Tutorial backend listening on http://localhost:${config.port}`);
});

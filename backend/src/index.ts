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
app.disable("x-powered-by");

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/** Other websites open in the user's browser must not drive this API (cross-site POSTs, DNS rebinding). */
app.use((req, res, next) => {
  const host = (req.headers.host ?? "").replace(/:\d+$/, "");
  const origin = req.headers.origin;
  const unsafe = req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";
  if (!LOCAL_HOSTS.has(host) || (unsafe && origin && !config.allowedOrigins.includes(origin))) {
    res.status(403).json({ error: "Requests are only accepted from the TutorialFlow app." });
    return;
  }
  next();
});

app.use(cors({ origin: config.allowedOrigins }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "tutorialflow-backend" });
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

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});

app.listen(config.port, config.host, () => {
  console.log(`Tutorial backend listening on http://${config.host}:${config.port}`);
});

import cors from "cors";
import express from "express";
import path from "node:path";
import { config } from "./config.js";
import { pipelineRouter } from "./routes/pipeline.js";
import { recorderRouter } from "./routes/recorder.js";
import { settingsRouter } from "./routes/settings.js";
import { tutorialsRouter } from "./routes/tutorials.js";
import { voicesRouter } from "./routes/voices.js";
import { shutdownRecorder } from "./services/browserRecorder.js";
import { stopAllFfmpeg } from "./services/ffmpeg.js";
import { loadGeminiKey } from "./services/geminiKey.js";
import { recoverInterruptedJobs } from "./services/jobs.js";
import { initStorage } from "./services/storage.js";

/** Electron utility process channel to the desktop shell (absent in web dev mode). */
const parentPort = (
  process as NodeJS.Process & {
    parentPort?: {
      postMessage(message: unknown): void;
      on(event: "message", listener: (event: { data: { type?: string } }) => void): void;
    };
  }
).parentPort;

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

if (config.webDir) {
  app.use(express.static(config.webDir, { index: "index.html" }));
  // Client-side routes (/tutorials, /tutorial/:id…) all load the single-page app.
  app.get(/^\/(?!api\/).*/, (_req, res) => {
    res.sendFile(path.join(config.webDir, "index.html"));
  });
}

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(500).json({ error: err.message || "Unexpected server error" });
});

await initStorage();
await loadGeminiKey();
await recoverInterruptedJobs();

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection:", reason);
});

const server = app.listen(config.port, config.host, () => {
  console.log(`Tutorial backend listening on http://${config.host}:${config.port}`);
  parentPort?.postMessage({ type: "ready", port: config.port });
});
server.on("error", (err) => {
  console.error("Could not start the backend:", err);
  process.exit(1);
});

/** The desktop shell asks for this on quit: child processes (FFmpeg, recorder browser) would outlive us on Windows. */
parentPort?.on("message", (event) => {
  if (event.data?.type !== "shutdown") return;
  stopAllFfmpeg();
  void shutdownRecorder().finally(() => process.exit(0));
});

// TutorialFlow desktop shell: runs the backend in an Electron utility process and shows the app in a window.
import { app, BrowserWindow, dialog, Menu, safeStorage, shell, utilityProcess } from "electron";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");

// Recordings and the 330 MB voice model belong in Local app data, not Roaming.
const baseDir = path.join(process.env.LOCALAPPDATA || app.getPath("appData"), "TutorialFlow");
app.setPath("userData", baseDir);
const dataDir = path.join(baseDir, "data");
const logDir = path.join(baseDir, "logs");
const keyFile = path.join(baseDir, "gemini-key.bin");

const LOADING_PAGE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html>
<html><head><title>TutorialFlow</title></head>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#f4f6f9;color:#475569;font:15px 'Segoe UI',sans-serif">
<div style="text-align:center"><div style="width:56px;height:56px;margin:0 auto 14px;border-radius:14px;background:#006781;color:#fff;display:grid;place-items:center;font-weight:700;font-size:20px">TF</div>Starting TutorialFlow…</div>
</body></html>`)}`;

/** @type {Electron.UtilityProcess | null} */
let backend = null;
/** @type {BrowserWindow | null} */
let win = null;
let appUrl = "";
let quitting = false;
let closeConfirmed = false;

function readGeminiKey() {
  try {
    if (!fs.existsSync(keyFile) || !safeStorage.isEncryptionAvailable()) return "";
    return safeStorage.decryptString(fs.readFileSync(keyFile));
  } catch {
    return "";
  }
}

/** Encrypted with the Windows account's DPAPI key; only this user on this machine can read it. */
function saveGeminiKey(key) {
  if (!key) {
    fs.rmSync(keyFile, { force: true });
  } else if (safeStorage.isEncryptionAvailable()) {
    fs.writeFileSync(keyFile, safeStorage.encryptString(key));
  } else {
    dialog.showErrorBox("TutorialFlow", "The Gemini key could not be stored securely on this computer.");
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function startBackend() {
  const port = await freePort();
  fs.mkdirSync(logDir, { recursive: true });
  const log = fs.createWriteStream(path.join(logDir, "backend.log"), { flags: "a" });
  log.write(`\n--- ${new Date().toISOString()} TutorialFlow ${app.getVersion()} ---\n`);

  const child = utilityProcess.fork(path.join(dist, "backend.mjs"), [], {
    serviceName: "TutorialFlow backend",
    stdio: "pipe",
    env: {
      ...process.env,
      TUTORIALFLOW_DESKTOP: "1",
      TUTORIALFLOW_APP_VERSION: app.getVersion(),
      TUTORIALFLOW_DATA_DIR: dataDir,
      TUTORIALFLOW_WEB_DIR: path.join(dist, "web"),
      TUTORIALFLOW_ASSETS_DIR: path.join(dist, "assets"),
      TUTORIALFLOW_GEMINI_KEY: readGeminiKey(),
      PORT: String(port),
    },
  });
  child.stdout?.pipe(log, { end: false });
  child.stderr?.pipe(log, { end: false });
  backend = child;

  return new Promise((resolve, reject) => {
    let ready = false;
    child.on("message", (message) => {
      if (message?.type === "ready") {
        ready = true;
        resolve(`http://127.0.0.1:${port}`);
      } else if (message?.type === "save-gemini-key") {
        saveGeminiKey(String(message.key ?? ""));
      }
    });
    child.once("exit", (code) => {
      if (backend === child) backend = null;
      log.end();
      if (!ready) reject(new Error(`The background service stopped while starting (code ${code}).`));
      else if (!quitting) void onBackendStopped(code);
    });
  });
}

/** Asks the backend to stop FFmpeg and the recorder browser, then ends it. */
async function stopBackend() {
  const child = backend;
  if (!child) return;
  backend = null;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  child.postMessage({ type: "shutdown" });
  const timeout = new Promise((resolve) => setTimeout(resolve, 5000));
  if ((await Promise.race([exited.then(() => true), timeout.then(() => false)])) === false) child.kill();
}

async function onBackendStopped(code) {
  const { response } = await dialog.showMessageBox(win ?? undefined, {
    type: "error",
    title: "TutorialFlow",
    message: "TutorialFlow's background service stopped unexpectedly.",
    detail: `Exit code ${code}. Unsaved edits may be lost. Details are in the log folder.`,
    buttons: ["Restart", "Open log folder", "Quit"],
    defaultId: 0,
    cancelId: 2,
  });
  if (response === 1) void shell.openPath(logDir);
  if (response === 2) {
    app.quit();
    return;
  }
  try {
    appUrl = await startBackend();
    await win?.loadURL(appUrl);
  } catch (err) {
    dialog.showErrorBox("TutorialFlow", `Could not restart: ${err instanceof Error ? err.message : err}`);
    app.quit();
  }
}

/** True while a recording or a Generate Script / Create Video task is running. */
async function isBusy() {
  if (!appUrl) return false;
  const get = (route) => fetch(`${appUrl}${route}`, { signal: AbortSignal.timeout(3000) }).then((res) => res.json());
  try {
    const [recorder, tutorials] = await Promise.all([get("/api/recorder/status"), get("/api/tutorials")]);
    return Boolean(recorder.recording || recorder.finishingTutorialId || tutorials.some((tutorial) => tutorial.job));
  } catch (err) {
    // Voice generation keeps the backend too busy to answer quickly; a backend that is gone refuses at once.
    return err instanceof Error && err.name === "TimeoutError";
  }
}

function isAppUrl(target) {
  return Boolean(appUrl) && (target === appUrl || target.startsWith(`${appUrl}/`));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: "TutorialFlow",
    backgroundColor: "#f4f6f9",
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once("ready-to-show", () => win?.show());

  // Links that leave the app (Google AI Studio…) open in the user's own browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !isAppUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
  });

  win.on("close", (event) => {
    if (closeConfirmed) return;
    event.preventDefault();
    void (async () => {
      if (await isBusy()) {
        const { response } = await dialog.showMessageBox(win, {
          type: "warning",
          title: "TutorialFlow",
          message: "A recording or task is still running.",
          detail: "If you quit now, the recording in progress is discarded and the running task stops. You can retry the task later.",
          buttons: ["Keep working", "Quit anyway"],
          defaultId: 0,
          cancelId: 0,
        });
        if (response === 0) return;
      }
      closeConfirmed = true;
      win?.close();
    })();
  });
  win.on("closed", () => {
    win = null;
  });

  void win.loadURL(LOADING_PAGE);
}

function buildMenu() {
  const isDev = !app.isPackaged;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "File",
        submenu: [
          { label: "Open data folder", click: () => void shell.openPath(dataDir) },
          { label: "Open log folder", click: () => void shell.openPath(logDir) },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      { role: "editMenu" },
      {
        label: "View",
        submenu: [
          { role: "reload" },
          { type: "separator" },
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { type: "separator" },
          { role: "togglefullscreen" },
          ...(isDev ? [{ role: "toggleDevTools" }] : []),
        ],
      },
      {
        label: "Help",
        submenu: [
          {
            label: "How it works",
            click: () => appUrl && void win?.loadURL(`${appUrl}/how-it-works`),
          },
          {
            label: "About TutorialFlow",
            click: () =>
              void dialog.showMessageBox(win ?? undefined, {
                title: "About TutorialFlow",
                message: `TutorialFlow ${app.getVersion()}`,
                detail: "Turn a screen recording into a narrated tutorial video. Everything runs on this computer.",
              }),
          },
        ],
      },
    ]),
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.on("window-all-closed", () => app.quit());

  app.on("will-quit", (event) => {
    if (!backend) return;
    event.preventDefault();
    quitting = true;
    void stopBackend().finally(() => app.quit());
  });

  app.whenReady().then(async () => {
    buildMenu();
    createWindow();
    try {
      appUrl = await startBackend();
      await win?.loadURL(appUrl);
    } catch (err) {
      dialog.showErrorBox(
        "TutorialFlow could not start",
        `${err instanceof Error ? err.message : err}\n\nDetails are in ${path.join(logDir, "backend.log")}.`,
      );
      app.quit();
    }
  });
}

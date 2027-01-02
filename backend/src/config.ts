import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Set by the Electron shell (`desktop/`). The desktop app passes its folders and settings through the environment. */
const desktop = process.env.TUTORIALFLOW_DESKTOP === "1";

const envFile = path.join(rootDir, ".env");
if (!desktop && fs.existsSync(envFile)) process.loadEnvFile(envFile);

const PROGRAM_DIRS = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(
  (dir): dir is string => Boolean(dir),
);

/** Chrome first; Microsoft Edge (installed on every Windows 10/11 machine) when Chrome is missing. */
function findBrowser(): { path: string; name: "Chrome" | "Edge" } | null {
  const custom = process.env.CHROME_PATH?.trim();
  if (custom && fs.existsSync(custom)) return { path: custom, name: /msedge/i.test(custom) ? "Edge" : "Chrome" };
  const candidates = [
    ...PROGRAM_DIRS.map((dir) => ({ path: path.join(dir, "Google", "Chrome", "Application", "chrome.exe"), name: "Chrome" as const })),
    ...PROGRAM_DIRS.map((dir) => ({ path: path.join(dir, "Microsoft", "Edge", "Application", "msedge.exe"), name: "Edge" as const })),
  ];
  return candidates.find((candidate) => fs.existsSync(candidate.path)) ?? null;
}

/** Desktop passes its own version; in web dev mode read it from the repo's package.json. */
function findAppVersion(): string {
  const fromShell = process.env.TUTORIALFLOW_APP_VERSION?.trim();
  if (fromShell) return fromShell;
  for (const file of [path.join(rootDir, "..", "package.json"), path.join(rootDir, "package.json")]) {
    try {
      const version = (JSON.parse(fs.readFileSync(file, "utf8")) as { version?: unknown }).version;
      if (typeof version === "string" && version) return version;
    } catch {
      // Try the next location.
    }
  }
  return "";
}

const dataDir = process.env.TUTORIALFLOW_DATA_DIR?.trim() || path.join(rootDir, "data");
const port = Number(process.env.PORT || 3001);
const browser = findBrowser();

export const config = {
  desktop,
  appVersion: findAppVersion(),
  port,
  /** Local only: the API drives a browser and reads recordings, so it must not be reachable from the network. */
  host: "127.0.0.1",
  dataDir,
  tutorialsDir: path.join(dataDir, "tutorials"),
  settingsFile: path.join(dataDir, "settings.json"),
  modelsDir: path.join(dataDir, "models"),
  /** Built frontend served by the backend in the desktop app. Empty in web dev mode (Vite serves it). */
  webDir: process.env.TUTORIALFLOW_WEB_DIR?.trim() || "",
  /** Files shipped with the app (subtitle font). */
  assetsDir: process.env.TUTORIALFLOW_ASSETS_DIR?.trim() || path.join(rootDir, "assets"),
  chromePath: browser?.path ?? null,
  browserName: browser?.name ?? null,
  /** Separate profiles: Chrome and Edge cannot share one. */
  chromeProfileDir: path.join(dataDir, browser?.name === "Edge" ? "edge-profile" : "chrome-profile"),
  chromeDebugPort: Number(process.env.CHROME_DEBUG_PORT || 9333),
  defaultSiteUrl: process.env.DEFAULT_SITE_URL?.trim() || "",
  /** Web dev mode fallback; the desktop app only uses the key saved in Settings. */
  geminiApiKey: desktop ? "" : process.env.GEMINI_API_KEY?.trim() || "",
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  allowedOrigins: [
    "http://localhost:5174",
    "http://127.0.0.1:5174",
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
  ],
};

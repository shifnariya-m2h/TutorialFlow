import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const envFile = path.join(rootDir, ".env");
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env.LOCALAPPDATA
      ? path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe")
      : undefined,
  ];
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) ?? null;
}

export const config = {
  port: Number(process.env.PORT || 3001),
  /** Local only: the API drives a browser and reads recordings, so it must not be reachable from the network. */
  host: "127.0.0.1",
  dataDir: path.join(rootDir, "data"),
  tutorialsDir: path.join(rootDir, "data", "tutorials"),
  settingsFile: path.join(rootDir, "data", "settings.json"),
  chromeProfileDir: path.join(rootDir, "data", "chrome-profile"),
  chromePath: findChrome(),
  chromeDebugPort: Number(process.env.CHROME_DEBUG_PORT || 9333),
  defaultSiteUrl: process.env.DEFAULT_SITE_URL?.trim() || "",
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || "",
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  allowedOrigins: ["http://localhost:5174", "http://127.0.0.1:5174"],
};

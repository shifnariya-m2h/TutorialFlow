import fs from "node:fs/promises";
import path from "node:path";
import puppeteer, { type Browser, type CDPSession, type Page } from "puppeteer-core";
import { config } from "../config.js";
import type { ClickEvent, NavigationEvent, PauseInterval } from "../types.js";
import { clearDerived, writeNavigation } from "./artifacts.js";
import { updateSettings } from "./settings.js";
import { readTutorial, recordingPath, tutorialDir, updateTutorial, writeClicks } from "./storage.js";
import { recordingTime } from "./timeline.js";
import { buildVideoFromFrames, jpegSize, type FrameEntry } from "./videoBuilder.js";

interface RawClick {
  at: number;
  x: number;
  y: number;
  vw: number;
  vh: number;
  dpr: number;
  label: string;
  kind?: string;
  path?: string;
}

interface Recording {
  tutorialId: string;
  sourceUrl: string;
  status: "recording" | "paused";
  startedAt: number;
  pauses: PauseInterval[];
  framesDir: string;
  frames: FrameEntry[];
  frameSize: { width: number; height: number } | null;
  clicks: ClickEvent[];
  navigation: NavigationEvent[];
  pendingWrites: Set<Promise<void>>;
}

const CLICK_BINDING = "__okTutorialClick";

// Runs inside the recorded site. Sends pointer position, a short control label, the control
// kind and the visible page heading. Typed values are never read.
const CLICK_SCRIPT = `(() => {
  if (window.top !== window || window.__okTutorialClickInstalled) return;
  window.__okTutorialClickInstalled = true;
  const clean = (text, max) => (text || "").replace(/\\s+/g, " ").trim().slice(0, max);
  const CONTROLS = "button, a, input, select, textarea, label, [contenteditable='true'], [role='button'], [role='link'], " +
    "[role='menuitem'], [role='option'], [role='tab'], [role='checkbox'], [role='switch'], [role='combobox']";
  const kindFor = (control) => {
    const role = control.getAttribute("role");
    if (control instanceof HTMLInputElement) {
      if (["checkbox", "radio"].includes(control.type)) return "checkbox";
      if (["button", "submit", "reset", "image"].includes(control.type)) return "button";
      return "input";
    }
    if (control instanceof HTMLTextAreaElement || control.isContentEditable) return "input";
    if (control instanceof HTMLSelectElement || role === "combobox") return "select";
    if (role === "checkbox" || role === "switch") return "checkbox";
    if (role === "tab") return "tab";
    if (role === "menuitem" || role === "option") return "menu";
    if (control instanceof HTMLAnchorElement || role === "link") return "link";
    if (control instanceof HTMLButtonElement || role === "button") return "button";
    return "other";
  };
  const labelFor = (control) => {
    if (control instanceof HTMLInputElement && control.type === "password") return "Password";
    const isField = control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement || control instanceof HTMLSelectElement;
    const fieldLabel = isField && control.labels && control.labels[0] ? control.labels[0].textContent : "";
    const text = control.getAttribute("aria-label") || fieldLabel ||
      (isField ? control.getAttribute("placeholder") || control.getAttribute("name") : "") ||
      control.getAttribute("title") || (isField ? "" : control.textContent) || "";
    return clean(text, 80);
  };
  window.__okTutorialHeading = () => {
    for (const el of document.querySelectorAll("main h1, h1, main h2, h2, [role='heading']")) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight) {
        const text = clean(el.textContent, 60);
        if (text) return text;
      }
    }
    return "";
  };
  window.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || typeof window.${CLICK_BINDING} !== "function") return;
    const control = event.target instanceof Element ? event.target.closest(CONTROLS) : null;
    window.${CLICK_BINDING}({
      at: Date.now(), x: event.clientX, y: event.clientY,
      vw: window.innerWidth, vh: window.innerHeight, dpr: window.devicePixelRatio || 1,
      label: control ? labelFor(control) : "",
      kind: control ? kindFor(control) : "other",
      path: location.pathname,
    });
  }, true);
})();`;

let browser: Browser | null = null;
let page: Page | null = null;
let cdp: CDPSession | null = null;
let recording: Recording | null = null;
let finishingTutorialId: string | null = null;
let lastError: string | null = null;

function openPage(): Page | null {
  return browser?.connected && page && !page.isClosed() ? page : null;
}

function normalizeUrl(input: string) {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter the website URL to record.");
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const url = new URL(withScheme);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs can be recorded.");
  }
  return url.toString();
}

async function connectOrLaunch(): Promise<Browser> {
  if (browser?.connected) return browser;

  try {
    browser = await puppeteer.connect({
      browserURL: `http://127.0.0.1:${config.chromeDebugPort}`,
      defaultViewport: null,
    });
  } catch {
    if (!config.chromePath) {
      throw new Error("Google Chrome or Microsoft Edge is needed to record. Install Google Chrome, then restart TutorialFlow.");
    }
    await fs.mkdir(config.chromeProfileDir, { recursive: true });
    browser = await puppeteer.launch({
      executablePath: config.chromePath,
      headless: false,
      defaultViewport: null,
      userDataDir: config.chromeProfileDir,
      ignoreDefaultArgs: ["--enable-automation"],
      args: [
        `--remote-debugging-port=${config.chromeDebugPort}`,
        "--no-first-run",
        "--no-default-browser-check",
        "--window-size=1440,900",
      ],
    });
  }

  browser.on("disconnected", () => {
    browser = null;
    page = null;
    cdp = null;
    if (recording) void finishRecording().catch(() => undefined);
  });
  return browser;
}

async function onClick(raw: RawClick) {
  const rec = recording;
  if (!rec || rec.status !== "recording") return;
  const x = Number(raw.x);
  const y = Number(raw.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  rec.clicks.push({
    t: recordingTime(rec, Number(raw.at) || Date.now()),
    x,
    y,
    vw: Number(raw.vw) || 0,
    vh: Number(raw.vh) || 0,
    dpr: Number(raw.dpr) || 1,
    label: String(raw.label || "").slice(0, 80),
    kind: String(raw.kind || "other").slice(0, 20),
    path: String(raw.path || "").slice(0, 200),
  });
}

function pageAddress(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return "";
  }
}

function onNavigated(target: Page, url: string) {
  const rec = recording;
  if (!rec || rec.status !== "recording") return;
  const address = pageAddress(url);
  const previous = rec.navigation[rec.navigation.length - 1];
  if (!address || previous?.url === address) return;

  const entry: NavigationEvent = { t: recordingTime(rec, Date.now()), url: address, title: "", heading: "" };
  rec.navigation.push(entry);
  // Single-page apps render the new heading shortly after the URL changes.
  setTimeout(() => {
    if (target.isClosed()) return;
    void target
      .evaluate(() => ({
        title: document.title,
        heading: (window as unknown as { __okTutorialHeading?: () => string }).__okTutorialHeading?.() ?? "",
      }))
      .then((info) => {
        entry.title = String(info.title || "").slice(0, 80);
        entry.heading = String(info.heading || "").slice(0, 60);
      })
      .catch(() => undefined);
  }, 1000);
}

function onFrame(data: string, timestampSec: number | undefined) {
  const rec = recording;
  if (!rec || rec.status !== "recording") return;
  const buffer = Buffer.from(data, "base64");
  rec.frameSize ??= jpegSize(buffer);
  const t = recordingTime(rec, timestampSec ? timestampSec * 1000 : Date.now());
  const previous = rec.frames[rec.frames.length - 1];
  const file = `${String(rec.frames.length + 1).padStart(6, "0")}.jpg`;
  rec.frames.push({ file, t: Math.max(t, previous?.t ?? 0) });

  const write = fs.writeFile(path.join(rec.framesDir, file), buffer).catch(() => undefined);
  rec.pendingWrites.add(write);
  void write.finally(() => rec.pendingWrites.delete(write));
}

async function attachPage(target: Page) {
  page = target;
  cdp = await target.createCDPSession();
  await cdp.send("Page.enable");
  cdp.on("Page.screencastFrame", (event) => {
    void cdp?.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => undefined);
    onFrame(event.data, event.metadata.timestamp);
  });

  await target.exposeFunction(CLICK_BINDING, onClick).catch(() => undefined);
  await target.evaluateOnNewDocument(CLICK_SCRIPT);
  await target.evaluate(CLICK_SCRIPT).catch(() => undefined);

  target.on("framenavigated", (frame) => {
    if (frame === target.mainFrame()) onNavigated(target, frame.url());
  });
  target.on("close", () => {
    if (page === target) {
      page = null;
      cdp = null;
    }
    if (recording) void finishRecording().catch(() => undefined);
  });
}

/** Opens (or reuses) the dedicated recorder Chrome window and navigates it to the URL. */
export async function openSite(input: string) {
  const url = normalizeUrl(input);
  lastError = null;
  const activeBrowser = await connectOrLaunch();

  let target = openPage();
  if (!target) {
    const pages = await activeBrowser.pages();
    target = pages.find((p) => !p.url().startsWith("devtools://")) ?? (await activeBrowser.newPage());
    await attachPage(target);
  }

  try {
    await target.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  } catch (err) {
    throw new Error(`Could not open ${url}. ${err instanceof Error ? err.message : ""}`.trim());
  }
  await target.bringToFront();
  await updateSettings({ lastUrl: url });
  return getStatus();
}

async function restartScreencast() {
  if (!cdp) return;
  await cdp.send("Page.stopScreencast").catch(() => undefined);
  await cdp.send("Page.startScreencast", {
    format: "jpeg",
    quality: 85,
    maxWidth: 1920,
    maxHeight: 1080,
    everyNthFrame: 1,
  });
}

export async function startRecording(tutorialId: string) {
  if (recording || finishingTutorialId) throw new Error("A recording is already in progress.");
  const target = openPage();
  if (!target) throw new Error("Open the website in the recorder window first.");
  const tutorial = await readTutorial(tutorialId);
  if (!tutorial) throw new Error("Tutorial not found");

  const framesDir = path.join(tutorialDir(tutorialId), "frames");
  await fs.rm(framesDir, { recursive: true, force: true });
  await fs.mkdir(framesDir, { recursive: true });

  lastError = null;
  recording = {
    tutorialId,
    sourceUrl: target.url(),
    status: "recording",
    startedAt: Date.now(),
    pauses: [],
    framesDir,
    frames: [],
    frameSize: null,
    clicks: [],
    navigation: [],
    pendingWrites: new Set(),
  };
  recording.navigation.push({ t: 0, url: pageAddress(target.url()), title: "", heading: "" });
  void target
    .evaluate(() => ({
      title: document.title,
      heading: (window as unknown as { __okTutorialHeading?: () => string }).__okTutorialHeading?.() ?? "",
    }))
    .then((info) => {
      const first = recording?.navigation[0];
      if (first) Object.assign(first, { title: String(info.title || "").slice(0, 80), heading: String(info.heading || "").slice(0, 60) });
    })
    .catch(() => undefined);

  try {
    await target.bringToFront();
    await restartScreencast();
  } catch (err) {
    recording = null;
    throw err;
  }
  return getStatus();
}

export async function pauseRecording() {
  if (!recording) throw new Error("No recording in progress.");
  if (recording.status === "recording") {
    recording.status = "paused";
    recording.pauses.push({ pausedAt: Date.now(), resumedAt: null });
  }
  return getStatus();
}

export async function resumeRecording() {
  if (!recording) throw new Error("No recording in progress.");
  if (recording.status === "paused") {
    const last = recording.pauses[recording.pauses.length - 1];
    if (last && last.resumedAt == null) last.resumedAt = Date.now();
    recording.status = "recording";
    // Restarting the screencast emits the current frame immediately.
    await restartScreencast().catch(() => undefined);
  }
  return getStatus();
}

async function finishRecording() {
  const rec = recording;
  if (!rec) throw new Error("No recording in progress.");
  recording = null;
  finishingTutorialId = rec.tutorialId;

  try {
    const now = Date.now();
    const lastPause = rec.pauses[rec.pauses.length - 1];
    if (lastPause && lastPause.resumedAt == null) lastPause.resumedAt = now;
    const endMs = recordingTime(rec, now);

    await cdp?.send("Page.stopScreencast").catch(() => undefined);
    await Promise.all(rec.pendingWrites);

    if (!rec.frames.length || !rec.frameSize) throw new Error("No video frames were captured.");

    await buildVideoFromFrames({
      framesDir: rec.framesDir,
      frames: rec.frames,
      endMs,
      size: rec.frameSize,
      outputPath: recordingPath(rec.tutorialId, "original.mp4"),
    });
    await clearDerived(rec.tutorialId);
    await writeClicks(rec.tutorialId, rec.clicks);
    await writeNavigation(rec.tutorialId, rec.navigation);
    await fs.rm(rec.framesDir, { recursive: true, force: true });

    return await updateTutorial(rec.tutorialId, {
      status: "recorded",
      sourceUrl: rec.sourceUrl,
      durationMs: endMs,
      recordingFile: "original.mp4",
      clickCount: rec.clicks.length,
      error: null,
    });
  } catch (err) {
    lastError = err instanceof Error ? err.message : "Could not build the recording.";
    await updateTutorial(rec.tutorialId, { error: lastError });
    throw err;
  } finally {
    finishingTutorialId = null;
  }
}

export function stopRecording() {
  return finishRecording();
}

/** Discards the take in progress. The tutorial's previous recording, if any, is kept as it was. */
export async function cancelRecording() {
  const rec = recording;
  if (!rec) throw new Error("No recording in progress.");
  recording = null;
  lastError = null;
  await cdp?.send("Page.stopScreencast").catch(() => undefined);
  await Promise.all(rec.pendingWrites);
  await fs.rm(rec.framesDir, { recursive: true, force: true });
  return getStatus();
}

export async function closeRecorder() {
  if (recording) throw new Error("Stop the recording before closing the recorder window.");
  await browser?.close().catch(() => undefined);
  browser = null;
  page = null;
  cdp = null;
  return getStatus();
}

/** App shutdown: an unfinished take is discarded and the recorder window closed. */
export async function shutdownRecorder() {
  if (recording) await cancelRecording().catch(() => undefined);
  await browser?.close().catch(() => undefined);
}

export function getStatus() {
  const open = openPage();
  return {
    browserOpen: Boolean(open),
    currentUrl: open ? open.url() : "",
    chromeFound: Boolean(config.chromePath),
    browserName: config.browserName,
    finishingTutorialId,
    lastError,
    recording: recording
      ? {
          tutorialId: recording.tutorialId,
          status: recording.status,
          elapsedMs: recordingTime(recording, Date.now()),
          frameCount: recording.frames.length,
          clickCount: recording.clicks.length,
        }
      : null,
  };
}

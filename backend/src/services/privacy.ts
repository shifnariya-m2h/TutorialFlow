import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  BlurRegion,
  PrivacyItem,
  PrivacyKind,
  PrivacyView,
  Script,
  ScriptSegment,
} from "../../../shared/pipelineTypes.js";
import {
  decodeMotion,
  FLAT,
  LOST,
  measureMotion,
  MOVED,
  type DecodedMotionFrame,
  type MotionField,
} from "./analysis/motion.js";
import type { OcrBox, OcrWord } from "./analysis/ocr.js";
import type { ScreenChange } from "./analysis/sceneDetector.js";
import { readScript, writeScript } from "./artifacts.js";
import { writeJsonFile } from "./files.js";
import { readTutorial, recordingPath, tutorialDir } from "./storage.js";

/**
 * Personal details (names, emails, phone numbers, ID numbers): found in the OCR words from analysis, blurred in the
 * final video and replaced in the script. Everything here stays on this machine.
 */

/** OCR words with boxes from analysis, kept so blur regions can be recomputed when the user edits the list. */
export interface ScreenText {
  durationMs: number;
  width: number;
  height: number;
  changes: ScreenChange[];
  frames: { t: number; lines: OcrWord[][] }[];
}

interface PrivacySettings {
  enabled: boolean;
  items: PrivacyItem[];
}

const PAD_PX = 5;
const PAD_MS = 150;
/** Without motion data: the same detail at the same place in two OCR frames this close together is blurred in between. */
const BRIDGE_MS = 15000;

const screenTextFile = (id: string) => path.join(tutorialDir(id), "screen-text.json");
const motionFile = (id: string) => path.join(tutorialDir(id), "motion.json");
export const privacyFile = (id: string) => path.join(tutorialDir(id), "privacy.json");

async function readJson<T>(filePath: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

export const readScreenText = (id: string) => readJson<ScreenText>(screenTextFile(id));
export const writeScreenText = (id: string, value: ScreenText) => writeJsonFile(screenTextFile(id), value);
export const readMotion = (id: string) => readJson<MotionField>(motionFile(id));
export const writeMotion = (id: string, value: MotionField) => writeJsonFile(motionFile(id), value);

/** Tutorials scanned before motion tracking existed get their motion measured when the video is next made. */
async function ensureMotion(id: string, screen: ScreenText) {
  const saved = await readMotion(id);
  if (saved) return saved;
  const tutorial = await readTutorial(id);
  if (!tutorial?.recordingFile) return null;
  const field = await measureMotion(recordingPath(id, tutorial.recordingFile), screen);
  await writeMotion(id, field);
  return field;
}

/** New tutorials hide personal details unless the user turns it off. */
export async function readPrivacy(id: string): Promise<PrivacySettings> {
  const saved = await readJson<PrivacySettings>(privacyFile(id));
  return { enabled: saved?.enabled ?? true, items: saved?.items ?? [] };
}

const writePrivacy = (id: string, value: PrivacySettings) => writeJsonFile(privacyFile(id), value);

// ---- Words ------------------------------------------------------------------

const STOP_WORDS = new Set(
  (
    "dashboard home profile my me team leave leaves attendance request requests approvals approval view all settings " +
    "search add new edit save cancel delete remove submit apply back next previous open close today yesterday tomorrow " +
    "monday tuesday wednesday thursday friday saturday sunday january february march april may june july august " +
    "september october november december total hours feeds news birthdays birthday anniversaries anniversary happy " +
    "work years year organization resolve performance perf mark track manage candidates candidate employees employee " +
    "name email phone mobile status action actions details overview reports report help logout sign login log in out " +
    "the and of for with your you no yes go customize good morning afternoon evening hello hi hey welcome dear " +
    "congratulations wishing pending approved rejected active inactive show hide filter export import download upload " +
    "select date time type department designation role manager company code username password notifications messages " +
    "inbox calendar holiday holidays policy policies payroll salary recruitment jobs job interviews interview " +
    "requisition hub talent insight insights source setup user users account admin home page more less see list " +
    "create update upcoming recent people staff member members contact contacts address id number not available none " +
    "age gender male female nationality marital single married employment group branch personal official basic " +
    "identity reporting location country state city blood birth joining experience grade level shift division unit " +
    "category assets bank certifications dependents languages professional information audit"
  ).split(" "),
);

const ROLE_WORDS = new Set(
  (
    "engineer developer manager lead coordinator analyst director intern executive officer associate consultant " +
    "administrator admin designer assistant specialist head supervisor accountant architect tester qa ceo cto cfo coo " +
    "hr president representative technician trainee recruiter partner owner founder secretary clerk agent advisor " +
    "strategist scientist programmer"
  ).split(" "),
);

const ROLE_MODIFIERS = new Set(
  (
    "senior junior software project team sales marketing product human resources finance account technical general " +
    "operations quality assurance data business chief principal staff associate assistant deputy vice regional area " +
    "branch customer support service it network systems web mobile frontend backend full stack ui ux graphic content " +
    "research legal office executive payroll talent acquisition learning development & of and"
  ).split(" "),
);

const GREETINGS = [
  ["good", "morning"],
  ["good", "afternoon"],
  ["good", "evening"],
  ["good", "day"],
  ["welcome", "back"],
  ["welcome"],
  ["hello"],
  ["hi"],
  ["hey"],
  ["dear"],
  ["happy", "birthday"],
  ["congratulations"],
];

const NAME_LABELS = new Set([
  "name",
  "full name",
  "employee",
  "employee name",
  "candidate",
  "candidate name",
  "applicant",
  "applicant name",
  "staff",
  "member",
  "person",
  "contact",
  "contact name",
  "assignee",
  "owner",
  "requested by",
  "created by",
  "submitted by",
  "approved by",
  "assigned to",
  "manager",
]);

/** "<word> Name" labels whose value is not a person. */
const NOT_PERSON = new Set(
  (
    "company bank branch project department file product item task course document group team role designation " +
    "organisation organization account device app application module plan policy event template category shift " +
    "location site city state country school college university institute vendor business brand domain host server"
  ).split(" "),
);

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
const EMAIL_GLOBAL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const PHONE_GLOBAL = /(?<![\w])\+?\(?\d[\d ()-]{6,}\d(?![\w])/g;

/** Strips surrounding punctuation and a possessive "'s". */
function bare(text: string) {
  return text
    .replace(/^[^\p{L}\p{N}+@]+|[^\p{L}\p{N}]+$/gu, "")
    .replace(/['’]s$/i, "");
}

const norm = (text: string) => bare(text).toLowerCase();

function isNameWord(text: string) {
  const word = bare(text);
  return /^\p{Lu}[\p{Ll}'’-]*\p{Ll}$|^\p{Lu}\.?$/u.test(word) && !STOP_WORDS.has(word.toLowerCase());
}

function digitCount(text: string) {
  return text.replace(/\D/g, "").length;
}

function isPhoneText(text: string) {
  const digits = digitCount(text);
  if (digits < 7 || digits > 15) return false;
  const trimmed = text.trim();
  if (/^\d{1,4}[./-]\d{1,2}[./-]\d{1,4}$/.test(trimmed)) return false;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(trimmed)) return false;
  return /^[+(]/.test(trimmed) || /^0/.test(trimmed) || /[\s()-]/.test(trimmed) || digits >= 10;
}

function isIdWord(text: string) {
  const word = text.replace(/^[^\p{L}\p{N}#]+|[^\p{L}\p{N}]+$/gu, "");
  if (word.length < 5 || !/^[\w#/-]+$/.test(word)) return false;
  if (/^\d{4}-\d{1,2}-\d{1,2}$|^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/.test(word)) return false;
  if (/^\d+(st|nd|rd|th)$/i.test(word)) return false;
  const digits = digitCount(word);
  return /^\d+$/.test(word) ? digits >= 5 : digits >= 3 && /\p{L}/u.test(word) && digits / word.length >= 0.3;
}

function union(boxes: OcrBox[]): OcrBox {
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  };
}

/** OCR lines often run across columns; split them where the gap between words is wide. */
function segmentsOf(line: OcrWord[]) {
  const segments: OcrWord[][] = [];
  for (const word of line) {
    const current = segments[segments.length - 1];
    const prev = current?.[current.length - 1];
    const height = Math.max(8, word.y1 - word.y0);
    if (prev && word.x0 - prev.x1 <= Math.max(10, height * 1.2)) current.push(word);
    else segments.push([word]);
  }
  return segments;
}

/** Runs of consecutive words that pass `test`. */
function runs(words: OcrWord[], test: (word: OcrWord) => boolean) {
  const found: OcrWord[][] = [];
  let current: OcrWord[] = [];
  for (const word of words) {
    if (test(word)) current.push(word);
    else {
      if (current.length) found.push(current);
      current = [];
    }
  }
  if (current.length) found.push(current);
  return found;
}

function nameRuns(words: OcrWord[]) {
  return runs(words, (word) => isNameWord(word.text))
    .map((run) => run.slice(0, 4))
    .filter((run) => run.some((word) => bare(word.text).length >= 3));
}

function isRoleRun(run: OcrWord[]) {
  return run.some((word) => ROLE_WORDS.has(norm(word.text)));
}

/** Job titles such as "SOFTWARE ENGINEER" or "Team Lead" (a lone word only when it is in capitals, e.g. "MANAGER"). */
function roleRuns(words: OcrWord[]) {
  return runs(words, (word) => ROLE_WORDS.has(norm(word.text)) || ROLE_MODIFIERS.has(norm(word.text)))
    .filter(isRoleRun)
    .filter((run) => run.length >= 2 || /^\p{Lu}{3,}$/u.test(bare(run[0].text)));
}

/** `name` sits directly above `anchor` (a job title or email), aligned left or centred. */
function stacked(name: OcrBox, anchor: OcrBox) {
  const height = Math.max(8, name.y1 - name.y0);
  const gap = anchor.y0 - name.y1;
  const centred =
    Math.abs((name.x0 + name.x1) / 2 - (anchor.x0 + anchor.x1) / 2) <= 25 &&
    anchor.x1 - anchor.x0 >= (name.x1 - name.x0) * 0.4;
  return (Math.abs(name.x0 - anchor.x0) <= 25 || centred) && gap >= -3 && gap <= height * 2;
}

const textOf = (words: OcrWord[]) => words.map((word) => bare(word.text)).join(" ");

// ---- Detection ---------------------------------------------------------------

interface Found {
  text: string;
  kind: PrivacyKind;
}

function detectInFrame(lines: OcrWord[][]): Found[] {
  const found: Found[] = [];
  const segments = lines.flatMap(segmentsOf);
  const roles = segments.flatMap(roleRuns).map(union);
  const emails: OcrBox[] = [];

  for (const segment of segments) {
    // Emails, phone numbers, ID numbers.
    for (const word of segment) {
      const email = word.text.match(EMAIL)?.[0];
      if (email) {
        found.push({ text: email, kind: "email" });
        emails.push(word);
      }
    }
    for (const run of runs(segment, (word) => /^[+(]?[\d()-]+[),.]?$/.test(word.text))) {
      const text = run.map((word) => word.text).join(" ").replace(/[,.]$/, "");
      if (isPhoneText(text)) found.push({ text, kind: "phone" });
      else for (const word of run) if (isIdWord(word.text)) found.push({ text: bare(word.text), kind: "id" });
    }
    for (const word of segment) {
      if (/\p{L}/u.test(word.text) && isIdWord(word.text) && !EMAIL.test(word.text)) {
        found.push({ text: word.text.replace(/^[^\p{L}\p{N}#]+|[^\p{L}\p{N}]+$/gu, ""), kind: "id" });
      }
    }

    // Names after a greeting ("Good Morning, Sam") or a label ("Employee: Sam Lee").
    const lower = segment.map((word) => norm(word.text));
    for (let i = 0; i < segment.length; i++) {
      for (const greeting of GREETINGS) {
        if (!greeting.every((part, k) => lower[i + k] === part)) continue;
        const after = nameRuns(segment.slice(i + greeting.length))[0];
        if (after && after[0] === segment[i + greeting.length]) found.push({ text: textOf(after), kind: "name" });
      }
      if (/[:\-–]$/.test(segment[i].text) || segment[i + 1]?.text === ":") {
        const label = [lower[i - 1], lower[i]].filter(Boolean).join(" ");
        if (NAME_LABELS.has(lower[i]) || NAME_LABELS.has(label)) {
          const start = segment[i + 1]?.text === ":" ? i + 2 : i + 1;
          const after = nameRuns(segment.slice(start))[0];
          if (after && after[0] === segment[start]) found.push({ text: textOf(after), kind: "name" });
        }
      }
    }
  }

  // Names stacked directly above a job title or an email ("Sam Lee" / "SOFTWARE ENGINEER"), or just before an email.
  const anchors = [...roles, ...emails];
  const boxes = segments.map(union);
  const between = (name: OcrBox, anchor: OcrBox) =>
    boxes.some(
      (box) =>
        box.y0 >= name.y1 - 2 &&
        box.y1 <= anchor.y0 + 2 &&
        box.x0 < name.x1 &&
        box.x1 > name.x0 &&
        box.x1 - box.x0 > 6,
    );
  for (const segment of segments) {
    for (const run of nameRuns(segment)) {
      if (isRoleRun(run)) continue;
      const box = union(run);
      if (anchors.some((anchor) => stacked(box, anchor) && !between(box, anchor))) {
        found.push({ text: textOf(run), kind: "name" });
      }
    }
    segment.forEach((word, i) => {
      if (!EMAIL.test(word.text) || i === 0) return;
      const before = nameRuns(segment.slice(0, i)).pop();
      if (before && before[before.length - 1] === segment[i - 1]) found.push({ text: textOf(before), kind: "name" });
    });
  }

  // Name columns and form fields: what sits under a "Name" / "Employee" / "Guardian's Name" label, left-aligned with
  // it, down to the first thing that is not a name (in a form that is the next field's label).
  for (const header of segments) {
    if (!isNameLabel(header)) continue;
    const head = union(header);
    const below = segments
      .filter((segment) => {
        const box = union(segment);
        return box.y0 > head.y1 - 2 && box.y0 - head.y1 < 900 && Math.abs(box.x0 - head.x0) <= 25;
      })
      .sort((a, b) => a[0].y0 - b[0].y0);
    for (const segment of below) {
      const run = nameRuns(segment)[0];
      if (!run || run.length !== segment.length || isRoleRun(run)) break;
      found.push({ text: textOf(run), kind: "name" });
    }
  }
  return found;
}

/** "Name", "Employee", or any short "… Name" label except things like "Company Name" or "Bank Name". */
function isNameLabel(segment: OcrWord[]) {
  if (segment.length > 3) return false;
  const words = segment.map((word) => norm(word.text));
  if (NAME_LABELS.has(words.join(" "))) return true;
  return words.length >= 2 && words[words.length - 1] === "name" && !NOT_PERSON.has(words[words.length - 2]);
}

export function detectPersonalDetails(screen: ScreenText): Found[] {
  const byKey = new Map<string, Found>();
  for (const frame of screen.frames) {
    for (const item of detectInFrame(frame.lines)) {
      const key = `${item.kind}:${item.text.toLowerCase()}`;
      if (item.text.length >= 2 && !byKey.has(key)) byKey.set(key, item);
    }
  }
  const items = [...byKey.values()];
  // "Sam" is covered by "Sam Lee": every word of a name is matched on its own anyway.
  const names = items.filter((item) => item.kind === "name").map((item) => item.text.toLowerCase().split(" "));
  return items.filter((item) => {
    if (item.kind !== "name") return true;
    const tokens = item.text.toLowerCase().split(" ");
    return !names.some((other) => other.length > tokens.length && tokens.every((token) => other.includes(token)));
  });
}

/** After analysis: replace the auto-found items, keeping the user's own items and unticked choices. */
export async function updateAutoItems(id: string, screen: ScreenText) {
  const current = await readPrivacy(id);
  const unticked = new Set(
    current.items.filter((item) => !item.hidden).map((item) => `${item.kind}:${item.text.toLowerCase()}`),
  );
  const user = current.items.filter((item) => item.source === "user");
  const userKeys = new Set(user.map((item) => item.text.toLowerCase()));
  const auto = detectPersonalDetails(screen)
    .filter((item) => !userKeys.has(item.text.toLowerCase()))
    .map<PrivacyItem>((item) => ({
      id: crypto.randomUUID(),
      text: item.text,
      kind: item.kind,
      source: "auto",
      hidden: !unticked.has(`${item.kind}:${item.text.toLowerCase()}`),
    }));
  await writePrivacy(id, { enabled: current.enabled, items: [...auto, ...user] });
}

// ---- Where each item is on screen --------------------------------------------

function editDistanceAtMostOne(a: string, b: string) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** OCR misreads a letter now and then; allow one wrong letter in longer words. */
function sameWord(ocr: string, wanted: string) {
  return ocr === wanted || (wanted.length >= 5 && editDistanceAtMostOne(ocr, wanted));
}

/** Word boxes in one OCR line that show `item`. Names match word by word and take in a following surname. */
function matchesInLine(line: OcrWord[], item: PrivacyItem): OcrBox[] {
  const words = line.map((word) => norm(word.text));
  const matches: OcrBox[] = [];
  if (item.kind === "name") {
    const tokens = item.text
      .split(/\s+/)
      .map(norm)
      .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
    const hit = words.map((word) => tokens.some((token) => sameWord(word, token)));
    for (let i = 0; i < line.length; i++) {
      if (!hit[i] || (i > 0 && hit[i - 1])) continue;
      let start = i;
      let end = i;
      while (end + 1 < line.length && hit[end + 1]) end++;
      for (let k = 0; k < 2 && start > 0 && isNameWord(line[start - 1].text) && line[start].x0 - line[start - 1].x1 < 15; k++) start--;
      for (let k = 0; k < 2 && end + 1 < line.length && isNameWord(line[end + 1].text) && line[end + 1].x0 - line[end].x1 < 15; k++) end++;
      matches.push(union(line.slice(start, end + 1)));
    }
    return matches;
  }
  const tokens = item.text.split(/\s+/).map(norm).filter(Boolean);
  if (!tokens.length) return matches;
  for (let i = 0; i + tokens.length <= words.length; i++) {
    if (tokens.every((token, k) => sameWord(words[i + k], token))) {
      matches.push(union(line.slice(i, i + tokens.length)));
    }
  }
  // An email can also appear inside a longer OCR word.
  if (item.kind === "email" && !matches.length) {
    line.forEach((word, i) => {
      if (words[i].includes(tokens[0])) matches.push(word);
    });
  }
  return matches;
}

/** The time around an OCR frame when the screen showed the same thing (including the changes either side). */
function stillWindow(t: number, screen: ScreenText) {
  let start = 0;
  let end = screen.durationMs;
  for (const change of screen.changes) {
    if (change.startMs <= t) start = change.startMs;
    else {
      end = change.settledMs;
      break;
    }
  }
  return { start: Math.max(0, start - PAD_MS), end: Math.min(screen.durationMs, end + PAD_MS) };
}

function similarBox(a: OcrBox, b: OcrBox) {
  const tolerance = Math.max(8, (a.y1 - a.y0) / 2);
  return (
    Math.abs((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) <= Math.max(tolerance, (a.x1 - a.x0) / 4) &&
    Math.abs((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2) <= tolerance
  );
}

export function findOccurrences(screen: ScreenText, item: PrivacyItem) {
  const hits: { box: OcrBox; t: number }[] = [];
  for (const frame of screen.frames) {
    for (const line of frame.lines) for (const box of matchesInLine(line, item)) hits.push({ box, t: frame.t });
  }
  return hits;
}

function toRegion(itemId: string, box: OcrBox, pad: number, startMs: number, endMs: number, screen: ScreenText) {
  const x0 = Math.max(0, Math.floor(box.x0 - pad));
  const y0 = Math.max(0, Math.floor(box.y0 - pad));
  const x1 = Math.min(screen.width, Math.ceil(box.x1 + pad));
  const y1 = Math.min(screen.height, Math.ceil(box.y1 + pad));
  if (x1 - x0 < 4 || y1 - y0 < 4 || endMs < startMs) return null;
  const region: BlurRegion = {
    itemId,
    x: x0,
    y: y0,
    w: x1 - x0,
    h: y1 - y0,
    startMs: Math.max(0, Math.round(startMs)),
    endMs: Math.min(screen.durationMs, Math.round(endMs)),
  };
  return region;
}

/** Without motion data: one still box per place, from the change before an OCR frame to the change after it. */
function stillRegions(screen: ScreenText, items: PrivacyItem[]): BlurRegion[] {
  const regions: BlurRegion[] = [];
  for (const item of items) {
    const spans = findOccurrences(screen, item)
      .map(({ box, t }) => ({ box, ...stillWindow(t, screen) }))
      .sort((a, b) => a.start - b.start);
    const merged: typeof spans = [];
    for (const span of spans) {
      const same = merged.find((other) => similarBox(other.box, span.box) && span.start - other.end <= BRIDGE_MS);
      if (same) {
        same.box = union([same.box, span.box]);
        same.end = Math.max(same.end, span.end);
      } else merged.push({ ...span });
    }
    for (const span of merged) {
      const region = toRegion(item.id, span.box, PAD_PX, span.start, span.end, screen);
      if (region) regions.push(region);
    }
  }
  return regions;
}

// ---- Following text while the screen moves -----------------------------------

/** Extra margin around a box while it moves. */
const MOTION_PAD_PX = 4;
/** Consecutive boxes of a moving detail are merged while that grows the box by at most this much (fewer boxes). */
const MERGE_SLACK_PX = 10;
/** Share of a box that measured movement must account for; below it the text was replaced or left the screen. */
const MIN_COVER = 0.3;
/** Farthest a tile can move in one frame (the motion search range plus a tile), in video pixels. */
const MAX_STEP_PX = 170;

interface Motion {
  frames: DecodedMotionFrame[];
  cols: number;
  rows: number;
  tileW: number;
  tileH: number;
  frameMs: number;
}

interface Key {
  t: number;
  box: OcrBox;
}

function motionFor(field: MotionField, screen: ScreenText): Motion {
  return {
    frames: decodeMotion(field),
    cols: field.cols,
    rows: field.rows,
    tileW: (field.tile * screen.width) / field.width,
    tileH: (field.tile * screen.height) / field.height,
    frameMs: 1000 / field.fps,
  };
}

const area = (box: OcrBox) => Math.max(0, box.x1 - box.x0) * Math.max(0, box.y1 - box.y0);
const shift = (box: OcrBox, dx: number, dy: number) => ({ x0: box.x0 + dx, y0: box.y0 + dy, x1: box.x1 + dx, y1: box.y1 + dy });
const sameBox = (a: OcrBox, b: OcrBox) => Math.abs(a.x0 - b.x0) < 0.5 && Math.abs(a.y0 - b.y0) < 0.5;

function overlap(a: OcrBox, b: OcrBox) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return w > 0 && h > 0 ? w * h : 0;
}

function tileRect(motion: Motion, col: number, row: number): OcrBox {
  return { x0: col * motion.tileW, y0: row * motion.tileH, x1: (col + 1) * motion.tileW, y1: (row + 1) * motion.tileH };
}

function onScreenBox(motion: Motion, box: OcrBox): OcrBox {
  const width = motion.cols * motion.tileW;
  const height = motion.rows * motion.tileH;
  return { x0: Math.max(0, box.x0), y0: Math.max(0, box.y0), x1: Math.min(width, box.x1), y1: Math.min(height, box.y1) };
}

/** The movement that most of the box agrees on (tiles within 2 px count as the same movement). */
function agreed(votes: { dx: number; dy: number; w: number }[]) {
  let best = votes[0];
  let bestWeight = -1;
  for (const vote of votes) {
    let weight = 0;
    for (const other of votes) if (Math.abs(other.dx - vote.dx) <= 2 && Math.abs(other.dy - vote.dy) <= 2) weight += other.w;
    if (weight > bestWeight) {
      bestWeight = weight;
      best = vote;
    }
  }
  let dx = 0;
  let dy = 0;
  for (const other of votes) {
    if (Math.abs(other.dx - best.dx) > 2 || Math.abs(other.dy - best.dy) > 2) continue;
    dx += other.dx * other.w;
    dy += other.dy * other.w;
  }
  return { dx: dx / bestWeight, dy: dy / bestWeight, weight: bestWeight };
}

/** Where `box` is after `frame`, or null when its content was replaced or left the screen. */
function stepForward(motion: Motion, frame: DecodedMotionFrame, box: OcrBox): OcrBox | null {
  const visible = onScreenBox(motion, box);
  const total = area(visible);
  if (total < area(box) * MIN_COVER) return null;
  const c0 = Math.max(0, Math.floor(visible.x0 / motion.tileW));
  const c1 = Math.min(motion.cols - 1, Math.floor((visible.x1 - 0.01) / motion.tileW));
  const r0 = Math.max(0, Math.floor(visible.y0 / motion.tileH));
  const r1 = Math.min(motion.rows - 1, Math.floor((visible.y1 - 0.01) / motion.tileH));
  const votes: { dx: number; dy: number; w: number }[] = [];
  let lost = 0;
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const w = overlap(tileRect(motion, col, row), visible);
      if (!w) continue;
      const index = row * motion.cols + col;
      const state = frame.state[index];
      if (state === FLAT) continue;
      if (state === LOST) lost += w;
      else votes.push(state === MOVED ? { dx: frame.dx[index], dy: frame.dy[index], w } : { dx: 0, dy: 0, w });
    }
  }
  if (!votes.length) return lost ? null : box;
  const best = agreed(votes);
  if (best.weight < total * MIN_COVER && lost >= total * MIN_COVER) return null;
  return shift(box, best.dx, best.dy);
}

/** Where the content of `box` was before `frame`, or null when it was not on screen yet. */
function stepBackward(motion: Motion, frame: DecodedMotionFrame, box: OcrBox): OcrBox | null {
  const visible = onScreenBox(motion, box);
  const total = area(visible);
  if (total < area(box) * MIN_COVER) return null;
  const c0 = Math.max(0, Math.floor((visible.x0 - MAX_STEP_PX) / motion.tileW));
  const c1 = Math.min(motion.cols - 1, Math.floor((visible.x1 + MAX_STEP_PX) / motion.tileW));
  const r0 = Math.max(0, Math.floor((visible.y0 - MAX_STEP_PX) / motion.tileH));
  const r1 = Math.min(motion.rows - 1, Math.floor((visible.y1 + MAX_STEP_PX) / motion.tileH));
  const votes: { dx: number; dy: number; w: number }[] = [];
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const index = row * motion.cols + col;
      const state = frame.state[index];
      if (state === FLAT || state === LOST) continue;
      const dx = state === MOVED ? frame.dx[index] : 0;
      const dy = state === MOVED ? frame.dy[index] : 0;
      const w = overlap(shift(tileRect(motion, col, row), dx, dy), visible);
      if (w) votes.push({ dx, dy, w });
    }
  }
  if (!votes.length) return null;
  const best = agreed(votes);
  if (best.weight < total * MIN_COVER) return null;
  return shift(box, -best.dx, -best.dy);
}

/** Index of the first motion frame later than `t`. */
function firstAfter(frames: DecodedMotionFrame[], t: number) {
  let lo = 0;
  let hi = frames.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Follows a box forward from `start` through frames up to `until`. `lostAt`: when its text went away. */
function followForward(motion: Motion, start: Key, until: number) {
  const keys: Key[] = [start];
  let box = start.box;
  for (let i = firstAfter(motion.frames, start.t); i < motion.frames.length && motion.frames[i].t <= until; i++) {
    const frame = motion.frames[i];
    const next = stepForward(motion, frame, box);
    if (!next) return { keys, lostAt: frame.t };
    if (!sameBox(next, box)) {
      keys.push({ t: frame.t - motion.frameMs, box }, { t: frame.t, box: next });
      box = next;
    }
  }
  return { keys, lostAt: null };
}

/** Follows a box back in time from `start` to `until`. Keys come out in time order. */
function followBackward(motion: Motion, start: Key, until: number) {
  const keys: Key[] = [start];
  let box = start.box;
  for (let i = firstAfter(motion.frames, start.t) - 1; i >= 0 && motion.frames[i].t > until; i--) {
    const frame = motion.frames[i];
    const previous = stepBackward(motion, frame, box);
    if (!previous) return { keys: keys.reverse(), lostAt: frame.t };
    if (!sameBox(previous, box)) {
      keys.push({ t: frame.t, box }, { t: frame.t - motion.frameMs, box: previous });
      box = previous;
    }
  }
  return { keys: keys.reverse(), lostAt: null };
}

/** The screen change around `t` (or `t` itself), so a box whose text went away stays until the screen settles. */
function changeAround(screen: ScreenText, t: number) {
  const change = screen.changes.find((c) => c.startMs - 200 <= t && t <= c.settledMs + 200);
  return change ? { start: change.startMs, settled: change.settledMs } : { start: t, settled: t };
}

/** Moves a followed track so it ends exactly on the box OCR found there, spreading the correction along the way. */
function correctDrift(keys: Key[], target: OcrBox): Key[] {
  const last = keys[keys.length - 1].box;
  const lengths = [0];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1].box;
    const b = keys[i].box;
    lengths.push(lengths[i - 1] + Math.hypot(b.x0 - a.x0, b.y0 - a.y0));
  }
  const total = lengths[lengths.length - 1];
  if (total < 1) return keys;
  return keys.map((key, i) => {
    const f = lengths[i] / total;
    return {
      t: key.t,
      box: {
        x0: key.box.x0 + (target.x0 - last.x0) * f,
        y0: key.box.y0 + (target.y0 - last.y0) * f,
        x1: key.box.x1 + (target.x1 - last.x1) * f,
        y1: key.box.y1 + (target.y1 - last.y1) * f,
      },
    };
  });
}

/** Turns a followed track into blur boxes: one box while still, short boxes covering each step while moving. */
function regionsFromKeys(itemId: string, keys: Key[], screen: ScreenText): BlurRegion[] {
  const segments: { box: OcrBox; start: number; end: number; moving: boolean; maxW: number; maxH: number }[] = [];
  for (let i = 0; i + 1 < keys.length; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    const box = union([a.box, b.box]);
    const segment = { box, start: a.t, end: Math.max(a.t, b.t), moving: !sameBox(a.box, b.box), maxW: box.x1 - box.x0, maxH: box.y1 - box.y0 };
    const current = segments[segments.length - 1];
    const merged = current && union([current.box, box]);
    if (
      current &&
      merged.x1 - merged.x0 <= Math.max(current.maxW, segment.maxW) + MERGE_SLACK_PX &&
      merged.y1 - merged.y0 <= Math.max(current.maxH, segment.maxH) + MERGE_SLACK_PX
    ) {
      current.box = merged;
      current.end = Math.max(current.end, segment.end);
      current.moving ||= segment.moving;
      current.maxW = Math.max(current.maxW, segment.maxW);
      current.maxH = Math.max(current.maxH, segment.maxH);
    } else segments.push(segment);
  }
  const regions: BlurRegion[] = [];
  segments.forEach((segment, i) => {
    const startPad = i === 0 ? PAD_MS : 20;
    const endPad = i === segments.length - 1 ? PAD_MS : 20;
    const pad = PAD_PX + (segment.moving ? MOTION_PAD_PX : 0);
    const region = toRegion(itemId, segment.box, pad, segment.start - startPad, segment.end + endPad, screen);
    if (region) regions.push(region);
  });
  return regions;
}

/**
 * With motion data: every place OCR saw a detail is followed frame by frame back to the previous OCR frame and on to
 * the next one, so the box moves with the text when the page scrolls or the layout shifts.
 */
function trackedRegions(screen: ScreenText, motion: Motion, items: PrivacyItem[]): BlurRegion[] {
  const regions: BlurRegion[] = [];
  const frames = [...screen.frames].sort((a, b) => a.t - b.t);
  for (const item of items) {
    const sightings = frames.map((frame) => frame.lines.flatMap((line) => matchesInLine(line, item)));
    const reached = new Set<string>();
    frames.forEach((frame, f) => {
      const previousT = f > 0 ? frames[f - 1].t : 0;
      const nextT = f + 1 < frames.length ? frames[f + 1].t : screen.durationMs;
      sightings[f].forEach((box, b) => {
        const start = { t: frame.t, box };

        const forward = followForward(motion, start, nextT);
        let after = forward.keys;
        let end = nextT;
        if (forward.lostAt !== null) end = Math.min(nextT, changeAround(screen, forward.lostAt).settled);
        else if (f + 1 < frames.length) {
          const last = after[after.length - 1].box;
          const hit = sightings[f + 1].findIndex((other) => similarBox(other, last));
          if (hit >= 0) {
            reached.add(`${f + 1}:${hit}`);
            after = correctDrift(after, sightings[f + 1][hit]);
          }
        }
        after.push({ t: end, box: after[after.length - 1].box });

        let before: Key[] = [];
        if (!reached.has(`${f}:${b}`)) {
          const backward = followBackward(motion, start, f > 0 ? previousT : -1);
          const from = backward.lostAt !== null ? Math.max(previousT, changeAround(screen, backward.lostAt).start) : previousT;
          before = [{ t: from, box: backward.keys[0].box }, ...backward.keys.slice(0, -1)];
        }
        regions.push(...regionsFromKeys(item.id, [...before, ...after], screen));
      });
    });
  }
  return regions;
}

export function blurRegions(screen: ScreenText, items: PrivacyItem[], field?: MotionField | null): BlurRegion[] {
  return field ? trackedRegions(screen, motionFor(field, screen), items) : stillRegions(screen, items);
}

export async function privacyView(id: string): Promise<PrivacyView> {
  const [settings, screen, field] = await Promise.all([readPrivacy(id), readScreenText(id), readMotion(id)]);
  const regions = screen ? blurRegions(screen, settings.items, field) : [];
  return {
    enabled: settings.enabled,
    scanned: Boolean(screen),
    items: settings.items.map((item) => ({
      ...item,
      count: screen ? new Set(findOccurrences(screen, item).map((hit) => hit.t)).size : 0,
    })),
    regions,
  };
}

/** Regions for the final video: hidden items only, nothing when the user turned hiding off. */
export async function videoBlurRegions(id: string) {
  const [settings, screen] = await Promise.all([readPrivacy(id), readScreenText(id)]);
  if (!settings.enabled || !screen) return [];
  return blurRegions(
    screen,
    settings.items.filter((item) => item.hidden),
    await ensureMotion(id, screen),
  );
}

// ---- Text -------------------------------------------------------------------

const PLACEHOLDER: Record<PrivacyKind, string> = {
  name: "the person",
  email: "the email address",
  phone: "the phone number",
  id: "the ID number",
  other: "this detail",
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordPattern = (text: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(text)}(?![\\p{L}\\p{N}])`, "giu");

/** Replaces hidden details (and any email or phone number) with neutral words such as "the person". */
export function redactText(text: string, items: PrivacyItem[]) {
  let out = text;
  const hidden = items.filter((item) => item.hidden).sort((a, b) => b.text.length - a.text.length);
  for (const item of hidden) {
    out = out.replace(wordPattern(item.text), PLACEHOLDER[item.kind]);
    if (item.kind !== "name") continue;
    for (const token of item.text.split(/\s+/).map(bare)) {
      if (token.length >= 3 && !STOP_WORDS.has(token.toLowerCase())) out = out.replace(wordPattern(token), PLACEHOLDER.name);
    }
  }
  out = out
    .replace(EMAIL_GLOBAL, PLACEHOLDER.email)
    .replace(PHONE_GLOBAL, (match) => (isPhoneText(match) ? PLACEHOLDER.phone : match))
    .replace(/\bthe person(?:\s+the person)+/gi, PLACEHOLDER.name)
    .replace(/(^|[.!?:]\s+)the (person|email address|phone number|ID number)/g, (_m, lead: string, rest: string) => `${lead}The ${rest}`);
  return out;
}

export function redactSegments(segments: ScriptSegment[], items: PrivacyItem[]) {
  return segments.map((segment) => ({
    ...segment,
    subtitle: redactText(segment.subtitle, items),
    narration: redactText(segment.narration, items),
  }));
}

/** When hiding is on, removes hidden details from the saved script (the user re-approves via Create Video). */
export async function applyPrivacyToScript(id: string): Promise<Script | null> {
  const [settings, script] = await Promise.all([readPrivacy(id), readScript(id)]);
  if (!script || !settings.enabled) return script;
  const segments = redactSegments(script.segments, settings.items);
  if (JSON.stringify(segments) === JSON.stringify(script.segments)) return script;
  const updated: Script = { ...script, segments, approved: false, approvedAt: null, updatedAt: new Date().toISOString() };
  await writeScript(id, updated);
  return updated;
}

const KINDS: PrivacyKind[] = ["name", "email", "phone", "id", "other"];

/** Saves the toggle and the reviewed list. Unknown ids become the user's own items. */
export async function savePrivacy(id: string, body: unknown) {
  const input = (body ?? {}) as { enabled?: unknown; items?: unknown };
  const current = await readPrivacy(id);
  const known = new Map(current.items.map((item) => [item.id, item]));
  const items: PrivacyItem[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(input.items) ? input.items.slice(0, 500) : current.items) {
    const value = raw as Partial<PrivacyItem>;
    const text = typeof value.text === "string" ? value.text.replace(/\s+/g, " ").trim().slice(0, 120) : "";
    if (text.length < 2 || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    const existing = typeof value.id === "string" ? known.get(value.id) : undefined;
    items.push({
      id: existing?.id ?? crypto.randomUUID(),
      text,
      kind: KINDS.includes(value.kind as PrivacyKind) ? (value.kind as PrivacyKind) : "other",
      source: existing?.source ?? "user",
      hidden: value.hidden !== false,
    });
  }
  const enabled = typeof input.enabled === "boolean" ? input.enabled : current.enabled;
  await writePrivacy(id, { enabled, items });
  await applyPrivacyToScript(id);
  return privacyView(id);
}

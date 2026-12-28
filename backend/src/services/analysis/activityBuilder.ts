import type { Activity, FrameText, Step } from "../../../../shared/pipelineTypes.js";
import type { ClickEvent, NavigationEvent } from "../../types.js";
import { cleanOcrText, isReadable, type OcrLine } from "./ocr.js";

export interface OcrFrame {
  t: number;
  /** Scene frames show a settled screen; click frames are only used to identify click targets. */
  purpose: "scene" | "before-click";
  lines: OcrLine[];
}

export interface BuildInput {
  clicks: ClickEvent[];
  navigation: NavigationEvent[];
  frames: OcrFrame[];
  durationMs: number;
  video: { width: number; height: number };
}

const FIELD_WORDS = /password|user ?name|e-?mail|company code|\bcode\b|phone|mobile|search|first name|last name|full name|address|\bfield$/i;
const DOUBLE_CLICK_MS = 700;
const CAUSE_WINDOW_MS = 4000;
const MIN_CONFIDENCE = 70;

const key = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function titleCase(text: string) {
  return text.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase());
}

export function joinList(items: string[]) {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "/hr/candidates" -> "Candidates"; the site root -> "Home". */
export function pageNameFromUrl(url: string) {
  try {
    const segments = new URL(url).pathname
      .split("/")
      .filter((segment) => segment && !/^\d+$/.test(segment) && !/^[0-9a-f-]{16,}$/i.test(segment));
    const last = segments[segments.length - 1];
    return last ? titleCase(decodeURIComponent(last).replace(/[-_]+/g, " ")) : "Home";
  } catch {
    return "";
  }
}

/** "Candidates · TalentHub" -> "Candidates". A bare app name (no separator) says nothing about the page. */
function pageNameFromTitle(title: string) {
  const parts = title.split(/\s+[·|–—-]\s+/);
  return parts.length > 1 ? parts[0].trim() : "";
}

function headingOf(lines: OcrLine[], height: number) {
  let best: { text: string; size: number } | null = null;
  for (const line of lines) {
    if (line.confidence < MIN_CONFIDENCE || line.y0 > height * 0.45) continue;
    const text = cleanOcrText(line.text);
    if (!isReadable(text) || text.length > 40) continue;
    const size = line.y1 - line.y0;
    if (!best || size > best.size) best = { text, size };
  }
  return best?.text ?? "";
}

function readableLines(lines: OcrLine[]) {
  return lines
    .filter((line) => line.confidence >= MIN_CONFIDENCE + 5)
    .map((line) => cleanOcrText(line.text))
    .filter((text) => isReadable(text) && text.length <= 60)
    .slice(0, 12);
}

/** Text under or next to a point, used when the DOM gave no label for a click. */
function textNear(lines: OcrLine[], x: number, y: number) {
  let best: { text: string; distance: number } | null = null;
  for (const line of lines) {
    if (line.confidence < 60) continue;
    const text = cleanOcrText(line.text);
    if (!isReadable(text) || text.length > 40) continue;
    const dx = Math.max(line.x0 - x, 0, x - line.x1);
    const dy = Math.max(line.y0 - y, 0, y - line.y1);
    const distance = Math.hypot(dx, dy);
    if (distance <= 30 && (!best || distance < best.distance)) best = { text, distance };
  }
  return best?.text ?? "";
}

function fieldName(label: string) {
  return label.replace(/\s+field$/i, "").trim();
}

function clickKind(click: ClickEvent): "click" | "input" {
  if (click.kind) return click.kind === "input" ? "input" : "click";
  return FIELD_WORDS.test(click.label) ? "input" : "click";
}

interface PageMark {
  t: number;
  name: string;
}

/**
 * Pages come from recorded URL changes. URL paths are preferred over headings because headings
 * often contain personal names ("Good morning, …"). OCR headings are too noisy to name pages.
 * Destinations reach the script writer, so they must stay free of personal data.
 */
function pageTimeline(navigation: NavigationEvent[]): PageMark[] {
  const marks: PageMark[] = [];
  for (const nav of navigation) {
    const name = pageNameFromUrl(nav.url) || nav.heading || pageNameFromTitle(nav.title);
    const previous = marks[marks.length - 1];
    if (!name || (previous && key(previous.name) === key(name))) continue;
    marks.push({ t: nav.t, name });
  }
  return marks;
}

function pageAt(marks: PageMark[], t: number) {
  let name = "";
  for (const mark of marks) {
    if (mark.t > t) break;
    name = mark.name;
  }
  return name;
}

function stepTitle(step: Step) {
  if (step.kind === "fill") {
    return step.fields.length ? `Enter ${joinList(step.fields)}` : "Enter the required details";
  }
  if (step.kind === "page") return `Go to ${step.destination}`;
  if (step.target && step.destination && key(step.target) === key(step.destination)) return `Open ${step.destination}`;
  if (step.target) return `Click ${step.target}`;
  if (step.destination) return `Open ${step.destination}`;
  return "Click the highlighted item";
}

export function buildAnalysis(input: BuildInput) {
  const { width, height } = input.video;
  const sceneFrames = input.frames.filter((frame) => frame.purpose === "scene").sort((a, b) => a.t - b.t);
  const frameTexts: FrameText[] = sceneFrames.map((frame) => ({
    t: frame.t,
    heading: headingOf(frame.lines, height),
    texts: readableLines(frame.lines),
  }));
  const marks = pageTimeline(input.navigation);

  const activities: Activity[] = [];
  let lastClick: ClickEvent | null = null;
  for (const click of [...input.clicks].sort((a, b) => a.t - b.t)) {
    const isRepeat =
      lastClick &&
      click.t - lastClick.t < DOUBLE_CLICK_MS &&
      Math.hypot(click.x - lastClick.x, click.y - lastClick.y) < 10;
    lastClick = click;
    if (isRepeat) continue;

    let label = fieldName(click.label);
    if (!label) {
      const x = click.vw ? (click.x / click.vw) * width : click.x;
      const y = click.vh ? (click.y / click.vh) * height : click.y;
      const before = input.frames
        .filter((frame) => frame.t <= click.t + 100)
        .sort((a, b) => b.t - a.t)[0];
      if (before) label = textNear(before.lines, x, y);
    }

    activities.push({
      id: "",
      t: click.t,
      kind: clickKind(click),
      label,
      page: pageAt(marks, click.t),
      uncertain: !label,
    });
  }

  for (const mark of marks.slice(1)) {
    activities.push({ id: "", t: mark.t, kind: "page", label: mark.name, page: mark.name, uncertain: false });
  }

  activities.sort((a, b) => a.t - b.t);
  activities.forEach((activity, i) => (activity.id = `a${i + 1}`));

  const steps: Step[] = [];
  let lastT = -Infinity;
  for (const activity of activities) {
    const current = steps[steps.length - 1];
    if (activity.kind === "input") {
      if (current?.kind === "fill" && !current.destination && current.page === activity.page) {
        if (activity.label && !current.fields.includes(activity.label)) current.fields.push(activity.label);
        current.activityIds.push(activity.id);
        current.uncertain ||= activity.uncertain;
      } else {
        steps.push(newStep(activity, "fill", { fields: activity.label ? [activity.label] : [] }));
      }
    } else if (activity.kind === "click") {
      steps.push(newStep(activity, "click", { target: activity.label }));
    } else if (current && current.kind !== "page" && !current.destination && activity.t - lastT <= CAUSE_WINDOW_MS) {
      current.destination = activity.label;
      current.activityIds.push(activity.id);
    } else {
      steps.push(newStep(activity, "page", { destination: activity.label }));
    }
    lastT = activity.t;
  }

  steps.forEach((step, i) => {
    step.id = `s${i + 1}`;
    step.endT = steps[i + 1]?.t ?? input.durationMs;
    step.title = stepTitle(step);
  });

  return { frames: frameTexts, activities, steps };
}

function newStep(activity: Activity, kind: Step["kind"], extra: Partial<Step>): Step {
  return {
    id: "",
    t: activity.t,
    endT: activity.t,
    kind,
    title: "",
    page: activity.kind === "page" ? "" : activity.page,
    fields: [],
    target: "",
    destination: "",
    activityIds: [activity.id],
    uncertain: activity.uncertain,
    ...extra,
  };
}

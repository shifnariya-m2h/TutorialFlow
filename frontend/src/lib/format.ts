export function formatDuration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/** "01:23.4" — a time with tenths when there are any, for editable time fields. */
export function formatTimeInput(ms: number) {
  const tenths = Math.floor((Math.max(0, ms) % 1000) / 100);
  return tenths ? `${formatDuration(ms)}.${tenths}` : formatDuration(ms);
}

/** "1:23", "01:23.4" or "83.4" (seconds) to ms; null when it is not a time. */
export function parseTimeInput(value: string): number | null {
  const match = /^\s*(?:(\d+):)?(\d+(?:\.\d+)?)\s*$/.exec(value);
  if (!match) return null;
  const minutes = Number(match[1] ?? 0);
  const seconds = Number(match[2]);
  if (match[1] !== undefined && seconds >= 60) return null;
  return Math.round((minutes * 60 + seconds) * 1000);
}

/** "Today, 11:05 AM", "Yesterday, 4:12 PM", otherwise "28 Dec 2026, 11:05 AM". */
export function formatRelativeDate(value: string) {
  const date = new Date(value);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return `${date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}, ${time}`;
}

export function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

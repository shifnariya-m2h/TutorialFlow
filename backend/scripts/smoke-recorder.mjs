// End-to-end check of the recorder: open a URL, record some clicks, pause, resume, stop.
// Usage (backend running): node scripts/smoke-recorder.mjs [url]
import puppeteer from "puppeteer-core";

const API = "http://localhost:3001/api";
const url = process.argv[2] || "http://localhost:5173/login";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path}: ${json.error}`);
  return json;
}

const tutorial = await call("/tutorials", { name: "Recorder smoke test" });
await call("/recorder/open", { url });
await sleep(2500);

const browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9333", defaultViewport: null });
const pages = await browser.pages();
const page = pages.find((p) => p.url().startsWith(url.split("/").slice(0, 3).join("/")));
if (!page) throw new Error("Recorder page not found");

await call("/recorder/start", { tutorialId: tutorial.id });
await sleep(800);

const { w, h } = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
const targets = [
  [w * 0.25, h * 0.3],
  [w * 0.7, h * 0.4],
  [w * 0.5, h * 0.75],
];
for (const [x, y] of targets) {
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.click(x, y);
  await sleep(900);
}

await call("/recorder/pause", {});
await page.mouse.click(w * 0.1, h * 0.1);
await sleep(1000);
await call("/recorder/resume", {});
await page.mouse.click(w * 0.6, h * 0.2);
await sleep(800);

const stopStarted = Date.now();
const result = await call("/recorder/stop", {});
console.log(`Stop + video build took ${Date.now() - stopStarted} ms`);
const clicks = await call(`/tutorials/${tutorial.id}/clicks`);
await browser.disconnect();

console.log(JSON.stringify({ tutorial: result, clicks }, null, 2));
if (clicks.length !== 4) throw new Error(`Expected 4 clicks (one was during pause), got ${clicks.length}`);
console.log("SMOKE OK");

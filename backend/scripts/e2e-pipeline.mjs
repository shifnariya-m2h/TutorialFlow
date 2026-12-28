// Full pipeline check against local OfficeKit (the test site): record (login → TalentHub → Candidates),
// analyse, script, approve, voice, render. Usage (backend + OfficeKit running):
//   node scripts/e2e-pipeline.mjs
import puppeteer from "puppeteer-core";

const API = "http://localhost:3001/api";
const SITE = "http://localhost:5173/login";
const LOGIN = { company: "1404", username: "10299", password: "123" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function call(path, body, method) {
  const res = await fetch(`${API}${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = res.status === 204 ? {} : await res.json();
  if (!res.ok) throw new Error(`${path}: ${json.error}`);
  return json;
}

async function waitForJob(id) {
  for (;;) {
    await sleep(1500);
    const tutorial = await call(`/tutorials/${id}`);
    if (!tutorial.job) {
      if (tutorial.status === "failed") throw new Error(tutorial.error);
      return tutorial;
    }
    console.log(`  ${Math.round(tutorial.job.progress * 100)}% ${tutorial.job.message}`);
  }
}

const tutorial = await call("/tutorials", { name: "Open TalentHub Candidates" });
console.log("tutorial", tutorial.id);
await call("/recorder/open", { url: SITE });
await sleep(2500);

const browser = await puppeteer.connect({ browserURL: "http://127.0.0.1:9333", defaultViewport: null });
const page = (await browser.pages()).find((p) => p.url().startsWith("http://localhost:5173"));
if (!page) throw new Error("Recorder page not found");
const needsLogin = Boolean(await page.$("input[placeholder='Company Code']"));

await call("/recorder/start", { tutorialId: tutorial.id });
await sleep(1200);
if (needsLogin) {
  for (const [selector, value] of [
    ["input[placeholder='Company Code']", LOGIN.company],
    ["input[placeholder='Username']", LOGIN.username],
    ["input[type='password']", LOGIN.password],
  ]) {
    await page.click(selector);
    await page.type(selector, value, { delay: 60 });
    await sleep(700);
  }
  await page.click("button[type='submit']");
  await sleep(5000);
} else {
  console.log("Already signed in; skipping login steps");
}
await page.locator("::-p-text(TalentHub)").click();
await sleep(2000);
await page.locator("::-p-text(Candidates)").click();
await sleep(3000);
await call("/recorder/stop", {});
await browser.disconnect();

const clicks = await call(`/tutorials/${tutorial.id}/clicks`);
console.log("clicks:", clicks.map((c) => `${c.kind}:${c.label || "?"}@${c.path}`).join(" | "));

console.log("analyse…");
await call(`/tutorials/${tutorial.id}/analyse`, {});
await waitForJob(tutorial.id);
const analysis = await call(`/tutorials/${tutorial.id}/analysis`);
for (const step of analysis.steps) console.log(`  step ${step.t}ms [${step.kind}] ${step.title}${step.uncertain ? " (uncertain)" : ""}`);

const script = await call(`/tutorials/${tutorial.id}/script/generate`, {});
for (const segment of script.segments) console.log(`  ${segment.id}: ${segment.narration}`);
await call(`/tutorials/${tutorial.id}/script/approve`, {});

console.log("voice…");
await call(`/tutorials/${tutorial.id}/voice`, { voice: "am_michael", speed: 1 });
await waitForJob(tutorial.id);

console.log("render…");
await call(`/tutorials/${tutorial.id}/render`, {});
const done = await waitForJob(tutorial.id);
console.log("status:", done.status, done.stage);
console.log("E2E OK", tutorial.id);

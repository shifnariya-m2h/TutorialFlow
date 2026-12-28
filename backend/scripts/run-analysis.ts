// Runs local analysis for one tutorial and prints the steps. Usage: npx tsx scripts/run-analysis.ts <tutorialId>
import { runAnalysis } from "../src/services/analysis/index.js";

const id = process.argv[2];
if (!id) throw new Error("Pass a tutorial id.");
const started = Date.now();
const analysis = await runAnalysis(id, (progress, message) => console.log(`${Math.round(progress * 100)}% ${message}`));
console.log(`done in ${Date.now() - started} ms`);
for (const frame of analysis.frames) console.log(`frame ${frame.t}ms heading="${frame.heading}" | ${frame.texts.slice(0, 5).join(" / ")}`);
for (const activity of analysis.activities) console.log(`activity ${activity.t}ms ${activity.kind} "${activity.label}" page="${activity.page}"${activity.uncertain ? " (uncertain)" : ""}`);
for (const step of analysis.steps) console.log(`step ${step.t}-${step.endT}ms [${step.kind}] ${step.title}${step.uncertain ? " (uncertain)" : ""}`);

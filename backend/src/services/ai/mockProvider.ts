import type { ScriptDraft, ScriptProvider, ScriptRequest, ScriptStepInput } from "./types.js";

const CONNECTORS = ["Next", "Then", "After that", "Now"];
const PERSONAL_FIELDS = /password|user ?name|e-?mail|company code|\bcode\b|phone|mobile|name/i;

function spokenList(items: string[]) {
  if (items.length <= 2) return items.join(" and ");
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function lowerField(field: string) {
  return /^[A-Z0-9]{2,}$/.test(field) ? field : field.toLowerCase();
}

const same = (a: string, b: string) => a.toLowerCase().replace(/\W+/g, "") === b.toLowerCase().replace(/\W+/g, "");

function narrate(step: ScriptStepInput, connector: string) {
  if (step.kind === "custom") return `${connector}, ${step.title ? step.title[0].toLowerCase() + step.title.slice(1) : "continue"}.`;
  if (step.kind === "fill") {
    if (!step.fields.length || step.uncertain) return `${connector}, fill in the required details.`;
    const owner = step.fields.some((field) => PERSONAL_FIELDS.test(field)) ? "your" : "the";
    const sentence = `${connector}, enter ${owner} ${spokenList(step.fields.map(lowerField))}.`;
    return step.destination ? `${sentence} This opens the ${step.destination} page.` : sentence;
  }
  if (step.kind === "page") return `${connector}, go to the ${step.destination} page.`;
  if (!step.target || step.uncertain) {
    return step.destination
      ? `${connector}, open the ${step.destination} page.`
      : `${connector}, click the highlighted item on the screen.`;
  }
  if (step.destination && same(step.target, step.destination)) return `${connector}, open ${step.target}.`;
  if (step.destination) return `${connector}, click ${step.target} to open the ${step.destination} page.`;
  return `${connector}, click ${step.target}.`;
}

/** Template-based writer used until a Gemini key is configured. Fully offline. */
export const mockProvider: ScriptProvider = {
  id: "mock",
  label: "Built-in writer (offline)",
  async write({ goal, steps }: ScriptRequest): Promise<ScriptDraft> {
    return {
      intro: `Welcome to this tutorial. In this video, you will learn how to ${goal}.`,
      steps: steps.map((step, i) => {
        const connector =
          i === 0 ? "First" : i === steps.length - 1 && steps.length > 2 ? "Finally" : CONNECTORS[(i - 1) % CONNECTORS.length];
        return { id: step.id, narration: narrate(step, connector) };
      }),
      outro: `And that's it. You now know how to ${goal}.`,
    };
  },
};

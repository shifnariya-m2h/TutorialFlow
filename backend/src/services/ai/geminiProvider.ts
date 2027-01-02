import type { ScriptDraft, ScriptProvider, ScriptRequest } from "./types.js";

const INSTRUCTIONS = `You write narration for a short software or website tutorial video.
Rules:
- Clear, friendly, simple English. Second person, present tense.
- One or two short sentences per step. The narration must describe exactly that step.
- Do not invent steps, values, buttons or details that are not given.
- Never mention personal names or typed values.
- Steps marked "uncertain" should be described generically.
- Steps of kind "custom" were added by the user; describe them from their title only.
Return only JSON: {"intro": string, "steps": [{"id": string, "narration": string}], "outro": string}`;

/** Text-only Gemini writer. Receives step descriptions; never images. */
export function createGeminiProvider(apiKey: string, model: string): ScriptProvider {
  return {
    id: "gemini",
    label: `Gemini (${model})`,
    async write(request: ScriptRequest): Promise<ScriptDraft> {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [
              { role: "user", parts: [{ text: `${INSTRUCTIONS}\n\nTutorial:\n${JSON.stringify(request, null, 2)}` }] },
            ],
            generationConfig: { responseMimeType: "application/json", temperature: 0.6 },
          }),
          signal: AbortSignal.timeout(60000),
        },
      );
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 300);
        throw new Error(`Gemini request failed (${response.status}). ${detail}`);
      }

      const body = (await response.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
      let parsed: Partial<ScriptDraft>;
      try {
        parsed = JSON.parse(text) as Partial<ScriptDraft>;
      } catch {
        throw new Error("Gemini returned a response that was not valid JSON.");
      }
      return {
        intro: String(parsed.intro ?? ""),
        steps: Array.isArray(parsed.steps)
          ? parsed.steps.map((step) => ({ id: String(step.id), narration: String(step.narration ?? "") }))
          : [],
        outro: String(parsed.outro ?? ""),
      };
    },
  };
}


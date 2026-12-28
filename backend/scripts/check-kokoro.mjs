// Verifies Kokoro TTS runs in Node on this machine. Usage: node scripts/check-kokoro.mjs
import { env } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";
import path from "node:path";

env.cacheDir = path.resolve("data/models");
const started = Date.now();
const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
console.log(`model loaded in ${Date.now() - started} ms`);

for (const voice of ["af_heart", "am_michael"]) {
  const t = Date.now();
  const audio = await tts.generate("First, open the Employee Management section from the dashboard.", { voice });
  console.log(voice, `${Date.now() - t} ms`, `${(audio.audio.length / audio.sampling_rate).toFixed(2)} s audio @ ${audio.sampling_rate} Hz`);
}

import type { Tutorial } from "../types";

/** Where "Open" goes: recording first, then the single tutorial page. */
export function nextRoute(tutorial: Tutorial) {
  return tutorial.recordingFile ? `/tutorial/${tutorial.id}` : `/record/${tutorial.id}`;
}

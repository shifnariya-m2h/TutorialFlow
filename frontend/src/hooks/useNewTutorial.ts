import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { createTutorial } from "../lib/api";
import { errorMessage } from "../lib/format";

/** Creates an empty tutorial and opens its recording page. */
export function useNewTutorial(onError: (message: string) => void) {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  async function start() {
    setCreating(true);
    try {
      const tutorial = await createTutorial();
      navigate(`/record/${tutorial.id}`);
    } catch (err) {
      onError(errorMessage(err, "Could not create tutorial"));
      setCreating(false);
    }
  }

  return { start, creating };
}

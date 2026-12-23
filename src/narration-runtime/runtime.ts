import { NARRATION_DATA_ID } from "@/lib/narration/narration";
import type { NarrationData } from "@/lib/narration/narration-clip";

import { startNarration } from "./start-narration";

function readNarrationData() {
  const json = document.getElementById(NARRATION_DATA_ID)?.textContent;
  if (!json) {
    return null;
  }

  // Written into this same page by the narrate CLI, which checked it against narrationDataSchema - zod
  // here would add ~300 KB to every artifact
  const data: NarrationData = JSON.parse(json);
  return data;
}

const narrationData = readNarrationData();
if (narrationData) {
  startNarration(narrationData);
}

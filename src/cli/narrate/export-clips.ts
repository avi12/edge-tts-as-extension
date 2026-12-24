import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import type { RecordedClip } from "@/lib/narration/record-clip";

// Ours: enough of the first spoken words to tell the exported clips apart in a Manim script, with
// everything that is not a plain lower-case word character folded away so the name is a safe file name
const SLUG_LENGTH = 40;
const NON_SLUG_CHARACTERS = /[^a-z0-9]+/g;
const SURROUNDING_DASHES = /^-|-$/g;

function toSlug(text: string) {
  return text.toLowerCase().replace(NON_SLUG_CHARACTERS, "-").slice(0, SLUG_LENGTH).replace(SURROUNDING_DASHES, "");
}

export async function exportClips({ directory, clips }: { directory: string; clips: RecordedClip[] }) {
  await mkdir(directory, { recursive: true });
  for (const [iClip, { clip, audio, extension }] of clips.entries()) {
    const { duration, text, words, cues } = clip;
    const file = path.join(directory, `${String(iClip + 1).padStart(2, "0")}-${toSlug(text)}`);
    await writeFile(`${file}.${extension}`, audio);
    await writeFile(
      `${file}.json`,
      JSON.stringify(
        {
          duration,
          text,
          words,
          cues
        },
        null,
        2
      )
    );
  }
}

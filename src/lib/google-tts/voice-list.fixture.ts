import { parseGoogleVoices } from "./voice-list";

const BOTH_LISTS = [
  ["E22", "Polaris", "female"],
  ["capella", "Capella", "female"],
  ["dipper", "Dipper", "male"],
  ["orbit", "Orbit", "male"]
];
const ENGLISH_ONLY = [
  ["E20", "Flare", "female"],
  ["E5", "Glow", "male"]
];
const EVERY_LANGUAGE_ONLY = [["lyra", "Lyra", "female"]];

function createRow({ voices, language, listName }: { voices: string[][]; language: string | null; listName: string }) {
  const answer = [voices.map(([id, name, gender]) => [id, language, name, "", ["Hi"], gender, "Bye", false, false])];
  return ["wrb.fr", "ehqUIc", JSON.stringify(answer), null, null, null, listName];
}

// Framed as Gemini framed its reply on 2026-12-29, with fewer voices
export const GOOGLE_VOICES_REPLY = `)]}'\n\n${JSON.stringify([
  createRow({
    voices: [...BOTH_LISTS, ...ENGLISH_ONLY],
    language: "en",
    listName: "english"
  }),
  createRow({
    voices: [...BOTH_LISTS, ...EVERY_LANGUAGE_ONLY],
    language: null,
    listName: "every-language"
  }),
  ["di", 42]
])}`;

export const GOOGLE_VOICES = parseGoogleVoices(GOOGLE_VOICES_REPLY);

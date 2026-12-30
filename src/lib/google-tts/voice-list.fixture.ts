import { parseGoogleVoices } from "./voice-list";

// Id, name, gender, words in plain English. Flare, Glow and Polaris really have none, and Dipper's and Lyra's are left out
const VOICES = [
  ["E22", "Polaris", "female", ""],
  ["capella", "Capella", "female", "Serene · Higher voice"],
  ["dipper", "Dipper", "male", ""],
  ["orbit", "Orbit", "male", "Energetic · Deeper voice"],
  ["lyra", "Lyra", "female", ""],
  ["E20", "Flare", "female", ""],
  ["E5", "Glow", "male", ""]
];
const AMERICAN_VOICES = VOICES.map(([id = "", name = "", gender = "", description = ""]) => [
  id,
  name,
  gender,
  id === "capella" ? "British Accent · Higher voice" : description
]);

function createRow({ voices, language, listName }: { voices: string[][]; language: string; listName: string }) {
  const answer = [
    voices.map(([id, name, gender, description]) => [
      id,
      language,
      name,
      description,
      ["Hi"],
      gender,
      "Bye",
      false,
      false
    ])
  ];
  return ["wrb.fr", "ehqUIc", JSON.stringify(answer), null, null, null, listName];
}

// Framed as Gemini framed its reply on 2026-12-29, with fewer voices
export const GOOGLE_VOICES_REPLY = `)]}'\n\n${JSON.stringify([
  createRow({
    voices: VOICES,
    language: "en",
    listName: "words"
  }),
  createRow({
    voices: AMERICAN_VOICES,
    language: "en-US",
    listName: "accents"
  }),
  ["di", 42]
])}`;

export const GOOGLE_VOICES = parseGoogleVoices(GOOGLE_VOICES_REPLY);

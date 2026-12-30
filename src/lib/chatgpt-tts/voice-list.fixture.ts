import { parseChatGptVoices } from "./voice-list";

function createVoice({
  voice,
  name,
  description,
  accent
}: {
  voice: string;
  name: string;
  description: string | null;
  accent: string | null;
}) {
  return {
    voice,
    name,
    description,
    accent,
    gain_db: null,
    preview_url: `https://example.com/${voice}.mp3`,
    bloop_color: "blue"
  };
}

// Shaped as ChatGPT's reply was on 2026-12-29, with fewer voices. Only the first one's description and accent are
// the server's, the other two stand for a voice that lacks some
export const CHATGPT_VOICES_REPLY = JSON.stringify({
  selected: "fathom",
  voices: [
    createVoice({
      voice: "fathom",
      name: "Arbor",
      description: "Easygoing and versatile",
      accent: "English (United Kingdom)"
    }),
    createVoice({
      voice: "glimmer",
      name: "Sol",
      description: "Test description",
      accent: null
    }),
    createVoice({
      voice: "orbit",
      name: "Spruce",
      description: null,
      accent: null
    })
  ]
});

export const CHATGPT_VOICES = parseChatGptVoices(CHATGPT_VOICES_REPLY);

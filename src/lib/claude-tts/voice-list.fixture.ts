import { parseClaudeVoices } from "./voice-list";

function createVoice({ id, name, gender }: { id: string; name: string; gender?: string }) {
  return {
    id,
    display_name: name,
    gender,
    preview_url: `https://claude.ai/${id}.mp3`
  };
}

const ENGLISH_VOICES = [
  createVoice({
    id: "buttery",
    name: "Buttery",
    gender: "male"
  }),
  createVoice({
    id: "airy",
    name: "Airy",
    gender: "female"
  })
];

// Shaped as claude.ai answered on 2026-12-29, with fewer languages and voices
export const CLAUDE_START_REPLY = {
  account: {
    email_address: "someone@example.com"
  },
  org_growthbook: {
    features: {
      "3144359428": {
        defaultValue: {
          speech_input: {
            supported_languages: [
              {
                code: "en",
                display_name: "English",
                voices: ENGLISH_VOICES
              },
              {
                code: "en-IN",
                display_name: "English (India)",
                voices: ENGLISH_VOICES
              },
              {
                code: "zh-CN",
                display_name: "Chinese (Mandarin)",
                voices: [
                  createVoice({
                    id: "zh-CN-rouhe",
                    name: "柔和",
                    gender: "male"
                  })
                ]
              },
              {
                code: "he",
                display_name: "Hebrew",
                voices: [
                  createVoice({
                    id: "he-a",
                    name: "רכה"
                  })
                ]
              }
            ]
          }
        }
      }
    }
  }
};

export const CLAUDE_VOICES = parseClaudeVoices(CLAUDE_START_REPLY);

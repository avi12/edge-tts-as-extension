import { describe, expect, it } from "vitest";

import { CLAUDE_VOICES } from "@/lib/claude-tts/voice-list.fixture";
import { DEFAULT_VOICE } from "@/lib/edge-tts/constants";
import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";

import { chooseVoice, requireVoice } from "./choose-voice";

const MICROSOFT_VOICES: Voice[] = [
  {
    ShortName: DEFAULT_VOICE,
    FriendlyName: "Aria",
    Locale: "en-US",
    LocaleName: "English (United States)",
    Gender: VoiceGender.FEMALE
  },
  {
    ShortName: "he-IL-HilaNeural",
    FriendlyName: "Hila",
    Locale: "he-IL",
    LocaleName: "Hebrew (Israel)",
    Gender: VoiceGender.FEMALE
  }
];

function choose({ pinnedVoice = null, defaultVoice }: { pinnedVoice?: string | null; defaultVoice: string }) {
  return chooseVoice({
    card: {
      script: "שלום לכולם",
      pinnedVoice,
      cardLanguage: null,
      rootLanguage: "en",
      cueNames: []
    },
    voices: [...CLAUDE_VOICES, ...MICROSOFT_VOICES],
    defaultVoice
  }).voice.ShortName;
}

describe("chooseVoice", () => {
  it("never swaps to a Claude voice that speaks the card's language", () => {
    expect(choose({ defaultVoice: DEFAULT_VOICE })).toBe("he-IL-HilaNeural");
  });

  it("uses Claude when the command or the card names one of its voices", () => {
    expect(choose({ defaultVoice: "claude-Buttery" })).toBe("claude-He-a");
    expect(
      choose({
        pinnedVoice: "claude-Airy",
        defaultVoice: DEFAULT_VOICE
      })
    ).toBe("claude-Airy");
  });
});

describe("requireVoice", () => {
  it("says to sign in when a Claude voice is named without a session", () => {
    expect(() =>
      requireVoice({
        voices: MICROSOFT_VOICES,
        shortName: "claude-Buttery"
      })
    ).toThrow("bun run sign-in claude");
  });
});

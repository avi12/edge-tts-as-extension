import { describe, expect, it } from "vitest";

import { CLAUDE_VOICES } from "@/lib/claude-tts/voice-list.fixture";
import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES } from "@/lib/google-tts/voice-list.fixture";

import { detectLanguage, findVoice, findVoiceInUse, getLanguage, pickVoice } from "./language";

const VOICES = [
  ["en-US-AriaNeural", VoiceGender.FEMALE],
  ["en-GB-RyanNeural", VoiceGender.MALE],
  ["he-IL-AvriNeural", VoiceGender.MALE],
  ["he-IL-HilaNeural", VoiceGender.FEMALE],
  ["ar-EG-ShakirNeural", VoiceGender.MALE],
  ["ar-SA-ZariyahNeural", VoiceGender.FEMALE],
  ["fr-BE-CharlineNeural", VoiceGender.FEMALE],
  ["fr-FR-DeniseNeural", VoiceGender.FEMALE]
] as const;
const voices = VOICES.map(([ShortName, Gender]) => {
  const Locale = ShortName.slice(0, "en-US".length);
  return {
    ShortName,
    Locale,
    Gender,
    FriendlyName: ShortName,
    LocaleName: Locale
  };
});

describe("detectLanguage", () => {
  it("names the language of a non-Latin script", () => {
    expect(detectLanguage("שלום, מה שלומך?")).toBe("he");
    expect(detectLanguage("こんにちは世界")).toBe("ja");
  });

  it("goes with the script most letters are in", () => {
    expect(detectLanguage("הקוד רץ ב-Node עם WebSocket ומחזיר שמע")).toBe("he");
    expect(detectLanguage("The word שלום means peace")).toBeNull();
  });

  it("leaves Latin text and empty text undecided", () => {
    expect(detectLanguage("Bonjour tout le monde")).toBeNull();
    expect(detectLanguage("")).toBeNull();
  });
});

describe("getLanguage", () => {
  it("reads the language off a locale, whatever its case and region", () => {
    expect(getLanguage("HE-il")).toBe("he");
    expect(getLanguage("fil")).toBe("fil");
    expect(getLanguage("")).toBe("");
  });
});

describe("findVoice", () => {
  it("finds a voice by its short name", () => {
    const voice = findVoice({
      voices,
      shortName: "he-IL-HilaNeural"
    });
    expect(voice?.Locale).toBe("he-IL");
  });

  it("finds nothing for an unknown name, or for none", () => {
    expect(
      findVoice({
        voices,
        shortName: "he-IL-NobodyNeural"
      })
    ).toBeUndefined();
    expect(
      findVoice({
        voices,
        shortName: null
      })
    ).toBeUndefined();
  });
});

describe("pickVoice", () => {
  it("keeps the preferred voice when it speaks the language", () => {
    expect(
      pickVoice({
        voices,
        locale: "en",
        preferredVoice: "en-US-AriaNeural"
      })
    ).toBe("en-US-AriaNeural");
  });

  it("switches to a voice of the same gender in the other language", () => {
    expect(
      pickVoice({
        voices,
        locale: "he",
        preferredVoice: "en-US-AriaNeural"
      })
    ).toBe("he-IL-HilaNeural");
    expect(
      pickVoice({
        voices,
        locale: "he",
        preferredVoice: "en-GB-RyanNeural"
      })
    ).toBe("he-IL-AvriNeural");
  });

  it("honours an exact locale over gender", () => {
    expect(
      pickVoice({
        voices,
        locale: "ar-EG",
        preferredVoice: "en-US-AriaNeural"
      })
    ).toBe("ar-EG-ShakirNeural");
  });

  it("reads a bare language as its main region", () => {
    expect(
      pickVoice({
        voices,
        locale: "fr",
        preferredVoice: "en-US-AriaNeural"
      })
    ).toBe("fr-FR-DeniseNeural");
    expect(
      pickVoice({
        voices,
        locale: "not a locale",
        preferredVoice: "en-US-AriaNeural"
      })
    ).toBe("en-US-AriaNeural");
  });

  it("keeps a Google voice that reads any language, and never swaps between Google and Microsoft", () => {
    function pick({ locale, preferredVoice }: { locale: string; preferredVoice: string }) {
      return pickVoice({
        voices: [...GOOGLE_VOICES, ...voices],
        locale,
        preferredVoice
      });
    }

    expect(
      pick({
        locale: "he",
        preferredVoice: "google-Orbit"
      })
    ).toBe("google-Orbit");
    expect(
      pick({
        locale: "en",
        preferredVoice: "he-IL-AvriNeural"
      })
    ).toBe("en-US-AriaNeural");
    expect(
      pick({
        locale: "fi",
        preferredVoice: "en-US-AriaNeural"
      })
    ).toBe("en-US-AriaNeural");
  });

  it("falls back to the preferred voice when no voice speaks the language", () => {
    expect(
      pickVoice({
        voices,
        locale: "fi",
        preferredVoice: "en-US-AriaNeural"
      })
    ).toBe("en-US-AriaNeural");
  });
});

describe("findVoiceInUse", () => {
  it.each([
    ["claude-Airy", ["he-IL"], "claude-Airy"],
    ["claude-Retired", ["he-IL", "en-US"], "claude-He-a"],
    ["claude-Retired", ["fr-FR"], "claude-Buttery"],
    ["chatgpt-Retired", ["en-US"], undefined]
  ])("reads for %s with %s as %s", (shortName, userLocales, expected) => {
    const voice = findVoiceInUse({
      voices: [...voices, ...CLAUDE_VOICES],
      shortName,
      userLocales
    });
    expect(voice?.ShortName).toBe(expected);
  });
});

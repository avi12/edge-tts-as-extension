import { describe, expect, it } from "vitest";

import { CLAUDE_VOICES } from "@/lib/claude-tts/voice-list.fixture";
import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES } from "@/lib/google-tts/voice-list.fixture";

import { ANY_LANGUAGE } from "./language";
import {
  chooseLanguage,
  chooseVoice,
  createVoiceDescriber,
  findVoices,
  listLanguages,
  searchLanguages
} from "./voice-browser";
import { VoiceProvider } from "./voice-provider";

const ENGLISH = "en";
const HEBREW = "he";
const USER_LOCALES = ["en-US", "he"];

function createVoice([name, Locale, LocaleName, Gender]: [string, string, string, VoiceGender]) {
  return {
    ShortName: `${Locale}-${name}Neural`,
    FriendlyName: `Microsoft ${name} Online (Natural) - ${LocaleName}`,
    Locale,
    LocaleName,
    Gender
  };
}

const VOICES = [
  ...GOOGLE_VOICES,
  createVoice(["Joana", "ca-ES", "Catalan", VoiceGender.FEMALE]),
  createVoice(["Natasha", "en-AU", "English (Australia)", VoiceGender.FEMALE]),
  createVoice(["Aria", "en-US", "English (United States)", VoiceGender.FEMALE]),
  createVoice(["Guy", "en-US", "English (United States)", VoiceGender.MALE]),
  createVoice(["Avri", "he-IL", "Hebrew (Israel)", VoiceGender.MALE]),
  createVoice(["Hila", "he-IL", "Hebrew (Israel)", VoiceGender.FEMALE])
];

function getLanguages(provider: VoiceProvider) {
  return listLanguages({
    voices: VOICES,
    provider,
    userLocales: USER_LOCALES
  });
}

describe("listLanguages", () => {
  it("puts the user's languages first, and counts the voices of each", () => {
    expect(getLanguages(VoiceProvider.MICROSOFT).map(({ name, voiceCount }) => [name, voiceCount])).toEqual([
      ["English", 3],
      ["Hebrew", 2],
      ["Catalan", 1]
    ]);
  });

  it("puts all of Google's voices under any language", () => {
    expect(getLanguages(VoiceProvider.GOOGLE).map(({ name, voiceCount }) => [name, voiceCount])).toEqual([
      ["Any language", 7]
    ]);
  });

  it.each(["heb", "עבר", "he"])("finds a language by %s", query => {
    const found = searchLanguages({
      languages: getLanguages(VoiceProvider.MICROSOFT),
      query
    });
    expect(found.map(({ language }) => language)).toEqual([HEBREW]);
  });
});

describe("chooseLanguage", () => {
  it.each([
    [VoiceProvider.MICROSOFT, [HEBREW], HEBREW],
    [VoiceProvider.GOOGLE, [HEBREW], ANY_LANGUAGE],
    [VoiceProvider.GOOGLE, [ENGLISH], ANY_LANGUAGE],
    [VoiceProvider.MICROSOFT, [ANY_LANGUAGE], ENGLISH]
  ])("shows %s in %s as %s", (provider, wantedLanguages, language) => {
    expect(
      chooseLanguage({
        languages: getLanguages(provider),
        wantedLanguages,
        userLocales: USER_LOCALES
      })
    ).toBe(language);
  });
});

describe("findVoices", () => {
  function findNames(query: string) {
    return findVoices({
      voices: VOICES,
      filter: {
        provider: VoiceProvider.MICROSOFT,
        language: ENGLISH
      },
      userLocales: USER_LOCALES,
      query
    }).map(({ ShortName }) => ShortName);
  }

  it("lists the chosen company and language only, the user's region first", () => {
    expect(findNames("")).toEqual(["en-US-AriaNeural", "en-US-GuyNeural", "en-AU-NatashaNeural"]);
  });

  it("searches every voice once something is typed, the chosen ones first", () => {
    expect(findNames("male").slice(0, 2)).toEqual(["en-US-GuyNeural", "google-Dipper"]);
    expect(findNames("hila")).toEqual(["he-IL-HilaNeural"]);
  });
});

describe("Claude's voices", () => {
  it("are listed for the chosen language only", () => {
    const offered = findVoices({
      voices: CLAUDE_VOICES,
      filter: {
        provider: VoiceProvider.ANTHROPIC,
        language: HEBREW
      },
      userLocales: USER_LOCALES,
      query: ""
    });
    expect(offered.map(({ ShortName }) => ShortName)).toEqual(["claude-He-a"]);
  });
});

describe("createVoiceDescriber", () => {
  const CATALAN = createVoice(["Joana", "ca-ES", "Catalan", VoiceGender.FEMALE]);

  function describeAll({ voices, language }: { voices: Voice[]; language: string }) {
    const describeVoice = createVoiceDescriber({
      voices,
      filter: {
        provider: VoiceProvider.MICROSOFT,
        language
      }
    });
    return voices.map(voice => describeVoice(voice).details);
  }

  it("leaves out what every offered voice shares", () => {
    const voices = VOICES.filter(({ Locale }) => Locale === "he-IL").map(voice => ({
      ...voice,
      Description: "Friendly"
    }));
    expect(
      describeAll({
        voices,
        language: HEBREW
      })
    ).toEqual(["Male", "Female"]);
  });

  it("describes a voice with none beside it, without its bare language", () => {
    const voice = {
      ...CATALAN,
      Description: "Friendly"
    };
    expect(
      describeAll({
        voices: [voice],
        language: "ca"
      })
    ).toEqual(["Friendly · Female"]);
  });

  it("names the company of another one's voice only", () => {
    const describeVoice = createVoiceDescriber({
      voices: VOICES,
      filter: {
        provider: VoiceProvider.MICROSOFT,
        language: ENGLISH
      }
    });
    expect(describeVoice(CATALAN)).toEqual({
      otherProvider: undefined,
      details: "Catalan · Female"
    });
    expect(GOOGLE_VOICES.map(voice => describeVoice(voice).otherProvider)).toEqual(
      GOOGLE_VOICES.map(() => VoiceProvider.GOOGLE)
    );
  });
});

describe("chooseVoice", () => {
  function choose({ language, recentVoices = [] }: { language: string; recentVoices?: string[] }) {
    return chooseVoice({
      voices: VOICES,
      filter: {
        provider: VoiceProvider.MICROSOFT,
        language
      },
      userLocales: USER_LOCALES,
      recentVoices,
      gender: VoiceGender.MALE
    });
  }

  it("goes back to the voice last used there", () => {
    expect(
      choose({
        language: ENGLISH,
        recentVoices: ["google-Orbit", "en-AU-NatashaNeural", "en-US-AriaNeural"]
      })
    ).toBe("en-AU-NatashaNeural");
  });

  it("otherwise keeps the gender, in the user's region", () => {
    expect(choose({ language: ENGLISH })).toBe("en-US-GuyNeural");
    expect(choose({ language: HEBREW })).toBe("he-IL-AvriNeural");
    expect(choose({ language: "xx" })).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";

import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES } from "@/lib/google-tts/voice-list.fixture";

import { ANY_LANGUAGE } from "./language";
import { getVoiceLabel, getVoiceName, searchVoices } from "./voice-names";

const EMMA = {
  ShortName: "en-US-EmmaMultilingualNeural",
  FriendlyName: "Microsoft EmmaMultilingual Online (Natural) - English (United States)",
  Locale: "en-US",
  LocaleName: "English (United States)",
  Gender: VoiceGender.FEMALE
};
const AVRI = {
  ShortName: "he-IL-AvriNeural",
  FriendlyName: "Microsoft Avri Online (Natural) - Hebrew (Israel)",
  Locale: "he-IL",
  LocaleName: "Hebrew (Israel)",
  Gender: VoiceGender.MALE
};

function findLabels(query: string) {
  return searchVoices({
    voices: [...GOOGLE_VOICES, EMMA, AVRI],
    query
  }).map(getVoiceLabel);
}

describe("getVoiceName", () => {
  it("tells an expressive voice from the plain one of the same name", () => {
    const names = ["en-IN-NeerjaExpressiveNeural", "en-IN-NeerjaNeural"].map(ShortName =>
      getVoiceName({
        ShortName,
        FriendlyName: "Microsoft Neerja Online (Natural) - English (India)",
        Locale: "en-IN",
        LocaleName: "English (India)",
        Gender: VoiceGender.FEMALE
      })
    );
    expect(names).toEqual(["Neerja (Expressive)", "Neerja"]);
  });
});

describe("searchVoices", () => {
  it("says whose voice each one is, and finds it by that", () => {
    expect(findLabels("microsoft")).toEqual([
      "Emma (Multilingual) · Microsoft · English (United States) · Female",
      "Avri · Microsoft · Hebrew (Israel) · Male"
    ]);
  });

  it("says and finds the server's words for a voice, and leaves out what is not stated", () => {
    const voices = [
      {
        ShortName: "claude-Sample",
        FriendlyName: "Claude Sample",
        Locale: ANY_LANGUAGE,
        LocaleName: "Any language",
        Gender: VoiceGender.UNKNOWN,
        Description: "Warm and calm"
      },
      EMMA
    ];
    expect(
      searchVoices({
        voices,
        query: "calm"
      }).map(getVoiceLabel)
    ).toEqual(["Sample · Anthropic · Warm and calm · Any language"]);
  });

  it("matches the start of each typed word, in any order", () => {
    expect(findLabels("male goo ener")).toEqual(["Orbit · Google · Energetic · Deeper voice · Any language · Male"]);
    expect(findLabels("he-IL")).toHaveLength(1);
    expect(findLabels("nobody")).toEqual([]);
  });

  it("offers every voice until something is typed", () => {
    expect(findLabels(" ")).toHaveLength(GOOGLE_VOICES.length + 2);
  });
});

import { describe, expect, it } from "vitest";

import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES } from "@/lib/google-tts/google-voices";

import { getVoiceLabel, searchVoices } from "./voice-names";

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

describe("searchVoices", () => {
  it("says whose voice each one is, and finds it by that", () => {
    expect(findLabels("microsoft")).toEqual([
      "Emma (Multilingual) · Microsoft · English (United States) · Female",
      "Avri · Microsoft · Hebrew (Israel) · Male"
    ]);
    expect(findLabels("orbit")).toEqual(["Orbit · Google · Any language (US accent) · Male"]);
  });

  it("matches the start of each typed word, in any order", () => {
    expect(findLabels("male goo eng")).toEqual(["Glow · Google · English (United States) · Male"]);
    expect(findLabels("goo uk")).toEqual(["Capella · Google · Any language (UK accent) · Female"]);
    expect(findLabels("goo kingdom")).toEqual(["Polaris · Google · English (United Kingdom) · Female"]);
    expect(findLabels("he-IL")).toHaveLength(1);
    expect(findLabels("nobody")).toEqual([]);
  });

  it("offers every voice until something is typed", () => {
    expect(findLabels(" ")).toHaveLength(GOOGLE_VOICES.length + 2);
  });
});

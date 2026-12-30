import { describe, expect, it } from "vitest";

import { VoiceGender } from "@/lib/edge-tts/voice-list";

import { parseGoogleVoices } from "./voice-list";
import { GOOGLE_VOICES } from "./voice-list.fixture";

describe("parseGoogleVoices", () => {
  it("lists each voice once, for any language", () => {
    expect(GOOGLE_VOICES.map(({ ShortName }) => ShortName)).toEqual([
      "google-Polaris",
      "google-Capella",
      "google-Dipper",
      "google-Orbit",
      "google-Lyra",
      "google-Flare",
      "google-Glow"
    ]);
    expect(new Set(GOOGLE_VOICES.map(({ Locale }) => Locale))).toEqual(new Set(["mul"]));
  });

  it("keeps the id the speech server knows a voice by", () => {
    expect(GOOGLE_VOICES[0]).toMatchObject({
      ServerId: "E22",
      Gender: VoiceGender.FEMALE
    });
  });

  it("joins what the server says in both lists, and leaves it out where the server has none", () => {
    const [polaris, capella] = GOOGLE_VOICES;
    expect(capella?.Description).toBe("Serene · Higher voice · British Accent");
    expect(polaris).not.toHaveProperty("Description");
  });

  it("refuses a reply without the lists", () => {
    expect(() => parseGoogleVoices(')]}\'\n\n[["wrb.fr","ehqUIc",null,null,null,[7],"words"]]')).toThrow(
      "Gemini didn't send its voices"
    );
  });
});

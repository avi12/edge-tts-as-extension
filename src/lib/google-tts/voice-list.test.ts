import { describe, expect, it } from "vitest";

import { VoiceGender } from "@/lib/edge-tts/voice-list";

import { parseGoogleVoices } from "./voice-list";
import { GOOGLE_VOICES } from "./voice-list.fixture";

describe("parseGoogleVoices", () => {
  it("tells the voices that only read English from the ones that read any language", () => {
    expect(GOOGLE_VOICES.map(({ ShortName, Locale }) => [ShortName, Locale])).toEqual([
      ["google-Polaris", "mul"],
      ["google-Capella", "mul"],
      ["google-Dipper", "mul"],
      ["google-Orbit", "mul"],
      ["google-Lyra", "mul"],
      ["google-Flare", "en"],
      ["google-Glow", "en"]
    ]);
  });

  it("keeps the id the speech server knows a voice by", () => {
    expect(GOOGLE_VOICES[0]).toMatchObject({
      ServerId: "E22",
      Gender: VoiceGender.FEMALE
    });
  });

  it("refuses a reply without the lists", () => {
    expect(() => parseGoogleVoices(')]}\'\n\n[["wrb.fr","ehqUIc",null,null,null,[7],"english"]]')).toThrow(
      "Gemini didn't send its voices"
    );
  });
});

import { describe, expect, it } from "vitest";

import { Accent, detectAccent } from "./accent";
import { SAMPLE_RATE } from "./spectrum";

const SECONDS = 2;
const HARMONIC_COUNT = 29;

// One vowel of a voice as deep as `pitch`, with the third of its resonances at `third`, both in Hz
function createVowel({ pitch, third, seconds = SECONDS }: { pitch: number; third: number; seconds?: number }) {
  const resonances = [
    [500, 1],
    [1500, 0.3],
    [third, 0.2]
  ] as const;
  const sound = new Float32Array(seconds * SAMPLE_RATE);
  for (let iHarmonic = 1; iHarmonic <= HARMONIC_COUNT; iHarmonic += 1) {
    const hertz = iHarmonic * pitch;
    let height = 0;
    for (const [middle, peak] of resonances) {
      height += peak / 10 / (1 + ((hertz - middle) / 60) ** 2);
    }
    for (let i = 0; i < sound.length; i += 1) {
      sound[i] = (sound[i] ?? 0) + height * Math.sin((2 * Math.PI * hertz * i) / SAMPLE_RATE);
    }
  }
  return sound;
}

describe("detectAccent", () => {
  it.each([110, 210])("tells by whether the R is heard, in a voice of %i Hz", pitch => {
    const withR = createVowel({
      pitch,
      third: 1700
    });
    const withoutR = createVowel({
      pitch,
      third: 2700
    });
    expect([withR, withoutR].map(detectAccent)).toEqual([Accent.AMERICAN, Accent.BRITISH]);
  });

  it("tells nothing by too little speech, or silence", () => {
    const short = createVowel({
      pitch: 110,
      third: 2700,
      seconds: 0.5
    });
    expect([short, new Float32Array(SECONDS * SAMPLE_RATE)].map(detectAccent)).toEqual([null, null]);
  });
});

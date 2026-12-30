// Which English a voice speaks, by its sound. Ported from avi/edge-plus (split-core/src/speech/accent.rs), where it was
// measured on 41 voices of known English, by way of avi/ide-code-walkthrough.
// In "her" and "bird" America says an R and Britain doesn't. An R pulls the third resonance of the mouth from about
// 2,700 Hz down onto the second, and leaves the band where it was nearly empty

import { measureFrames } from "./spectrum";

// Written the way Google words the one accent it states
export enum Accent {
  BRITISH = "British Accent",
  AMERICAN = "American Accent"
}

// Every vowel in it that carries stress stands before an R
export const ACCENT_TEXT =
  "Her nurse heard her. Bert heard her nurse murmur the first word. Her first bird heard thirty girls work.";

// The first and the one after the last of the bands where a part of speech is heard
const Bands = {
  // 150 to 1,100 Hz, where a vowel is loudest
  VOWEL: [0, 3],
  // 1,100 to 2,300 Hz: the second resonance, and the third when it is pulled down
  SECOND_RESONANCE: [3, 5],
  // 2,300 to 3,300 Hz: the third resonance of a vowel without an R
  THIRD_RESONANCE: [5, 6],
  // From 3,300 Hz on, where an S or a T is loudest
  HISS: [6, 8]
} as const;

// Only the stressed vowels are this near the voice at its loudest, as a logarithm
const VOWEL_RANGE = 3;
// One frame in twenty is louder than "loudest", clicks being so
const LOUD_ONE_IN = 20;
// That of silence is a hundredth of it, that of speech a hundred times
const LEAST_VOWEL_ENERGY = 1;
// A second of vowels. The text has more than two
const FEWEST_FRAMES = 100;
// The logarithm of the third resonance's share. From the first on the R is not said, up to the second it is, and what
// lies between is not told
const LEAST_WITHOUT_R = -3;
const MOST_WITH_R = -4;

function sum(energies: number[]) {
  let total = 0;
  for (const energy of energies) {
    total += energy;
  }
  return total;
}

function sumBands({ frame, bands: [first, end] }: { frame: number[]; bands: readonly [number, number] }) {
  return sum(frame.slice(first, end));
}

function isStressedVowel({ frame, loudest }: { frame: number[]; loudest: number }) {
  const vowelEnergy = sumBands({
    frame,
    bands: Bands.VOWEL
  });
  const hissEnergy = sumBands({
    frame,
    bands: Bands.HISS
  });
  const isLoud = Math.log(sum(frame)) > loudest - VOWEL_RANGE;
  return isLoud && vowelEnergy > LEAST_VOWEL_ENERGY && vowelEnergy > hissEnergy;
}

function getThirdResonanceShare(frame: number[]) {
  const third = sumBands({
    frame,
    bands: Bands.THIRD_RESONANCE
  });
  const second = sumBands({
    frame,
    bands: Bands.SECOND_RESONANCE
  });
  return Math.log(third / second);
}

function sortNumbers(numbers: number[]) {
  return numbers.toSorted((first, second) => first - second);
}

// The accent of a voice that said ACCENT_TEXT, or null where the sound does not tell
export function detectAccent(sound: Float32Array) {
  const frames = measureFrames(sound);
  const loudnesses = sortNumbers(frames.map(frame => Math.log(sum(frame))));
  const loudest = loudnesses.at(-Math.ceil(loudnesses.length / LOUD_ONE_IN)) ?? 0;
  const vowels = frames.filter(frame =>
    isStressedVowel({
      frame,
      loudest
    })
  );
  const shares = sortNumbers(vowels.map(getThirdResonanceShare));
  const share = shares[Math.floor(shares.length / 2)];
  const isTooShort = share === undefined || shares.length < FEWEST_FRAMES;
  if (isTooShort) {
    return null;
  }

  if (share >= LEAST_WITHOUT_R) {
    return Accent.BRITISH;
  }

  return share <= MOST_WITH_R ? Accent.AMERICAN : null;
}

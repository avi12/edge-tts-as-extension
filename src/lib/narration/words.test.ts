import { describe, expect, it } from "vitest";

import type { WordTiming } from "./narration-clip";
import { createWordLocator, findSpokenWord, findWordTime } from "./words";

const TEXT = "the cat saw the dog";
const WORDS: WordTiming[] = [
  [0.1, 0, 3],
  [0.5, 4, 3],
  [0.9, 8, 3]
];

describe("createWordLocator", () => {
  it("finds a repeated word after the previous one", () => {
    const locateWord = createWordLocator({ text: TEXT });
    expect(["the", "cat", "the", "bird", "dog"].map(locateWord)).toEqual([0, 4, 12, null, 16]);
  });
});

describe("findWordTime", () => {
  it("times a position at the word it is on, or the next one", () => {
    expect(
      findWordTime({
        words: WORDS,
        start: 4
      })
    ).toBe(0.5);
    expect(
      findWordTime({
        words: WORDS,
        start: 5
      })
    ).toBe(0.9);
  });

  it("has no time for a position past the last word", () => {
    expect(
      findWordTime({
        words: WORDS,
        start: 9
      })
    ).toBeUndefined();
  });
});

describe("findSpokenWord", () => {
  it("is the last word that has started", () => {
    expect(
      findSpokenWord({
        words: WORDS,
        seconds: 0.5
      })
    ).toEqual({
      start: 4,
      length: 3
    });
    expect(
      findSpokenWord({
        words: WORDS,
        seconds: 60
      })
    ).toEqual({
      start: 8,
      length: 3
    });
  });

  it("is nothing before the first word starts", () => {
    expect(
      findSpokenWord({
        words: WORDS,
        seconds: 0
      })
    ).toBeNull();
  });
});

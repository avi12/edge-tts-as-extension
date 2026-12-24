import { describe, expect, it } from "vitest";

import { createSpokenWordFinder } from "./spoken-word";

// The marks are the kinds the server was seen to send
function findSpoken({ text, marks }: { text: string; marks: [start: number, end: number][] }) {
  const findSpokenWord = createSpokenWordFinder(text);
  const spoken: string[] = [];
  for (const [start, end] of marks) {
    const range = findSpokenWord({
      start,
      end
    });
    if (range) {
      spoken.push(text.slice(range.start, range.end));
    }
  }
  return spoken;
}

describe("createSpokenWordFinder", () => {
  it("keeps marks that are on their words", () => {
    expect(
      findSpoken({
        text: "Read a_b & 50% U.S. too",
        marks: [
          [0, 4],
          [5, 6],
          [6, 7],
          [7, 8],
          [9, 10],
          [11, 14],
          [15, 19],
          [20, 23]
        ]
      })
    ).toEqual(["Read", "a", "_", "b", "&", "50%", "U.S.", "too"]);
  });

  it("takes the word behind an opening quote or bracket, and nothing for a closing one", () => {
    expect(
      findSpoken({
        text: '"Hello" she said.',
        marks: [
          [0, 1],
          [6, 7],
          [8, 11]
        ]
      })
    ).toEqual(["Hello", "she"]);
    expect(
      findSpoken({
        text: 'הוא אמר "שלום" (לכולם) ועכשיו.',
        marks: [
          [0, 3],
          [4, 7],
          [9, 13],
          [15, 16],
          [21, 22]
        ]
      })
    ).toEqual(["הוא", "אמר", "שלום", "לכולם"]);
  });

  it("moves the late marks after a backtick back onto their words", () => {
    expect(
      findSpoken({
        text: "Use `npm run` now, then stop.",
        marks: [
          [0, 3],
          [6, 9],
          [10, 13],
          [15, 18],
          [20, 24],
          [25, 29]
        ]
      })
    ).toEqual(["Use", "npm", "run", "now", "then", "stop"]);
    expect(
      findSpoken({
        text: "`asked` “Yes” - so",
        marks: [
          [2, 8],
          [8, 10],
          [15, 16]
        ]
      })
    ).toEqual(["asked", "Yes", "so"]);
  });

  it("takes the whole word when a mark ends before it starts", () => {
    expect(
      findSpoken({
        text: "It costs 3.5 dollars",
        marks: [[9, 8]]
      })
    ).toEqual(["3.5"]);
  });

  it("keeps Chinese marks that split a word", () => {
    expect(
      findSpoken({
        text: "他说你好",
        marks: [
          [0, 1],
          [1, 2],
          [2, 3],
          [3, 4]
        ]
      })
    ).toEqual(["他", "说", "你", "好"]);
  });
});

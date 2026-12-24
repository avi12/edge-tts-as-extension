import { describe, expect, it } from "vitest";

import { estimateWordBoundaries } from "./narration";

describe("estimateWordBoundaries", () => {
  it("places each word by how far into the text it starts", () => {
    expect(
      estimateWordBoundaries({
        text: "ab cd",
        duration: 5
      })
    ).toEqual([
      {
        text: "ab",
        time: 0
      },
      {
        text: "cd",
        time: 3
      }
    ]);
  });
});

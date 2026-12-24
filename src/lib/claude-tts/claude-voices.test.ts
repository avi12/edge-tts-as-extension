import { describe, expect, it } from "vitest";

import { CLAUDE_VOICES, getClaudeServerVoice } from "./claude-voices";

describe("CLAUDE_VOICES", () => {
  it("lists the five voices of claude.ai's settings, each told by its name", () => {
    expect(CLAUDE_VOICES.map(voice => voice.ShortName)).toEqual([
      "claude-Buttery",
      "claude-Airy",
      "claude-Mellow",
      "claude-Glassy",
      "claude-Rounded"
    ]);
    expect(CLAUDE_VOICES.map(voice => voice.FriendlyName)[0]).toBe("Claude Buttery");
  });

  it("maps a voice back to the id the socket takes", () => {
    expect(getClaudeServerVoice("claude-Rounded")).toBe("rounded");
    expect(getClaudeServerVoice("claude-Nope")).toBeUndefined();
  });
});

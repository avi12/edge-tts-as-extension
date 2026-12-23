import { Command } from "@/lib/command";
import { DEFAULT_PROSODY, RATE_RANGE } from "@/lib/edge-tts/ssml";
import { PlayerStatus, ReadingSource } from "@/lib/player-status";
import {
  controlCommandSchema,
  playerSpeakRequestSchema,
  playerVoiceChangeSchema,
  speakRequestSchema
} from "@/lib/schemas/messages";
import { narrationDataSchema } from "@/lib/schemas/narration-clip";
import { IDLE_STATE, speakingStateSchema } from "@/lib/schemas/player-state";
import { describe, expect, it } from "vitest";

const VOICE = "en-US-AriaNeural";

describe("what the player is sent", () => {
  const request = {
    text: "Hi",
    voice: VOICE,
    prosody: DEFAULT_PROSODY,
    source: ReadingSource.POPUP
  };

  it("accepts what the background sends", () => {
    expect(playerSpeakRequestSchema.parse(request)).toEqual(request);
    expect(controlCommandSchema.parse(Command.PAUSE)).toBe(Command.PAUSE);
  });

  it("refuses a rate past the documented range and an unknown source", () => {
    const isFastAccepted = playerVoiceChangeSchema.safeParse({
      voice: VOICE,
      prosody: {
        ...DEFAULT_PROSODY,
        rate: RATE_RANGE.MAX + 1
      }
    }).success;
    const isUnknownSourceAccepted = playerSpeakRequestSchema.safeParse({
      ...request,
      source: "elsewhere"
    }).success;
    expect(isFastAccepted).toBe(false);
    expect(isUnknownSourceAccepted).toBe(false);
  });

  it("refuses Speak as a control command, which carries no text", () => {
    expect(controlCommandSchema.safeParse(Command.SPEAK).success).toBe(false);
  });
});

describe("what a caller asks for", () => {
  it("drops an out-of-range rate and an empty voice, and still reads the text", () => {
    const request = speakRequestSchema.parse({
      text: "Hi",
      voice: "",
      rate: RATE_RANGE.MAX + 1
    });
    expect(request).toEqual({ text: "Hi" });
  });
});

describe("what the player reports", () => {
  it("accepts the idle state and a spoken word", () => {
    const speaking = {
      ...IDLE_STATE,
      status: PlayerStatus.PLAYING,
      word: {
        start: 0,
        length: 2
      }
    };
    expect(speakingStateSchema.parse(IDLE_STATE)).toEqual(IDLE_STATE);
    expect(speakingStateSchema.parse(speaking)).toEqual(speaking);
  });

  it("refuses an unknown status and a word before the text starts", () => {
    const isUnknownStatusAccepted = speakingStateSchema.safeParse({
      ...IDLE_STATE,
      status: "rewinding"
    }).success;
    const isNegativeWordAccepted = speakingStateSchema.safeParse({
      ...IDLE_STATE,
      word: {
        start: -1,
        length: 2
      }
    }).success;
    expect(isUnknownStatusAccepted).toBe(false);
    expect(isNegativeWordAccepted).toBe(false);
  });
});

describe("what the narrate CLI embeds", () => {
  const clip = {
    audio: "data:audio/mpeg;base64,",
    voice: VOICE,
    locale: "en-US",
    pinnedVoice: null,
    declaredLanguage: null,
    duration: 1.5,
    text: "Hi there",
    words: [[0.1, 0, 2]],
    cues: [["start", 0.1, 0]]
  };

  it("accepts a timed clip", () => {
    expect(narrationDataSchema.parse({ clips: [clip] })).toEqual({ clips: [clip] });
  });

  it("refuses timings JSON cannot carry", () => {
    const isUntimedAccepted = narrationDataSchema.safeParse({
      clips: [
        {
          ...clip,
          duration: Number.NaN
        }
      ]
    }).success;
    expect(isUntimedAccepted).toBe(false);
  });
});

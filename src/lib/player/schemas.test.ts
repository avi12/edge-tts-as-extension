import { describe, expect, it } from "vitest";

import { DEFAULT_RATE, RateRange } from "@/lib/edge-tts/ssml";
import { narrationDataSchema } from "@/lib/narration/narration-clip";

import {
  controlCommandSchema,
  playerSpeakRequestSchema,
  playerVoiceChangeSchema,
  speakRequestSchema
} from "./message-schemas";
import { speakingStateSchema } from "./player-state";
import { Command, IDLE_STATE, PlayerStatus, ReadingSource } from "./player-vocabulary";

const VOICE = "en-US-AriaNeural";

describe("what the player is sent", () => {
  const request = {
    text: "Hi",
    voice: VOICE,
    rate: DEFAULT_RATE,
    source: ReadingSource.POPUP
  };

  it("accepts what the background sends", () => {
    expect(playerSpeakRequestSchema.parse(request)).toEqual(request);
    expect(controlCommandSchema.parse(Command.PAUSE)).toBe(Command.PAUSE);
  });

  it("refuses a rate past the documented range and an unknown source", () => {
    const isFastAccepted = playerVoiceChangeSchema.safeParse({
      voice: VOICE,
      rate: RateRange.MAX + 1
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
      rate: RateRange.MAX + 1
    });
    expect(request).toEqual({ text: "Hi" });
  });

  it("takes whatever a page's lang attribute says as the locale", () => {
    const request = {
      text: "Hi",
      locale: ""
    };
    expect(speakRequestSchema.parse(request)).toEqual(request);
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

  it.each([
    ["timings JSON cannot carry", { duration: Number.NaN }],
    ["a word that starts between two characters", { words: [[0.1, 0.5, 2]] }],
    ["a clip that names no voice", { voice: "" }]
  ])("refuses %s", (_reason, patch) => {
    const isAccepted = narrationDataSchema.safeParse({
      clips: [
        {
          ...clip,
          ...patch
        }
      ]
    }).success;
    expect(isAccepted).toBe(false);
  });
});

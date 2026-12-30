import { describe, expect, it } from "vitest";

import { estimateWordTimings } from "./estimate-word-timings";
import { createSpeechTimeline } from "./speech-timeline";

const SAMPLE_RATE = 8000;
const TONE_HERTZ = 200;

// Sound and silence in turn, each so many seconds long, starting with sound
function createTimeline(durations: number[]) {
  const sound = durations.flatMap((seconds, i) =>
    Array.from({ length: Math.round(seconds * SAMPLE_RATE) }, (_, iSample) =>
      i % 2 === 0 ? Math.sin((2 * Math.PI * TONE_HERTZ * iSample) / SAMPLE_RATE) : 0
    )
  );
  return createSpeechTimeline({
    sound: Float32Array.from(sound),
    sampleRate: SAMPLE_RATE
  });
}

function getTimes({ text, durations, isComplete = true }: { text: string; durations: number[]; isComplete?: boolean }) {
  const words = estimateWordTimings({
    text,
    timeline: createTimeline(durations),
    isComplete
  });
  return Object.fromEntries(words.map(([time, start, length]) => [text.slice(start, start + length), time]));
}

describe("estimateWordTimings", () => {
  it("starts a sentence where the voice goes on after the pause before it", () => {
    const times = getTimes({
      text: "The lights went out early. Nobody noticed.",
      // The first sentence is said slower than its length tells
      durations: [2, 0.6, 0.8]
    });
    expect(times["The"]).toBeCloseTo(0, 1);
    expect(times["Nobody"]).toBeCloseTo(2.6, 1);
  });

  it("takes a pause in the middle of a sentence for what it is", () => {
    const times = getTimes({
      text: "Seven hundred people came to the opening. Everyone stayed until the evening.",
      durations: [0.9, 0.15, 1.1, 0.7, 2]
    });
    expect(times["Everyone"]).toBeCloseTo(2.85, 1);
  });

  it("times words the audio has not come to yet, by the pace so far", () => {
    const times = getTimes({
      text: "The lights went out early. Nobody noticed until the morning after.",
      durations: [1.5, 0.6, 0.3],
      isComplete: false
    });
    expect(times["Nobody"]).toBeCloseTo(2.1, 1);
    expect(times["after"]).toBeGreaterThan(3);
  });

  it("finds the words of a language written without spaces", () => {
    const times = getTimes({
      text: "现在没有人住在那里。每天晚上灯都会亮起来。",
      durations: [1.6, 0.5, 1.8]
    });
    expect(times["每天"]).toBeCloseTo(2.1, 1);
  });

  it("says nothing of a text without words, or of silence", () => {
    expect(
      getTimes({
        text: "...",
        durations: [1]
      })
    ).toEqual({});
    expect(
      Object.values(
        getTimes({
          text: "Hello there",
          durations: [0, 1]
        })
      ).every(Number.isFinite)
    ).toBe(true);
  });
});

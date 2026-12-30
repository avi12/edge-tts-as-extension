import { describe, expect, it, vi } from "vitest";

import { synthesizeWithChatGpt } from "@/lib/chatgpt-tts/client";
import { synthesize } from "@/lib/edge-tts/client";
import { synthesizeWithGoogle } from "@/lib/google-tts/client";
import type { WordTiming } from "@/lib/narration/narration-clip";

import { openAudioBuffer } from "./audio-buffer";
import { streamSpeech } from "./stream-speech";

vi.mock("@/lib/chatgpt-tts/client", () => ({ synthesizeWithChatGpt: vi.fn() }));
vi.mock("@/lib/edge-tts/client", () => ({ synthesize: vi.fn() }));
vi.mock("@/lib/google-tts/client", () => ({
  MAX_REQUEST_LENGTH: 500,
  synthesizeWithGoogle: vi.fn()
}));
vi.mock("./audio-buffer", () => ({ openAudioBuffer: vi.fn() }));

// One word arrives before the audio that says when it is spoken, as the service sends them
async function streamOneWord({ onBeforeAppended }: { onBeforeAppended: (reading: AbortController) => void }) {
  const reading = new AbortController();
  const appending = Promise.withResolvers<number>();
  vi.mocked(openAudioBuffer).mockResolvedValue({
    append: () => appending.promise,
    async finish() {}
  });
  vi.mocked(synthesize).mockImplementation(async ({ onAudio, onWordBoundary }) => {
    onWordBoundary({
      text: "Hello",
      time: 0.5
    });
    onAudio(new Uint8Array(1));
  });

  const words: WordTiming[] = [];
  const onAudioAppended = vi.fn(async () => {});
  await streamSpeech({
    elAudio: Object.create(null),
    text: "Hello",
    voice: "en-US-AriaNeural",
    rate: 1,
    signal: reading.signal,
    onWord: word => words.push(word),
    onEstimatedWords() {},
    onAudioAppended
  });
  onBeforeAppended(reading);
  appending.resolve(2);
  await new Promise(resolve => setTimeout(resolve));
  return {
    words,
    onAudioAppended
  };
}

describe("streamSpeech", () => {
  it("places a word where its audio begins", async () => {
    const { words, onAudioAppended } = await streamOneWord({ onBeforeAppended() {} });
    expect(words).toEqual([[2.5, 0, 5]]);
    expect(onAudioAppended).toHaveBeenCalledOnce();
  });

  it("reports nothing more once the reading was stopped", async () => {
    const { words, onAudioAppended } = await streamOneWord({ onBeforeAppended: reading => reading.abort() });
    expect(words).toEqual([]);
    expect(onAudioAppended).not.toHaveBeenCalled();
  });

  it("sends a Google voice's text to Google, and speeds its audio up itself", async () => {
    vi.mocked(openAudioBuffer).mockResolvedValue({
      append: async () => 0,
      async finish() {}
    });
    vi.mocked(synthesize).mockClear();
    const elAudio: HTMLAudioElement = Object.create(null);
    await streamSpeech({
      elAudio,
      text: "Hello",
      voice: "google-Orbit",
      rate: 1.5,
      signal: new AbortController().signal,
      onWord() {},
      onEstimatedWords() {},
      async onAudioAppended() {}
    });
    expect(synthesizeWithGoogle).toHaveBeenCalledWith(expect.objectContaining({ text: "Hello" }));
    expect(synthesize).not.toHaveBeenCalled();
    expect(elAudio.defaultPlaybackRate).toBe(1.5);
    expect(openAudioBuffer).toHaveBeenLastCalledWith(expect.objectContaining({ mimeType: "audio/mpeg" }));
  });

  it("sends a ChatGPT voice's text to ChatGPT in requests it takes, with the server's id for the voice", async () => {
    vi.mocked(openAudioBuffer).mockResolvedValue({
      append: async () => 0,
      async finish() {}
    });
    await streamSpeech({
      elAudio: Object.create(null),
      text: "a".repeat(5000),
      voice: "chatgpt-Spruce",
      serverVoice: "orbit",
      rate: 1,
      signal: new AbortController().signal,
      onWord() {},
      onEstimatedWords() {},
      async onAudioAppended() {}
    });
    const requests = vi
      .mocked(synthesizeWithChatGpt)
      .mock.calls.map(([{ text, serverVoice }]) => [text.length, serverVoice]);
    expect(requests).toEqual([
      [4096, "orbit"],
      [904, "orbit"]
    ]);
  });
});

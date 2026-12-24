import { describe, expect, it } from "vitest";

import { findVoice } from "@/lib/voices/language";

import { synthesize } from "./client";
import { openEdgeSocket } from "./connection/node-socket";
import type { WordBoundary } from "./protocol";
import { DEFAULT_RATE } from "./ssml";
import { fetchVoices, VoiceGender } from "./voice-list";

const MIN_LIVE_AUDIO_BYTES = 5000;
const LIVE_VOICE = "en-US-AriaNeural";

describe.runIf(process.env.LIVE)("live service", () => {
  it("lists voices", async () => {
    const voices = await fetchVoices();
    const voice = findVoice({
      voices,
      shortName: LIVE_VOICE
    });
    expect(voice?.Gender).toBe(VoiceGender.FEMALE);
  });

  it("streams audio and word boundaries", async () => {
    let byteCount = 0;
    const words: WordBoundary[] = [];
    await synthesize({
      text: "Hello from Chrome.",
      voice: LIVE_VOICE,
      rate: DEFAULT_RATE,
      onAudio(chunk) {
        byteCount += chunk.byteLength;
      },
      onWordBoundary: boundary => words.push(boundary),
      openSocket: openEdgeSocket
    });
    expect(byteCount).toBeGreaterThan(MIN_LIVE_AUDIO_BYTES);
    expect(words.map(word => word.text)).toEqual(["Hello", "from", "Chrome"]);
  });
});

describe("synthesize retries", () => {
  const closedPortUrl = "ws://127.0.0.1:1";

  function requestWithRefusals({ signal }: { signal?: AbortSignal } = {}) {
    const state = { opened: 0 };
    const result = synthesize({
      text: "Hi",
      voice: LIVE_VOICE,
      rate: DEFAULT_RATE,
      signal,
      onAudio() {},
      onWordBoundary() {},
      openSocket() {
        state.opened++;
        return new WebSocket(closedPortUrl);
      }
    });
    return {
      state,
      result
    };
  }

  it("tries a refused connection four times before giving up", async () => {
    const { state, result } = requestWithRefusals();
    await expect(result).rejects.toThrow();
    expect(state.opened).toBe(4);
  });

  it("does not try again once the request was aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const { state, result } = requestWithRefusals({ signal: controller.signal });
    await expect(result).rejects.toThrow();
    expect(state.opened).toBe(0);
  });

  it("opens no connection when aborted while it is getting ready", async () => {
    const controller = new AbortController();
    const { state, result } = requestWithRefusals({ signal: controller.signal });
    controller.abort();
    await expect(result).rejects.toThrow();
    expect(state.opened).toBe(0);
  });
});

import { describe, expect, it, vi } from "vitest";

import { decodeSound } from "@/lib/decode-sound";

import { createWordEstimator } from "./word-estimator";

vi.mock("@/lib/decode-sound", () => ({ decodeSound: vi.fn() }));

const SAMPLE_RATE = 24_000;
const FIRST_SECONDS = 10;

async function countEstimates(playedSeconds: number) {
  vi.mocked(decodeSound).mockReset();
  vi.mocked(decodeSound).mockResolvedValue(new Float32Array(FIRST_SECONDS * SAMPLE_RATE));
  const estimator = createWordEstimator({
    text: "Hello there",
    getPlayedSeconds: () => playedSeconds,
    async onWords() {}
  });
  estimator.add(new Uint8Array(1000));
  await new Promise(resolve => setTimeout(resolve));
  estimator.add(new Uint8Array(10));
  await new Promise(resolve => setTimeout(resolve));
  return vi.mocked(decodeSound).mock.calls.length;
}

describe("createWordEstimator", () => {
  it("waits for much more audio while the listener is far from the end of what was timed", async () => {
    expect(await countEstimates(1)).toBe(1);
  });

  it("times a little more audio at once when the listener nears the end of what was timed", async () => {
    expect(await countEstimates(9)).toBe(2);
  });
});

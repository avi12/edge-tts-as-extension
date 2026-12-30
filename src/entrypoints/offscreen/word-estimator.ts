import { decodeSound } from "@/lib/decode-sound";
import type { WordTiming } from "@/lib/narration/narration-clip";
import { estimateWordTimings } from "@/lib/word-timing/estimate-word-timings";
import { createSpeechTimeline } from "@/lib/word-timing/speech-timeline";

const SAMPLE_RATE = 24_000;
// Each estimate decodes all of the audio again, so the next one waits until there is this much more of it
const GROWTH_BETWEEN_ESTIMATES = 1.3;
// Unless the listener is about to hear audio that no estimate has covered, as when it arrives slowly
const LEAST_SECONDS_AHEAD = 2;

// Times the words of one request while its audio streams in, better with each part of it
export function createWordEstimator({
  text,
  getPlayedSeconds,
  onWords
}: {
  text: string;
  // How far into this request's audio the listener is
  getPlayedSeconds: () => number;
  onWords: (words: WordTiming[]) => Promise<void>;
}) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let byteCount = 0;
  let estimatedByteCount = 0;
  let estimatedSeconds = 0;
  let isEstimating = false;
  let lastEstimate = Promise.resolve();

  async function estimate(isComplete: boolean) {
    isEstimating = true;
    try {
      const sound = await decodeSound({
        chunks,
        sampleRate: SAMPLE_RATE
      });
      estimatedSeconds = sound.length / SAMPLE_RATE;
      await onWords(
        estimateWordTimings({
          text,
          timeline: createSpeechTimeline({
            sound,
            sampleRate: SAMPLE_RATE
          }),
          isComplete
        })
      );
    } catch (error) {
      // The first bytes may be too few to decode, and a reading goes on without its highlighting
      if (isComplete) {
        console.warn("Couldn't time the words", error);
      }
    } finally {
      isEstimating = false;
    }
  }

  return {
    add(chunk: Uint8Array<ArrayBuffer>) {
      chunks.push(chunk);
      byteCount += chunk.length;
      const hasGrown = byteCount >= estimatedByteCount * GROWTH_BETWEEN_ESTIMATES;
      const isRunningOut = !isEstimating && getPlayedSeconds() > estimatedSeconds - LEAST_SECONDS_AHEAD;
      if (hasGrown || isRunningOut) {
        estimatedByteCount = byteCount;
        lastEstimate = lastEstimate.then(() => estimate(false));
      }
    },
    async finish() {
      await lastEstimate;
      await estimate(true);
    }
  };
}

import { setTimeout as sleep } from "node:timers/promises";

import { fetchVoices, type Voice } from "@/lib/edge-tts/voice-list";
import type { NarrationClip } from "@/lib/narration/narration-clip";
import { recordClip } from "@/lib/narration/record-clip";
// The Node half of a narration host (lib/narration/narration-host.ts), bundled on its own by build-host.ts so an
// app can load it without this repo's toolchain: it lists the voices and records one card at a time
import { findVoice } from "@/lib/voices/language";

// Ours, measured: the gateway turns down about one connection in a few at random, and the next one is
// accepted - a listener waits on this, so a few quick tries beat a long back-off
const RECORD_ATTEMPTS = 3;
const RETRY_DELAY_MS = 300;

let voicesRequest: Promise<Voice[]> | null = null;

export function listVoices() {
  voicesRequest ??= fetchVoices().catch((error: unknown) => {
    voicesRequest = null;
    throw error;
  });
  return voicesRequest;
}

export async function recordVoice({ text, voice }: Pick<NarrationClip, "text" | "voice">) {
  const found = findVoice({
    voices: await listVoices(),
    shortName: voice
  });
  if (!found) {
    throw new Error(`Unknown voice "${voice}"`);
  }

  for (let attempt = 1; ; attempt++) {
    try {
      const { clip } = await recordClip({
        script: text,
        voice: found,
        pinnedVoice: null,
        declaredLanguage: null
      });
      return {
        audio: clip.audio,
        duration: clip.duration,
        words: clip.words
      };
    } catch (error) {
      const isLastAttempt = attempt === RECORD_ATTEMPTS;
      if (isLastAttempt) {
        throw error;
      }

      await sleep(RETRY_DELAY_MS * attempt);
    }
  }
}

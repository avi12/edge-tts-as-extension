import { decodeSound } from "@/lib/decode-sound";
import { DEFAULT_RATE } from "@/lib/edge-tts/ssml";
import type { Voice } from "@/lib/edge-tts/voice-list";
import { synthesizeWithGoogle } from "@/lib/google-tts/client";

import { ACCENT_TEXT, detectAccent } from "./accent";
import { SAMPLE_RATE } from "./spectrum";

async function hearVoice(voice: Voice) {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  await synthesizeWithGoogle({
    text: ACCENT_TEXT,
    voice: voice.ShortName,
    serverVoice: voice.ServerId,
    rate: DEFAULT_RATE,
    onAudio: chunk => chunks.push(new Uint8Array(chunk)),
    onWordBoundary: () => undefined
  });
  const sound = await decodeSound({
    chunks,
    sampleRate: SAMPLE_RATE
  });
  return detectAccent(sound) ?? "";
}

export function isUnheard({ Description, HeardDescription }: Voice) {
  return Description === undefined && HeardDescription === undefined;
}

// Listens to the voices Google has no words for, each once. Needs a page: a service worker cannot decode sound
export async function hearVoices(voices: Voice[]) {
  return Promise.all(
    voices.map(async voice =>
      isUnheard(voice)
        ? {
            ...voice,
            HeardDescription: await hearVoice(voice)
          }
        : voice
    )
  );
}

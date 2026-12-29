import { synthesizeWithClaude } from "@/lib/claude-tts/client";
import { MAX_REQUEST_LENGTH as CLAUDE_MAX_REQUEST_LENGTH } from "@/lib/claude-tts/constants";
import { WEBM_OPUS_MIME_TYPE } from "@/lib/claude-tts/webm-opus";
import { chunkText } from "@/lib/edge-tts/chunk";
import { synthesize } from "@/lib/edge-tts/client";
import { DEFAULT_OUTPUT_FORMAT, OUTPUT_MIME_TYPES, OutputFormat } from "@/lib/edge-tts/constants";
import { DEFAULT_RATE, sanitizeText } from "@/lib/edge-tts/ssml";
import { MAX_REQUEST_LENGTH, synthesizeWithGoogle } from "@/lib/google-tts/client";
import type { WordTiming } from "@/lib/narration/narration-clip";
import { createWordLocator } from "@/lib/narration/words";
import type { PlayerSpeakRequest } from "@/lib/player/message-schemas";
import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";

import { openAudioBuffer } from "./audio-buffer";

const SPEECH_SERVICES = {
  [VoiceProvider.MICROSOFT]: {
    synthesize,
    mimeType: OUTPUT_MIME_TYPES[DEFAULT_OUTPUT_FORMAT],
    maxLength: undefined,
    isRateSpoken: true
  },
  [VoiceProvider.GOOGLE]: {
    synthesize: synthesizeWithGoogle,
    mimeType: OUTPUT_MIME_TYPES[OutputFormat.MP3],
    maxLength: MAX_REQUEST_LENGTH,
    isRateSpoken: false
  },
  [VoiceProvider.CLAUDE]: {
    synthesize: synthesizeWithClaude,
    mimeType: WEBM_OPUS_MIME_TYPE,
    maxLength: CLAUDE_MAX_REQUEST_LENGTH,
    isRateSpoken: false
  }
};

// Plays text the way Edge does: streams the service's audio straight into a MediaSource, so
// speech starts before the whole text is synthesized. Long text is split into several requests, and
// the SourceBuffer runs in "sequence" mode so each request's audio lands right after the previous one
export async function streamSpeech({
  elAudio,
  text,
  voice,
  serverVoice,
  rate,
  signal,
  onWord,
  onAudioAppended
}: Omit<PlayerSpeakRequest, "source"> & {
  elAudio: HTMLAudioElement;
  signal: AbortSignal;
  onWord: (word: WordTiming) => void;
  onAudioAppended: () => Promise<void>;
}) {
  const service = SPEECH_SERVICES[getVoiceProvider(voice)];
  // The default rate, because loading a source sets the element's own rate back to it
  // https://html.spec.whatwg.org/multipage/media.html#dom-media-defaultplaybackrate
  elAudio.defaultPlaybackRate = service.isRateSpoken ? DEFAULT_RATE : rate;
  const audioBuffer = await openAudioBuffer({
    elAudio,
    mimeType: service.mimeType,
    signal
  });
  const spokenText = sanitizeText(text);
  const chunks = chunkText({
    text: spokenText,
    maxLength: service.maxLength
  });

  for (const chunk of chunks) {
    const chunkStart = Promise.withResolvers<number>();
    const locateWord = createWordLocator({
      text: spokenText,
      iStart: chunk.start
    });

    await service.synthesize({
      text: chunk.text,
      voice,
      serverVoice,
      rate,
      signal,
      async onAudio(bytes) {
        try {
          const appendedAt = await audioBuffer.append(bytes);
          // A stopped reading's last append still ends, when the player may already be on the next reading
          signal.throwIfAborted();
          // Only the first append settles where the chunk starts
          chunkStart.resolve(appendedAt);
          await onAudioAppended();
        } catch {
          // finish() reports a failed append, and a stopped reading has nothing to report
        }
      },
      // Boundaries can arrive before this chunk's audio has a place on the timeline
      async onWordBoundary(boundary) {
        const chunkStartTime = await chunkStart.promise;
        const iWord = locateWord(boundary.text);
        if (iWord !== null) {
          onWord([chunkStartTime + boundary.time, iWord, boundary.text.length]);
        }
      }
    });
  }

  await audioBuffer.finish();
}

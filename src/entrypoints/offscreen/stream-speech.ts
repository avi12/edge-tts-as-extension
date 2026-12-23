import { chunkText } from "@/lib/edge-tts/chunk";
import { synthesize } from "@/lib/edge-tts/client";
import { sanitizeText } from "@/lib/edge-tts/ssml";
import type { WordTiming } from "@/lib/narration/narration-clip";
import { createWordLocator } from "@/lib/narration/words";
import type { PlayerSpeakRequest } from "@/lib/player/message-schemas";

import { openAudioBuffer } from "./audio-buffer";

// Plays text the way Edge does: streams WebM/Opus from the service straight into a MediaSource, so
// speech starts before the whole text is synthesized. Long text is split into several requests, and
// the SourceBuffer runs in "sequence" mode so each request's audio lands right after the previous one
export async function streamSpeech({
  elAudio,
  text,
  voice,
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
  const audioBuffer = await openAudioBuffer({
    elAudio,
    signal
  });
  const spokenText = sanitizeText(text);

  for (const chunk of chunkText({ text })) {
    const chunkStart = Promise.withResolvers<number>();
    const locateWord = createWordLocator({
      text: spokenText,
      iStart: chunk.start
    });

    await synthesize({
      text: chunk.text,
      voice,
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

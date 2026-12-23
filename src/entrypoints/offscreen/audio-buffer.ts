import { DEFAULT_OUTPUT_FORMAT, OUTPUT_MIME_TYPES } from "@/lib/edge-tts/constants";
import { DomExceptionName, isDomException } from "@/lib/errors";

// Both are ours, not the platform's: how much played audio is kept behind the playhead when the buffer
// has to be trimmed, and how long to wait for playback when there is nothing behind to drop yet
const KEEP_BEHIND_SECONDS = 10;
const QUOTA_RETRY_DELAY_MS = 1000;

// "The order in which the segments are appended to the SourceBuffer determines the order in which they
// are played. Segment timestamps are generated automatically" - what several separate requests need,
// since each one's audio starts its own timeline at zero
// https://developer.mozilla.org/docs/Web/API/SourceBuffer/mode
const SOURCE_BUFFER_MODE = "sequence";

enum MediaSourceEvent {
  // addSourceBuffer throws InvalidStateError unless the MediaSource readyState is "open", which this
  // event is what announces
  // https://developer.mozilla.org/docs/Web/API/MediaSource/sourceopen_event
  SOURCE_OPEN = "sourceopen",
  // The event that says an append or a remove finished - appendBuffer throws while the SourceBuffer's
  // updating flag is true, so "you must wait for the updateend event before calling appendBuffer() again"
  // https://developer.mozilla.org/docs/Web/API/SourceBuffer/updateend_event
  UPDATE_END = "updateend"
}

function waitForEvent({ target, event }: { target: MediaSource | SourceBuffer; event: MediaSourceEvent }) {
  return new Promise(resolve => target.addEventListener(event, resolve, { once: true }));
}

function getBufferedEnd({ buffered }: SourceBuffer) {
  return buffered.length > 0 ? buffered.end(buffered.length - 1) : 0;
}

function tryAppendBuffer({ sourceBuffer, bytes }: { sourceBuffer: SourceBuffer; bytes: Uint8Array<ArrayBuffer> }) {
  try {
    sourceBuffer.appendBuffer(bytes);
    return true;
  } catch (error) {
    const isBufferFull = isDomException({
      error,
      name: DomExceptionName.QUOTA_EXCEEDED
    });
    if (isBufferFull) {
      return false;
    }

    throw error;
  }
}

export async function openAudioBuffer({ elAudio, signal }: { elAudio: HTMLAudioElement; signal: AbortSignal }) {
  const mediaSource = new MediaSource();
  // createObjectURL takes "a Blob (such as a File) or MediaSource object", which is the only way an
  // audio element reads from a MediaSource
  // https://developer.mozilla.org/docs/Web/API/URL/createObjectURL_static
  elAudio.src = URL.createObjectURL(mediaSource);
  await waitForEvent({
    target: mediaSource,
    event: MediaSourceEvent.SOURCE_OPEN
  });
  const sourceBuffer = mediaSource.addSourceBuffer(OUTPUT_MIME_TYPES[DEFAULT_OUTPUT_FORMAT]);
  sourceBuffer.mode = SOURCE_BUFFER_MODE;
  let queue = Promise.resolve(0);

  // Very long text fills the buffer - drop audio that has already been played, or wait for some to play
  async function freePlayedAudio() {
    const playedEnd = elAudio.currentTime - KEEP_BEHIND_SECONDS;
    if (playedEnd <= 0) {
      await new Promise(resolve => setTimeout(resolve, QUOTA_RETRY_DELAY_MS));
      return;
    }

    sourceBuffer.remove(0, playedEnd);
    await waitForEvent({
      target: sourceBuffer,
      event: MediaSourceEvent.UPDATE_END
    });
  }

  async function appendBytes(bytes: Uint8Array<ArrayBuffer>) {
    while (!signal.aborted) {
      const startedAt = getBufferedEnd(sourceBuffer);
      const isAppended = tryAppendBuffer({
        sourceBuffer,
        bytes
      });
      if (isAppended) {
        await waitForEvent({
          target: sourceBuffer,
          event: MediaSourceEvent.UPDATE_END
        });
        return startedAt;
      }

      await freePlayedAudio();
    }

    return getBufferedEnd(sourceBuffer);
  }

  return {
    // A SourceBuffer takes one append at a time, so appends are queued. Each resolves with the
    // timeline position where its bytes began
    append(bytes: Uint8Array<ArrayBuffer>) {
      queue = queue.then(() => appendBytes(bytes));
      return queue;
    },
    // Rejects when any append failed
    async finish() {
      await queue;

      if (!signal.aborted) {
        mediaSource.endOfStream();
      }
    }
  };
}

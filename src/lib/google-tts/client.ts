import type { SpeechOptions } from "@/lib/edge-tts/client";

import { exchangeMessages } from "./channel";
import { decodeMessage, encodeMessage } from "./protobuf";
import { createSpokenWordFinder } from "./spoken-word";

// Gemini's page asks for the "beyond-a2a-narrator" service instead, which sends no word timings
// (research/gemini.md)
const SERVICE = "synthesizer";
const AUDIO_ENCODING_MP3 = 8;
const TIMING_WORDS = 1;

// The server stops 45 seconds into a request, whatever is left of the text. Chinese, the slowest measured, gets
// through some 1,000 characters by then (research/gemini.md)
export const MAX_REQUEST_LENGTH = 500;

// With a key the server does not take, it keeps the channel open and says nothing. A good one brought the
// first audio within a second
const FIRST_ANSWER_TIMEOUT_MS = 10_000;

// The messages' field numbers, read from the page's code. The names are ours (research/gemini.md)
enum Extension {
  CLIENT_INFO = 294_000,
  TTS_REQUEST = 27_801_516,
  TTS_RESPONSE = 28_599_812
}
enum RequestField {
  SERVICE = 1,
  IS_END_OF_DATA = 3
}
enum ClientInfoField {
  APP_ID = 2,
  CLIENT_NAME = 16
}
enum TtsRequestField {
  TEXT = 1,
  VOICE = 4,
  AUDIO_ENCODING = 10,
  TIMING = 31
}
enum ResponseField {
  STATUS = 1
}
enum ResponseStatus {
  DONE = 1,
  ERROR = 2
}
enum TtsResponseField {
  AUDIO = 1,
  IS_END_OF_DATA = 2,
  TIMING = 5
}
enum TimingField {
  POSITION = 2,
  KIND = 3,
  SECONDS = 4
}
enum TimingKind {
  WORD_START = 1,
  WORD_END = 2
}
const POSITION_CHARACTER_FIELD = 3;

function createMessages({ text, serverVoice }: Pick<SpeechOptions, "text" | "serverVoice">) {
  const ttsRequest = encodeMessage([
    [TtsRequestField.TEXT, text],
    // Without one the server reads in a voice of its own choosing
    [TtsRequestField.VOICE, serverVoice],
    [TtsRequestField.AUDIO_ENCODING, AUDIO_ENCODING_MP3],
    [TtsRequestField.TIMING, TIMING_WORDS]
  ]);
  // The page's own name for itself. Without it the server wants to be told the language, and with it finds out
  // from the text
  const clientInfo = encodeMessage([
    [ClientInfoField.APP_ID, "bard"],
    [ClientInfoField.CLIENT_NAME, "bard-web"]
  ]);
  return [
    encodeMessage([
      [RequestField.SERVICE, SERVICE],
      [Extension.CLIENT_INFO, clientInfo]
    ]),
    encodeMessage([[Extension.TTS_REQUEST, ttsRequest]]),
    encodeMessage([[RequestField.IS_END_OF_DATA, true]])
  ];
}

// A word comes as two marks, where it starts and where it ends, each a time and a position in the text
function createWordReader({ text, onWordBoundary }: Pick<SpeechOptions, "text" | "onWordBoundary">) {
  // The positions count whole characters, so an emoji is one where a string's own index counts two
  const characters = Array.from(text);
  const findSpokenWord = createSpokenWordFinder(text);
  let iWord = 0;
  let time = 0;

  function getIndex(iCharacter: number) {
    return characters.slice(0, iCharacter).join("").length;
  }

  return (bytes: Uint8Array<ArrayBuffer>) => {
    const timing = decodeMessage(bytes);
    const iCharacter = decodeMessage(timing.getBytes(TimingField.POSITION)).getNumber(POSITION_CHARACTER_FIELD) ?? 0;
    const kind = timing.getNumber(TimingField.KIND);
    if (kind === TimingKind.WORD_START) {
      iWord = iCharacter;
      time = timing.getNumber(TimingField.SECONDS) ?? 0;
      return;
    }

    if (kind !== TimingKind.WORD_END) {
      return;
    }

    const spokenWord = findSpokenWord({
      start: getIndex(iWord),
      end: getIndex(iCharacter)
    });
    if (spokenWord) {
      onWordBoundary({
        text: text.slice(spokenWord.start, spokenWord.end),
        time
      });
    }
  };
}

// Streams one request as MP3, always at normal speed: the service ignores a rate
export async function synthesizeWithGoogle({ text, serverVoice, signal, onAudio, onWordBoundary }: SpeechOptions) {
  const connection = new AbortController();
  const timeoutId = setTimeout(
    () => connection.abort(new Error("Google's speech service didn't answer")),
    FIRST_ANSWER_TIMEOUT_MS
  );
  const responses = exchangeMessages({
    apiKey: import.meta.env.GOOGLE_API_KEY,
    messages: createMessages({
      text,
      serverVoice
    }),
    signal: signal ? AbortSignal.any([signal, connection.signal]) : connection.signal
  });
  const readWord = createWordReader({
    text,
    onWordBoundary
  });

  try {
    for await (const response of responses) {
      clearTimeout(timeoutId);
      const status = response.getNumber(ResponseField.STATUS);
      if (status === ResponseStatus.ERROR) {
        throw new Error("Google's speech service couldn't read this text");
      }

      const speech = decodeMessage(response.getBytes(Extension.TTS_RESPONSE));
      const audio = speech.getBytes(TtsResponseField.AUDIO);
      if (audio) {
        onAudio(audio);
      }

      const timing = speech.getBytes(TtsResponseField.TIMING);
      if (timing) {
        readWord(timing);
      }

      const isEndOfData = Boolean(speech.getNumber(TtsResponseField.IS_END_OF_DATA));
      const isFinished = isEndOfData || status === ResponseStatus.DONE;
      if (isFinished) {
        return;
      }
    }

    throw new Error("Connection dropped before the audio finished");
  } finally {
    clearTimeout(timeoutId);
    connection.abort();
  }
}

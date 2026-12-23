import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chunkText } from "@/lib/edge-tts/chunk";
import type { WordBoundary } from "@/lib/edge-tts/protocol";

import { fetchApiKey } from "./api-key";
import { MAX_REQUEST_LENGTH, synthesizeWithGoogle } from "./client";
import { GOOGLE_VOICES } from "./google-voices";
import { encodeMessage } from "./protobuf";

const TTS_RESPONSE = 28_599_812;
const AUDIO = new Uint8Array([1, 2, 3]);

function encodeSpeech(speech: Parameters<typeof encodeMessage>[0]) {
  return encodeMessage([[TTS_RESPONSE, encodeMessage(speech)]]);
}

// The wire's times are 64-bit floats, which only the server ever sends
function encodeMark({ kind, position, seconds }: { kind: number; position: number; seconds: number }) {
  const SECONDS_TAG = 33;
  return encodeSpeech([
    [
      5,
      new Uint8Array([
        ...encodeMessage([
          [2, encodeMessage([[3, position]])],
          [3, kind]
        ]),
        SECONDS_TAG,
        ...new Uint8Array(new Float64Array([seconds]).buffer)
      ])
    ]
  ]);
}

// Cut in the middle of a chunk, the way the network does
function respondWith(messages: Uint8Array[]) {
  const chunks = messages.map((message, i) => {
    const json = `${JSON.stringify([[i + 1, [btoa(String.fromCharCode(...message))]]])}\n`;
    return `${json.length}\n${json}`;
  });
  const bytes = new TextEncoder().encode(`14\n[[1,["noop"]]]${chunks.join("")}`);
  const iCut = Math.floor(bytes.length / 2);
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, iCut));
      controller.enqueue(bytes.slice(iCut));
      controller.close();
    }
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body))
  );
}

async function speak({ text, voice = "google-Orbit" }: { text: string; voice?: string }) {
  const words: WordBoundary[] = [];
  let audioLength = 0;
  await synthesizeWithGoogle({
    text,
    voice,
    rate: 1,
    onAudio(bytes) {
      audioLength += bytes.length;
    },
    onWordBoundary: word => words.push(word)
  });
  return {
    words,
    audioLength
  };
}

describe("synthesizeWithGoogle", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("names each word and when it is spoken, counting an emoji as one character", async () => {
    respondWith([
      encodeSpeech([[1, AUDIO]]),
      encodeMark({
        kind: 1,
        position: 2,
        seconds: 0.25
      }),
      encodeMark({
        kind: 2,
        position: 7,
        seconds: 0.5
      }),
      encodeSpeech([[2, true]])
    ]);
    expect(await speak({ text: "😀 there" })).toEqual({
      words: [
        {
          text: "there",
          time: 0.25
        }
      ],
      audioLength: AUDIO.length
    });
  });

  it("reports a text the server turns down", async () => {
    respondWith([encodeMessage([[1, 2]])]);
    await expect(speak({ text: "Hello" })).rejects.toThrow("couldn't read");
  });

  it("reports a connection that drops before the end", async () => {
    respondWith([encodeSpeech([[1, AUDIO]])]);
    await expect(speak({ text: "Hello" })).rejects.toThrow("Connection dropped");
  });

  it("gives up on a server that never answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (_url: string, { signal }: { signal: AbortSignal }) => {
      const { promise, reject } = Promise.withResolvers<Response>();
      signal.addEventListener("abort", () => reject(signal.reason));
      return promise;
    });
    const speaking = expect(speak({ text: "Hello" })).rejects.toThrow("didn't answer");
    await vi.runAllTimersAsync();
    await speaking;
  });
});

describe.skipIf(!process.env.LIVE)("Google's live service", () => {
  const SENTENCES = {
    en: "The quick brown fox jumps over the lazy dog. ",
    zh: "这是一个简短的中文句子，用来测试服务器。",
    ja: "これは短い文です。サーバーを調べます。",
    ko: "이것은 서버를 확인하기 위한 짧은 문장입니다. ",
    he: "זה משפט קצר בעברית שנועד לבדוק את השרת. ",
    hi: "यह सर्वर की जाँच के लिए एक छोटा वाक्य है। ",
    th: "นี่คือประโยคสั้นๆ เพื่อทดสอบเซิร์ฟเวอร์ ",
    ta: "இது சேவையகத்தைச் சோதிக்க ஒரு சிறிய வாக்கியம். "
  };

  beforeEach(async () => {
    vi.stubEnv("GOOGLE_API_KEY", await fetchApiKey());
  });

  it("knows every voice", { timeout: 60_000 }, async () => {
    const lengths = await Promise.all(
      GOOGLE_VOICES.map(async ({ ShortName }) => {
        const { audioLength } = await speak({
          text: SENTENCES.en,
          voice: ShortName
        });
        return audioLength;
      })
    );
    expect(Math.min(...lengths)).toBeGreaterThan(0);
  });

  it.for(Object.entries(SENTENCES))("speaks a whole request of %s", { timeout: 120_000 }, async ([, sentence]) => {
    const [chunk] = chunkText({
      text: sentence.repeat(50),
      maxLength: MAX_REQUEST_LENGTH
    });
    const text = chunk?.text.trimEnd() ?? "";
    const { words } = await speak({ text });
    const lastWord = words.at(-1)?.text ?? "nothing";
    expect(text.slice(-lastWord.length - 2)).toContain(lastWord);
  });
});

import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { chunkText } from "./chunk";
import { secMsGec } from "./connection/gec";
import { TRUSTED_CLIENT_TOKEN } from "./constants";
import { parseBinaryFrame, parseTextFrame, parseWordBoundaries } from "./protocol";
import { buildSsml, DEFAULT_RATE, sanitizeText, unescapeXml } from "./ssml";

const WINDOWS_EPOCH_OFFSET_SECONDS = 11_644_473_600;
const TICKS_PER_SECOND = 10_000_000n;
const MILLISECONDS_PER_SECOND = 1000;
const ONE_MINUTE_MS = 60_000;
const ONE_MINUTE_ONE_SECOND_MS = 61_000;
const BINARY_HEADER_LENGTH_BYTES = 2;
const AUDIO_BYTES = [7, 8, 9];
const SHORT_CHUNK_LENGTH = 20;
const HARD_CUT_LENGTH = 10;

describe("secMsGec", () => {
  it("hashes Windows file time rounded down to 5 minutes", async () => {
    const now = Date.UTC(2026, 9, 4, 12, 3, 59);
    const roundedDown = Date.UTC(2026, 9, 4, 12, 0, 0);
    const roundedSeconds = BigInt(roundedDown / MILLISECONDS_PER_SECOND + WINDOWS_EPOCH_OFFSET_SECONDS);
    const expected = createHash("sha256")
      .update(`${roundedSeconds * TICKS_PER_SECOND}${TRUSTED_CLIENT_TOKEN}`)
      .digest("hex")
      .toUpperCase();
    expect(await secMsGec(now)).toBe(expected);
    expect(await secMsGec(now + ONE_MINUTE_MS)).toBe(expected);
    expect(await secMsGec(now + ONE_MINUTE_ONE_SECOND_MS)).not.toBe(expected);
  });
});

describe("buildSsml", () => {
  it("escapes XML and straightens quotes", () => {
    const ssml = buildSsml({
      text: "Tom & “Jerry” <3",
      voice: "en-US-AriaNeural",
      rate: DEFAULT_RATE
    });
    expect(ssml).toContain("Tom &amp; &quot;Jerry&quot; &lt;3");
    expect(ssml).toContain("xml:lang='en-US'");
  });

  it.each([
    [1, "+0%"],
    [1.2, "+20%"],
    [0.5, "-50%"]
  ])("sends a rate of %s as %s, the pitch and the volume untouched", (rate, percent) => {
    const ssml = buildSsml({
      text: "x",
      voice: "de-DE-KatjaNeural",
      rate
    });
    expect(ssml).toContain(`pitch='+0Hz' rate='${percent}' volume='+0%'`);
  });

  it("blanks the control characters the service rejects and keeps the whitespace ones", () => {
    expect(sanitizeText("a\u0000b\u0008c\u000ed\u001fe")).toBe("a b c d e");
    expect(sanitizeText("a\tb\nc\u000bd\u000ce\rf")).toBe("a\tb\nc\u000bd\u000ce\rf");
  });
});

describe("frames", () => {
  it("parses text frames", () => {
    const frame = parseTextFrame("X-RequestId:abc\r\nPath:turn.end\r\n\r\n{}");
    expect(frame).toMatchObject({
      path: "turn.end",
      body: "{}"
    });
  });

  it("parses binary frames", () => {
    const header = new TextEncoder().encode("Path:audio\r\n");
    const bytes = new Uint8Array(BINARY_HEADER_LENGTH_BYTES + header.length + AUDIO_BYTES.length);
    new DataView(bytes.buffer).setUint16(0, header.length);
    bytes.set(header, BINARY_HEADER_LENGTH_BYTES);
    bytes.set(AUDIO_BYTES, BINARY_HEADER_LENGTH_BYTES + header.length);
    const frame = parseBinaryFrame(bytes.buffer);
    expect(frame.path).toBe("audio");
    expect([...frame.audio]).toEqual(AUDIO_BYTES);
  });

  it("extracts word boundaries in seconds", () => {
    const body = JSON.stringify({
      Metadata: [
        {
          Type: "WordBoundary",
          Data: {
            Offset: 1_000_000,
            Duration: 5_000_000,
            text: {
              Text: "Hi"
            }
          }
        },
        {
          Type: "SentenceBoundary",
          Data: {
            Offset: 1_000_000,
            Duration: 5_000_000,
            text: {
              Text: "Hi there."
            }
          }
        },
        {
          Type: "SomethingNew",
          Data: "in any shape"
        }
      ]
    });
    expect(parseWordBoundaries(body)).toEqual([
      {
        time: 0.1,
        text: "Hi"
      }
    ]);
  });

  it("refuses a word boundary without its payload", () => {
    const body = JSON.stringify({
      Metadata: [
        {
          Type: "WordBoundary",
          Data: {}
        }
      ]
    });
    expect(() => parseWordBoundaries(body)).toThrow();
  });

  it("reads the body of a frame up to its end, blank lines included", () => {
    expect(parseTextFrame("Path: audio.metadata\r\n\r\none\r\n\r\ntwo")).toEqual({
      path: "audio.metadata",
      body: "one\r\n\r\ntwo"
    });
    expect(parseTextFrame("X-RequestId:abc")).toEqual({
      path: "",
      body: ""
    });
  });

  it("unescapes words the SSML escaped", () => {
    expect(unescapeXml("&lt;b&gt; &amp; &quot;it&apos;s&quot;")).toBe('<b> & "it\'s"');
  });
});

describe("chunkText", () => {
  it("keeps short text whole", () => {
    expect(chunkText({ text: "Hello there." })).toEqual([
      {
        text: "Hello there.",
        start: 0
      }
    ]);
  });

  it("splits at sentence ends and keeps offsets", () => {
    const text = "One two three. Four five six. Seven eight nine.";
    const chunks = chunkText({
      text,
      maxLength: SHORT_CHUNK_LENGTH
    });
    expect(chunks.map(chunk => chunk.text).join("")).toBe(text);
    for (const chunk of chunks) {
      expect(chunk.text.length).toBeLessThanOrEqual(SHORT_CHUNK_LENGTH);
      expect(text.slice(chunk.start, chunk.start + chunk.text.length)).toBe(chunk.text);
    }
  });

  it("splits after a Chinese or Japanese full stop, which no space follows", () => {
    const chunks = chunkText({
      text: "这是第一个句子。这是第二个句子。",
      maxLength: HARD_CUT_LENGTH
    });
    expect(chunks.map(chunk => chunk.text)).toEqual(["这是第一个句子。", "这是第二个句子。"]);
  });

  it("hard-cuts text without spaces", () => {
    const chunks = chunkText({
      text: "a".repeat(25),
      maxLength: HARD_CUT_LENGTH
    });
    expect(chunks.map(chunk => chunk.text.length)).toEqual([10, 10, 5]);
  });
});

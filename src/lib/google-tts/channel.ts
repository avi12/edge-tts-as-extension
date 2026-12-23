// The WebChannel that carries the speech service's messages: every request goes out in the url of one GET,
// and the responses stream back in its body (research/gemini.md)

import { z } from "@/lib/zod";

import { decodeMessage } from "./protobuf";

const CHANNEL_URL = "https://speechs3proto2-pa.googleapis.com/s3web/prod/streaming/channel";
const SERVER_TIMEOUT_SECONDS = 600;
const REQUEST_ID_LIMIT = 100_000;
const NOOP = "noop";

enum Header {
  API_KEY = "X-Goog-Api-Key",
  SERVER_TIMEOUT = "X-Server-Timeout",
  CONTENT_TYPE = "X-WebChannel-Content-Type"
}

enum QueryParameter {
  CHANNEL_VERSION = "VER",
  REQUEST_ID = "RID",
  CLIENT_VERSION = "CVER",
  HTTP_SESSION_ID = "X-HTTP-Session-Id",
  HTTP_HEADERS = "$httpHeaders",
  REQUESTS = "$req",
  SESSION_ID = "SID",
  TRY = "t"
}

// Each chunk is a list of [array id, payload]. A response's payload is one base64 string; the channel's
// own messages carry more, or one word: close, or noop, which reads as base64 too. Those become null
const responsePayloadSchema = z
  .tuple([z.base64()])
  .refine(([data]) => data !== NOOP)
  .nullable()
  .catch(null);
const chunkSchema = z.array(z.tuple([z.int().nonnegative(), responsePayloadSchema]));

interface ChannelRequest {
  apiKey: string;
  messages: Uint8Array[];
}

function buildChannelUrl({ apiKey, messages }: ChannelRequest) {
  const headers = [
    `${Header.API_KEY}:${apiKey}`,
    `${Header.SERVER_TIMEOUT}:${SERVER_TIMEOUT_SECONDS}`,
    `${Header.CONTENT_TYPE}:application/x-protobuf`
  ];
  const requests = messages.map(
    (message, i) => `req${i}___data__=${encodeURIComponent(btoa(String.fromCharCode(...message)))}`
  );
  const query = new URLSearchParams({
    [QueryParameter.CHANNEL_VERSION]: "8",
    [QueryParameter.REQUEST_ID]: String(Math.floor(Math.random() * REQUEST_ID_LIMIT)),
    [QueryParameter.CLIENT_VERSION]: "22",
    [QueryParameter.HTTP_SESSION_ID]: "gsessionid",
    [QueryParameter.HTTP_HEADERS]: headers.map(header => `${header}\r\n`).join(""),
    [QueryParameter.REQUESTS]: [`count=${messages.length}`, "ofs=0", ...requests].join("&"),
    [QueryParameter.SESSION_ID]: "null",
    [QueryParameter.TRY]: "1"
  });
  return `${CHANNEL_URL}?${query}`;
}

// The body is a run of "<length>\n<json>" chunks. The length counts UTF-16 units
async function* readChunks(body: ReadableStream<Uint8Array<ArrayBuffer>>) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      return;
    }

    rest += value;
    while (true) {
      const iJson = rest.indexOf("\n") + 1;
      const iEnd = iJson + Number(rest.slice(0, iJson));
      const isChunkComplete = iJson > 0 && rest.length >= iEnd;
      if (!isChunkComplete) {
        break;
      }

      yield chunkSchema.parse(JSON.parse(rest.slice(iJson, iEnd)));
      rest = rest.slice(iEnd);
    }
  }
}

// The server leaves the channel open after its last response, so whoever reads this aborts the signal when
// it has all it wanted
export async function* exchangeMessages({ signal, ...request }: ChannelRequest & { signal: AbortSignal }) {
  const response = await fetch(buildChannelUrl(request), {
    credentials: "omit",
    signal
  });
  const isRefused = !response.ok || response.body === null;
  if (isRefused) {
    throw new Error(`Google's speech service refused the request (${response.status})`);
  }

  for await (const chunk of readChunks(response.body)) {
    for (const [, payload] of chunk) {
      if (payload !== null) {
        yield decodeMessage(Uint8Array.from(atob(payload[0]), character => character.charCodeAt(0)));
      }
    }
  }
}

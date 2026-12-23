// The WebChannel that carries the speech service's messages: every request goes out in the url of one GET,
// and the responses stream back in its body

import { z } from "zod";

import { decodeMessage } from "./gemini-protobuf.mjs";

const CHANNEL_URL = "https://speechs3proto2-pa.googleapis.com/s3web/prod/streaming/channel";
const SERVER_TIMEOUT_SECONDS = 600;
const REQUEST_ID_LIMIT = 100_000;
const CHANNEL_VERSION = "8";
const CLIENT_VERSION = "22";
const NOOP = "noop";

const Header = Object.freeze({
  API_KEY: "X-Goog-Api-Key",
  SERVER_TIMEOUT: "X-Server-Timeout",
  CONTENT_TYPE: "X-WebChannel-Content-Type"
});
const QueryParameter = Object.freeze({
  CHANNEL_VERSION: "VER",
  REQUEST_ID: "RID",
  CLIENT_VERSION: "CVER",
  HTTP_SESSION_ID: "X-HTTP-Session-Id",
  HTTP_HEADERS: "$httpHeaders",
  REQUESTS: "$req",
  SESSION_ID: "SID",
  TRY: "t"
});

// Each chunk is a list of [array id, payload]. A response's payload is one base64 string; the channel's
// own messages carry more, or one word: close, or noop, which reads as base64 too. Those become null
const responsePayloadSchema = z
  .tuple([z.base64()])
  .refine(([data]) => data !== NOOP)
  .nullable()
  .catch(null);
const chunkSchema = z.array(z.tuple([z.int().nonnegative(), responsePayloadSchema]));

export function buildChannelUrl({ apiKey, requests }) {
  const headers = [
    `${Header.API_KEY}:${apiKey}`,
    `${Header.SERVER_TIMEOUT}:${SERVER_TIMEOUT_SECONDS}`,
    `${Header.CONTENT_TYPE}:application/x-protobuf`
  ];
  const messages = requests.map((request, i) => `req${i}___data__=${encodeURIComponent(request.toString("base64"))}`);
  const query = new URLSearchParams([
    [QueryParameter.CHANNEL_VERSION, CHANNEL_VERSION],
    [QueryParameter.REQUEST_ID, String(Math.floor(Math.random() * REQUEST_ID_LIMIT))],
    [QueryParameter.CLIENT_VERSION, CLIENT_VERSION],
    [QueryParameter.HTTP_SESSION_ID, "gsessionid"],
    [QueryParameter.HTTP_HEADERS, headers.map(header => `${header}\r\n`).join("")],
    [QueryParameter.REQUESTS, [`count=${requests.length}`, "ofs=0", ...messages].join("&")],
    [QueryParameter.SESSION_ID, "null"],
    [QueryParameter.TRY, "1"]
  ]);
  return `${CHANNEL_URL}?${query}`;
}

// The body is a run of "<length>\n<json>" chunks. The length counts UTF-16 units, and all of this is ASCII
async function* readChunks(body) {
  let rest = Buffer.alloc(0);
  for await (const piece of body) {
    rest = Buffer.concat([rest, piece]);
    while (true) {
      const iJson = rest.indexOf("\n") + 1;
      const end = iJson + Number(rest.subarray(0, iJson));
      const isChunkComplete = iJson > 0 && rest.length >= end;
      if (!isChunkComplete) {
        break;
      }

      yield chunkSchema.parse(JSON.parse(rest.subarray(iJson, end)));
      rest = rest.subarray(end);
    }
  }
}

export async function* readResponses(body) {
  for await (const chunk of readChunks(body)) {
    for (const [, payload] of chunk) {
      if (payload) {
        yield decodeMessage(Buffer.from(payload[0], "base64"));
      }
    }
  }
}

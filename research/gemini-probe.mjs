// Live probe of the speech service behind Gemini's Listen button, built from what gemini.md describes.
// Signed out: no cookies, no account, and the web API key is read from the public page on every run.
// Usage: node research/gemini-probe.mjs <folder for the mp3 files>

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";

import { z } from "zod";

const PAGE_URL = "https://gemini.google.com/app";
const API_KEY_PATTERN = /"VVlN6d":"([^"]+)"/;
const CHANNEL_URL = "https://speechs3proto2-pa.googleapis.com/s3web/prod/streaming/channel";
const SERVER_TIMEOUT_SECONDS = "600";
const REQUEST_TIMEOUT_MS = 150_000;
const REQUEST_ID_LIMIT = 100_000;
const NOOP = "noop";

// Each chunk is a list of [array id, payload]. A response's payload is one base64 string; the channel's
// own messages carry more, or the word noop
const chunkSchema = z.array(z.tuple([z.int(), z.array(z.unknown())]));
const responsePayloadSchema = z.tuple([z.base64()]).refine(([data]) => data !== NOOP);

const Service = {
  Narrator: "beyond-a2a-narrator",
  Synthesizer: "synthesizer"
};
const Extension = {
  UserInfo: 293_000,
  ClientInfo: 294_000,
  TtsRequest: 27_801_516,
  TtsResponse: 28_599_812,
  Narrator: 471_476_236
};
const RequestField = {
  Service: 1,
  IsLoggingEnabled: 2,
  IsEndOfData: 3
};
const UserInfoField = { Locale: 2 };
const LocaleField = {
  Code: 1,
  Format: 2
};
const ClientInfoField = {
  AppId: 2,
  ClientName: 16
};
const NarratorField = {
  Role: 1,
  Text: 2,
  Locale: 3,
  Voice: 4
};
const TtsRequestField = {
  Text: 1,
  Locale: 3,
  Voice: 4,
  AudioEncoding: 10
};
const ResponseField = {
  Status: 1,
  ErrorCode: 2,
  ErrorDescription: 3
};
const TtsResponseField = {
  Audio: 1,
  IsEndOfData: 2
};
const ResponseStatus = {
  Done: 1,
  Error: 2
};
const LOCALE_FORMAT_BCP47 = 1;
const NARRATOR_ROLE_USER = 1;
const AUDIO_ENCODING_MP3 = 8;

const WireType = {
  Varint: 0,
  Fixed64: 1,
  Bytes: 2
};
const WIRE_TYPES = 8;
const FIXED64_BYTES = 8;
const FIXED32_BYTES = 4;
const VARINT_BASE = 128;

function encodeVarint(value) {
  const bytes = [];
  let rest = value;
  while (rest >= VARINT_BASE) {
    bytes.push((rest % VARINT_BASE) + VARINT_BASE);
    rest = Math.floor(rest / VARINT_BASE);
  }
  return Buffer.from([...bytes, rest]);
}

function encodeField([id, value]) {
  const isBytes = typeof value === "string" || Buffer.isBuffer(value);
  if (!isBytes) {
    return Buffer.concat([encodeVarint(id * WIRE_TYPES + WireType.Varint), encodeVarint(Number(value))]);
  }

  const bytes = Buffer.from(value);
  return Buffer.concat([encodeVarint(id * WIRE_TYPES + WireType.Bytes), encodeVarint(bytes.length), bytes]);
}

function encodeMessage(fields) {
  return Buffer.concat(fields.filter(([, value]) => value !== undefined).map(encodeField));
}

function decodeVarint({ bytes, start }) {
  let value = 0;
  let scale = 1;
  let position = start;
  while (bytes[position] >= VARINT_BASE) {
    value += (bytes[position] - VARINT_BASE) * scale;
    scale *= VARINT_BASE;
    position++;
  }
  return {
    value: value + bytes[position] * scale,
    end: position + 1
  };
}

function decodeMessage(bytes = Buffer.alloc(0)) {
  const fields = new Map();
  let position = 0;
  while (position < bytes.length) {
    const tag = decodeVarint({
      bytes,
      start: position
    });
    const id = Math.floor(tag.value / WIRE_TYPES);
    const wireType = tag.value % WIRE_TYPES;
    position = tag.end;

    if (wireType === WireType.Varint) {
      const number = decodeVarint({
        bytes,
        start: position
      });
      fields.set(id, number.value);
      position = number.end;
      continue;
    }

    if (wireType === WireType.Bytes) {
      const size = decodeVarint({
        bytes,
        start: position
      });
      position = size.end + size.value;
      fields.set(id, bytes.subarray(size.end, position));
      continue;
    }

    position += wireType === WireType.Fixed64 ? FIXED64_BYTES : FIXED32_BYTES;
  }
  return fields;
}

function buildRequests({ service, text, locale, voice, userQuery }) {
  const isNarrator = service === Service.Narrator;
  const narratorVoice = encodeMessage([
    [NarratorField.Locale, locale],
    [NarratorField.Voice, voice]
  ]);
  const narratorQuestion = encodeMessage([
    [NarratorField.Role, NARRATOR_ROLE_USER],
    [NarratorField.Text, userQuery]
  ]);
  const localeInfo = encodeMessage([
    [LocaleField.Code, locale],
    [LocaleField.Format, LOCALE_FORMAT_BCP47]
  ]);
  const setup = encodeMessage([
    [RequestField.Service, service],
    [RequestField.IsLoggingEnabled, false],
    [Extension.UserInfo, encodeMessage([[UserInfoField.Locale, localeInfo]])],
    [
      Extension.ClientInfo,
      encodeMessage([
        [ClientInfoField.AppId, "bard"],
        [ClientInfoField.ClientName, "bard-web"]
      ])
    ],
    [Extension.Narrator, isNarrator ? narratorVoice : undefined]
  ]);
  const speech = encodeMessage([
    [
      Extension.TtsRequest,
      encodeMessage([
        [TtsRequestField.Text, text],
        [TtsRequestField.Locale, locale],
        [TtsRequestField.Voice, voice],
        [TtsRequestField.AudioEncoding, AUDIO_ENCODING_MP3]
      ])
    ]
  ]);
  const endOfData = encodeMessage([[RequestField.IsEndOfData, true]]);
  if (!isNarrator || !userQuery) {
    return [setup, speech, endOfData];
  }

  return [setup, encodeMessage([[Extension.Narrator, narratorQuestion]]), speech, endOfData];
}

function buildChannelUrl({ apiKey, requests }) {
  const headers = [
    `X-Goog-Api-Key:${apiKey}`,
    `X-Server-Timeout:${SERVER_TIMEOUT_SECONDS}`,
    "X-WebChannel-Content-Type:application/x-protobuf"
  ];
  const messages = requests.map((request, i) => `req${i}___data__=${encodeURIComponent(request.toString("base64"))}`);
  const query = new URLSearchParams([
    ["VER", "8"],
    ["RID", String(Math.floor(Math.random() * REQUEST_ID_LIMIT))],
    ["CVER", "22"],
    ["X-HTTP-Session-Id", "gsessionid"],
    ["$httpHeaders", headers.map(header => `${header}\r\n`).join("")],
    ["$req", [`count=${requests.length}`, "ofs=0", ...messages].join("&")],
    ["SID", "null"],
    ["t", "1"]
  ]);
  return `${CHANNEL_URL}?${query}`;
}

// The body is a run of "<length>\n<json>" chunks. The length counts UTF-16 units, and all of this is ASCII
async function* readChunks(body) {
  let rest = Buffer.alloc(0);
  for await (const piece of body) {
    rest = Buffer.concat([rest, piece]);
    let iJson = rest.indexOf("\n") + 1;
    let end = iJson + Number(rest.subarray(0, iJson));
    while (iJson > 0 && rest.length >= end) {
      yield chunkSchema.parse(JSON.parse(rest.subarray(iJson, end)));
      rest = rest.subarray(end);
      iJson = rest.indexOf("\n") + 1;
      end = iJson + Number(rest.subarray(0, iJson));
    }
  }
}

async function* readResponses(body) {
  for await (const chunk of readChunks(body)) {
    for (const [, payload] of chunk) {
      const parsed = responsePayloadSchema.safeParse(payload);
      if (parsed.success) {
        const [data] = parsed.data;
        yield decodeMessage(Buffer.from(data, "base64"));
      }
    }
  }
}

// The server keeps the channel open after the last frame, so the end has to come from the messages
async function readAudio(body) {
  const frames = [];
  for await (const response of readResponses(body)) {
    const status = response.get(ResponseField.Status);
    if (status === ResponseStatus.Error) {
      throw new Error(`${response.get(ResponseField.ErrorCode)} ${response.get(ResponseField.ErrorDescription)}`);
    }

    const speech = decodeMessage(response.get(Extension.TtsResponse));
    const bytes = speech.get(TtsResponseField.Audio);
    if (bytes) {
      frames.push({
        bytes,
        receivedAt: performance.now()
      });
    }

    const isFinished = status === ResponseStatus.Done || speech.get(TtsResponseField.IsEndOfData) === 1;
    if (isFinished) {
      break;
    }
  }
  return frames;
}

async function readApiKey() {
  const response = await fetch(PAGE_URL);
  const [, apiKey] = API_KEY_PATTERN.exec(await response.text()) ?? [];
  if (!apiKey) {
    throw new Error("The page no longer carries VVlN6d");
  }

  return apiKey;
}

const [, , outputFolder] = process.argv;
if (!outputFolder) {
  throw new Error("Pass a folder for the mp3 files");
}

const apiKey = await readApiKey();
const sample = {
  text: "The quick brown fox jumps over the lazy dog. Then it takes a short nap in the sun.",
  locale: "en-US",
  userQuery: "Tell me about the fox"
};
const scenarios = {
  narrator: {
    service: Service.Narrator
  },
  "narrator-orbit": {
    service: Service.Narrator,
    voice: "orbit"
  },
  synthesizer: {
    service: Service.Synthesizer
  },
  "synthesizer-orbit": {
    service: Service.Synthesizer,
    voice: "orbit"
  },
  "synthesizer-unknown-voice": {
    service: Service.Synthesizer,
    voice: "nosuchvoice"
  }
};

for (const [name, scenario] of Object.entries(scenarios)) {
  const requests = buildRequests({
    ...sample,
    ...scenario
  });
  const startedAt = performance.now();
  const url = buildChannelUrl({
    apiKey,
    requests
  });
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    console.log(name, response.status);
    continue;
  }

  const frames = await readAudio(response.body);
  const mp3 = Buffer.concat(frames.map(({ bytes }) => bytes));
  await writeFile(join(outputFolder, `gemini-${name}.mp3`), mp3);
  console.log(name, {
    frames: frames.length,
    bytes: mp3.length,
    firstAudioMs: Math.round(frames[0]?.receivedAt - startedAt),
    lastAudioMs: Math.round(frames.at(-1)?.receivedAt - startedAt)
  });
}

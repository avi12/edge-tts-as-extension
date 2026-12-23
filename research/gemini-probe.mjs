// Live probe of the speech service behind Gemini's Listen button, built from what gemini.md describes.
// Signed out: no cookies, no account, and the web API key is read from the public page on every run.
// Usage: node research/gemini-probe.mjs <folder for the mp3 files>

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";

import { buildChannelUrl, readResponses } from "./gemini-channel.mjs";
import { decodeMessage, encodeMessage } from "./gemini-protobuf.mjs";

const PAGE_URL = "https://gemini.google.com/app";
const API_KEY_PATTERN = /"VVlN6d":"([^"]+)"/;
const REQUEST_TIMEOUT_MS = 150_000;

const Service = Object.freeze({
  NARRATOR: "beyond-a2a-narrator",
  SYNTHESIZER: "synthesizer"
});
const Voice = Object.freeze({
  ORBIT: "orbit",
  UNKNOWN: "nosuchvoice"
});

const Extension = Object.freeze({
  USER_INFO: 293_000,
  CLIENT_INFO: 294_000,
  TTS_REQUEST: 27_801_516,
  TTS_RESPONSE: 28_599_812,
  NARRATOR: 471_476_236
});
const RequestField = Object.freeze({
  SERVICE: 1,
  IS_LOGGING_ENABLED: 2,
  IS_END_OF_DATA: 3
});
const USER_INFO_LOCALE_FIELD = 2;
const LocaleField = Object.freeze({
  CODE: 1,
  FORMAT: 2
});
const ClientInfoField = Object.freeze({
  APP_ID: 2,
  CLIENT_NAME: 16
});
const NarratorField = Object.freeze({
  ROLE: 1,
  TEXT: 2,
  LOCALE: 3,
  VOICE: 4
});
const TtsRequestField = Object.freeze({
  TEXT: 1,
  LOCALE: 3,
  VOICE: 4,
  AUDIO_ENCODING: 10
});
const ResponseField = Object.freeze({
  STATUS: 1,
  ERROR_CODE: 2,
  ERROR_DESCRIPTION: 3
});
const TtsResponseField = Object.freeze({
  AUDIO: 1,
  IS_END_OF_DATA: 2
});
const ResponseStatus = Object.freeze({
  DONE: 1,
  ERROR: 2
});
const LOCALE_FORMAT_BCP47 = 1;
const NARRATOR_ROLE_USER = 1;
const AUDIO_ENCODING_MP3 = 8;

const TEXT = "The quick brown fox jumps over the lazy dog. Then it takes a short nap in the sun.";
const LOCALE = "en-US";
const USER_QUERY = "Tell me about the fox";
const SCENARIOS = {
  narrator: {
    service: Service.NARRATOR
  },
  "narrator-orbit": {
    service: Service.NARRATOR,
    voice: Voice.ORBIT
  },
  synthesizer: {
    service: Service.SYNTHESIZER
  },
  "synthesizer-orbit": {
    service: Service.SYNTHESIZER,
    voice: Voice.ORBIT
  },
  "synthesizer-unknown-voice": {
    service: Service.SYNTHESIZER,
    voice: Voice.UNKNOWN
  }
};

function buildRequests({ service, voice }) {
  const isNarrator = service === Service.NARRATOR;
  const localeInfo = encodeMessage([
    [LocaleField.CODE, LOCALE],
    [LocaleField.FORMAT, LOCALE_FORMAT_BCP47]
  ]);
  const clientInfo = encodeMessage([
    [ClientInfoField.APP_ID, "bard"],
    [ClientInfoField.CLIENT_NAME, "bard-web"]
  ]);
  const narratorVoice = encodeMessage([
    [NarratorField.LOCALE, LOCALE],
    [NarratorField.VOICE, voice]
  ]);
  const narratorQuestion = encodeMessage([
    [NarratorField.ROLE, NARRATOR_ROLE_USER],
    [NarratorField.TEXT, USER_QUERY]
  ]);
  const ttsRequest = encodeMessage([
    [TtsRequestField.TEXT, TEXT],
    [TtsRequestField.LOCALE, LOCALE],
    [TtsRequestField.VOICE, voice],
    [TtsRequestField.AUDIO_ENCODING, AUDIO_ENCODING_MP3]
  ]);

  const setup = encodeMessage([
    [RequestField.SERVICE, service],
    [RequestField.IS_LOGGING_ENABLED, false],
    [Extension.USER_INFO, encodeMessage([[USER_INFO_LOCALE_FIELD, localeInfo]])],
    [Extension.CLIENT_INFO, clientInfo],
    [Extension.NARRATOR, isNarrator ? narratorVoice : undefined]
  ]);
  const question = encodeMessage([[Extension.NARRATOR, narratorQuestion]]);
  const speech = encodeMessage([[Extension.TTS_REQUEST, ttsRequest]]);
  const endOfData = encodeMessage([[RequestField.IS_END_OF_DATA, true]]);
  return isNarrator ? [setup, question, speech, endOfData] : [setup, speech, endOfData];
}

// The server keeps the channel open after the last frame, so the end has to come from the messages
async function readAudio(body) {
  const frames = [];
  for await (const response of readResponses(body)) {
    const status = response.get(ResponseField.STATUS);
    if (status === ResponseStatus.ERROR) {
      throw new Error(`${response.get(ResponseField.ERROR_CODE)} ${response.get(ResponseField.ERROR_DESCRIPTION)}`);
    }

    const speech = decodeMessage(response.get(Extension.TTS_RESPONSE));
    const bytes = speech.get(TtsResponseField.AUDIO);
    if (bytes) {
      frames.push({
        bytes,
        receivedAt: performance.now()
      });
    }

    const isFinished = status === ResponseStatus.DONE || speech.get(TtsResponseField.IS_END_OF_DATA) === 1;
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
for (const [name, scenario] of Object.entries(SCENARIOS)) {
  const requests = buildRequests(scenario);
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

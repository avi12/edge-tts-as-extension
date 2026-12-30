import type { SpeechOptions } from "@/lib/edge-tts/client";

import { ACCOUNT_HEADER, CHATGPT_FIRST_ANSWER_TIMEOUT_MS, ChatGptPath } from "./constants";
import { type ChatGptSession, readSession, requestChatGpt, SignedOutError } from "./session";
import { fetchSelectedVoice } from "./voice-list";

const AUDIO_TYPE_PREFIX = "audio/";

// The account's voice is changed by one reading at a time
let lastVoiceChange = Promise.resolve();

// The speech request names no voice: the server reads in the account's own. So the picked one is set there first,
// as the site's voice settings do, and stays the account's voice everywhere (research/chatgpt.md)
async function selectVoice({
  session,
  serverVoice,
  signal
}: {
  session: ChatGptSession;
  serverVoice: string;
  signal: AbortSignal;
}) {
  signal.throwIfAborted();
  const selectedVoice = await fetchSelectedVoice({
    session,
    signal
  });
  if (selectedVoice === serverVoice) {
    return;
  }

  const parameters = new URLSearchParams({
    feature: "voice_name",
    value: serverVoice
  });
  await requestChatGpt({
    path: `${ChatGptPath.VOICE_SETTING}?${parameters}`,
    method: "PATCH",
    session,
    headers: {
      [ACCOUNT_HEADER]: session.account.id
    },
    // Not the reading's: once sent, a change may land even when the reading stops, and the next one has to see it
    signal: AbortSignal.timeout(CHATGPT_FIRST_ANSWER_TIMEOUT_MS)
  });
}

async function selectVoiceInTurn(options: Parameters<typeof selectVoice>[0]) {
  const change = lastVoiceChange.then(() => selectVoice(options));
  lastVoiceChange = change.catch(() => undefined);
  await change;
  options.signal.throwIfAborted();
}

async function requestSpeech({
  text,
  serverVoice,
  signal
}: {
  text: string;
  serverVoice: string;
  signal: AbortSignal;
}) {
  const session = await readSession(signal);
  await selectVoiceInTurn({
    session,
    serverVoice,
    signal
  });
  const response = await requestChatGpt({
    path: ChatGptPath.SPEECH,
    method: "POST",
    session,
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ text }),
    signal
  });
  // The site's pages are HTML with the token in them, and must never pass for sound
  const isAudio = response.headers.get("Content-Type")?.startsWith(AUDIO_TYPE_PREFIX);
  if (!isAudio || !response.body) {
    throw new Error("ChatGPT answered with something other than audio");
  }

  return response.body;
}

// Streams one request as MP3, always at normal speed. ChatGPT sends no word timings, so the player
// estimates them from the sound
export async function synthesizeWithChatGpt({ text, serverVoice, signal, onAudio }: SpeechOptions) {
  // The voice's id comes with the signed-in account's list, and without it the account's voice is left alone
  if (!serverVoice) {
    throw new SignedOutError();
  }

  const connection = new AbortController();
  const timeoutId = setTimeout(
    () => connection.abort(new Error("ChatGPT's speech service didn't answer")),
    CHATGPT_FIRST_ANSWER_TIMEOUT_MS
  );
  let isAudioDelivered = false;

  try {
    const audio = await requestSpeech({
      text,
      serverVoice,
      signal: signal ? AbortSignal.any([signal, connection.signal]) : connection.signal
    });
    for await (const chunk of audio) {
      clearTimeout(timeoutId);
      signal?.throwIfAborted();
      isAudioDelivered = true;
      onAudio(chunk);
    }

    if (!isAudioDelivered) {
      throw new Error("ChatGPT sent no audio for this text");
    }
  } finally {
    clearTimeout(timeoutId);
    connection.abort();
  }
}

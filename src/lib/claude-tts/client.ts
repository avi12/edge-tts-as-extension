import type { SpeechOptions } from "@/lib/edge-tts/client";

import {
  FIRST_ANSWER_TIMEOUT_MS,
  NORMAL_CLOSE_CODE,
  NORMAL_SPEED,
  SPEECH_PARAMETER_VALUES,
  SPEECH_SOCKET_URL,
  SpeechParameter
} from "./constants";
import { ClientMessageType, encodeClientMessage, parseServerMessage, type ServerMessage } from "./messages";
import { getOrganizationId, SignedOutError } from "./session";
import { type SpeechSocket, toSpeechSocket } from "./speech-socket";
import { createWebmOpusMuxer } from "./webm-opus";

// A text frame is not audio: it can only be the service saying why it stops, and a long one is cut to
// what an error message can hold
const MAX_SERVER_MESSAGE_LENGTH = 200;

interface ClaudeSpeechOptions extends SpeechOptions {
  openSocket?: (url: string) => SpeechSocket;
  // Known already outside a browser, where it cannot be asked for
  organizationId?: string;
}

function describeFailure({ message, raw }: { message: ServerMessage | null; raw: string }) {
  if (message?.type === "error") {
    return message.error.message;
  }

  if (message?.type === "SpeechError") {
    return `${message.error_code ?? "error"}${message.limit === undefined ? "" : `, limit ${message.limit}`}`;
  }

  return raw.slice(0, MAX_SERVER_MESSAGE_LENGTH);
}

async function askOrganizationId(signal?: AbortSignal) {
  const lookup = new AbortController();
  const timeoutId = setTimeout(() => lookup.abort(new Error("Claude didn't answer")), FIRST_ANSWER_TIMEOUT_MS);
  try {
    return await getOrganizationId(signal ? AbortSignal.any([signal, lookup.signal]) : lookup.signal);
  } finally {
    clearTimeout(timeoutId);
  }
}

function createSpeechUrl({ serverVoice, organizationId }: { serverVoice: string; organizationId: string }) {
  const parameters = new URLSearchParams({
    ...SPEECH_PARAMETER_VALUES,
    [SpeechParameter.VOICE]: serverVoice,
    [SpeechParameter.SPEED]: NORMAL_SPEED,
    [SpeechParameter.ORGANIZATION]: organizationId
  });
  return `${SPEECH_SOCKET_URL}?${parameters}`;
}

// Streams one request as WebM, always at normal speed. Claude sends no word timings, so the
// player estimates them from the sound
export async function synthesizeWithClaude({
  text,
  serverVoice,
  signal,
  onAudio,
  openSocket = url => toSpeechSocket(new WebSocket(url)),
  organizationId: knownOrganizationId
}: ClaudeSpeechOptions) {
  // The voices only come with a session, so a voice the list doesn't hold means there is none
  if (!serverVoice) {
    throw new SignedOutError();
  }

  const organizationId = knownOrganizationId ?? (await askOrganizationId(signal));
  signal?.throwIfAborted();
  const socket = openSocket(
    createSpeechUrl({
      serverVoice,
      organizationId
    })
  );
  const mux = createWebmOpusMuxer();
  const finished = Promise.withResolvers<void>();
  const timeoutId = setTimeout(
    () => finished.reject(new Error("Claude's speech service didn't answer")),
    FIRST_ANSWER_TIMEOUT_MS
  );

  socket.onOpen(() => {
    socket.send(
      encodeClientMessage({
        type: ClientMessageType.TEXT_CHUNK,
        text
      })
    );
    socket.send(encodeClientMessage({ type: ClientMessageType.CLOSE_STREAM }));
  });
  socket.onMessage(data => {
    clearTimeout(timeoutId);

    if (typeof data === "string") {
      const message = parseServerMessage(data);
      const isComplete = message?.type === "SpeechComplete";
      if (isComplete) {
        finished.resolve();
        return;
      }

      finished.reject(
        new Error(
          `Claude's speech service said: ${describeFailure({
            message,
            raw: data
          })}`
        )
      );
      return;
    }

    try {
      onAudio(mux(new Uint8Array(data)));
    } catch (error) {
      finished.reject(error);
    }
  });
  socket.onError(() =>
    finished.reject(new Error("Couldn't reach Claude's speech service, are you signed in at claude.ai?"))
  );
  socket.onClose(code => {
    const isNormal = code === NORMAL_CLOSE_CODE;
    if (isNormal) {
      finished.resolve();
      return;
    }

    finished.reject(new Error(`Claude's speech service closed the connection (${code})`));
  });
  signal?.addEventListener("abort", () => finished.reject(signal.reason), { once: true });

  try {
    await finished.promise;
  } finally {
    clearTimeout(timeoutId);
    socket.close();
  }
}

import { afterEach, describe, expect, it, vi } from "vitest";

import { getErrorMessage } from "@/lib/errors";

import { synthesizeWithChatGpt } from "./client";
import { CHATGPT_FIRST_ANSWER_TIMEOUT_MS } from "./constants";
import { CHATGPT_VOICES_REPLY } from "./voice-list.fixture";

const TOKEN = "secret.access-token";
const SELECTED_VOICE = "fathom";
const OTHER_VOICE = "orbit";
const SESSION_CALL = "GET /api/auth/session";
const VOICES_CALL = "GET /backend-api/settings/voices";
const PATCH_CALL = "PATCH /backend-api/settings/account_user_setting?feature=voice_name&value=orbit";
const SPEECH_CALL = "POST /backend-api/read-aloud/synthesize?format=mp3";
const SIGN_IN_MESSAGE = "Sign in at chatgpt.com to use ChatGPT's voices";

const ANSWERS: Record<string, () => Response> = {
  [SESSION_CALL]: () =>
    Response.json({
      accessToken: TOKEN,
      account: {
        id: "account-1"
      }
    }),
  [VOICES_CALL]: () => new Response(CHATGPT_VOICES_REPLY),
  [PATCH_CALL]: () => Response.json({}),
  [SPEECH_CALL]: () =>
    new Response(new Uint8Array([1, 2, 3]), {
      headers: {
        "Content-Type": "audio/mpeg"
      }
    })
};

function stubChatGpt(changedAnswers: Record<string, () => Response> = {}) {
  const answers = {
    ...ANSWERS,
    ...changedAnswers
  };
  const requests: {
    call: string;
    init: RequestInit;
  }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      const { pathname, search } = new URL(url);
      const call = `${init.method ?? "GET"} ${pathname}${search}`;
      requests.push({
        call,
        init
      });
      const answer = answers[call];
      if (!answer) {
        throw new Error(`Unexpected ${call}`);
      }

      return answer();
    })
  );
  return requests;
}

async function speak({ serverVoice, signal }: { serverVoice?: string; signal?: AbortSignal }) {
  let audioLength = 0;
  await synthesizeWithChatGpt({
    text: "Hello",
    voice: "chatgpt-Spruce",
    serverVoice,
    rate: 1,
    signal,
    onAudio(bytes) {
      audioLength += bytes.length;
    },
    onWordBoundary() {}
  });
  return audioLength;
}

describe("synthesizeWithChatGpt", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sets the picked voice in the account before it asks for the speech", async () => {
    const requests = stubChatGpt();
    expect(await speak({ serverVoice: OTHER_VOICE })).toBe(3);
    expect(requests.map(({ call }) => call)).toEqual([SESSION_CALL, VOICES_CALL, PATCH_CALL, SPEECH_CALL]);
    expect(requests[2]?.init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      "ChatGPT-Account-ID": "account-1"
    });
    expect(requests[3]?.init.body).toBe('{"text":"Hello"}');
  });

  it("leaves the account alone when it already has the picked voice", async () => {
    const requests = stubChatGpt();
    await speak({ serverVoice: SELECTED_VOICE });
    expect(requests.map(({ call }) => call)).toEqual([SESSION_CALL, VOICES_CALL, SPEECH_CALL]);
  });

  it("reads nothing when the voice can't be set", async () => {
    const requests = stubChatGpt({ [PATCH_CALL]: () => new Response(null, { status: 500 }) });
    await expect(speak({ serverVoice: OTHER_VOICE })).rejects.toThrow("ChatGPT refused the request (500)");
    expect(requests.map(({ call }) => call)).not.toContain(SPEECH_CALL);
  });

  it("asks nothing without the voice's id", async () => {
    const requests = stubChatGpt();
    await expect(speak({})).rejects.toThrow(SIGN_IN_MESSAGE);
    expect(requests).toEqual([]);
  });

  it.each([
    {
      reason: "an empty session",
      call: SESSION_CALL,
      answer: () => Response.json({}),
      message: SIGN_IN_MESSAGE
    },
    {
      reason: "a refused token",
      call: SPEECH_CALL,
      answer: () => new Response(TOKEN, { status: 401 }),
      message: SIGN_IN_MESSAGE
    },
    {
      reason: "a limit",
      call: SPEECH_CALL,
      answer: () => new Response(TOKEN, { status: 429 }),
      message: "You've reached ChatGPT's limit for now, try again later"
    },
    {
      reason: "a browser check",
      call: SPEECH_CALL,
      answer: () =>
        new Response(TOKEN, {
          status: 403,
          headers: {
            "cf-mitigated": "challenge"
          }
        }),
      message: "ChatGPT wants to check your browser, open chatgpt.com and try again"
    },
    {
      reason: "a page instead of audio",
      call: SPEECH_CALL,
      answer: () =>
        new Response(TOKEN, {
          headers: {
            "Content-Type": "text/html"
          }
        }),
      message: "ChatGPT answered with something other than audio"
    },
    {
      reason: "a session that isn't JSON",
      call: SESSION_CALL,
      answer: () => new Response(`"${TOKEN}`),
      message: "ChatGPT's session couldn't be read"
    },
    {
      reason: "a token no header can carry",
      call: SESSION_CALL,
      answer: () =>
        Response.json({
          accessToken: `${TOKEN}\n`,
          account: {
            id: "account-1"
          }
        }),
      message: "ChatGPT's session couldn't be read"
    },
    {
      reason: "no audio at all",
      call: SPEECH_CALL,
      answer: () =>
        new Response("", {
          headers: {
            "Content-Type": "audio/mpeg"
          }
        }),
      message: "ChatGPT sent no audio for this text"
    }
  ])("explains $reason without quoting the token", async ({ call, answer, message }) => {
    stubChatGpt({ [call]: answer });
    const error = await speak({ serverVoice: SELECTED_VOICE }).catch(getErrorMessage);
    expect(error).toBe(message);
  });

  it("stops before the account is changed when the reading was stopped", async () => {
    const reading = new AbortController();
    const signals: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, { signal }: RequestInit) => {
        signals.push(signal);
        reading.abort();
        signal?.throwIfAborted();
      })
    );
    await expect(
      speak({
        serverVoice: OTHER_VOICE,
        signal: reading.signal
      })
    ).rejects.toThrow(reading.signal.reason);
    expect(signals).toHaveLength(1);
  });

  it("gives up when nothing answers", async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, { signal }: RequestInit) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener("abort", () => reject(signal.reason));
          })
      )
    );
    const speaking = expect(speak({ serverVoice: OTHER_VOICE })).rejects.toThrow(
      "ChatGPT's speech service didn't answer"
    );
    await vi.advanceTimersByTimeAsync(CHATGPT_FIRST_ANSWER_TIMEOUT_MS);
    await speaking;
  });
});

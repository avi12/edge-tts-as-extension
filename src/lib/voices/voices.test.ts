import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage } from "wxt/utils/storage";

import { CHATGPT_VOICES, CHATGPT_VOICES_REPLY } from "@/lib/chatgpt-tts/voice-list.fixture";
import { CLAUDE_START_REPLY, CLAUDE_VOICES } from "@/lib/claude-tts/voice-list.fixture";
import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES, GOOGLE_VOICES_REPLY } from "@/lib/google-tts/voice-list.fixture";
import { StorageKey } from "@/lib/storage-key";

import { VoiceProvider } from "./voice-provider";
import {
  loadVoiceList,
  loadVoicesAround,
  renewVoiceList,
  replaceVoices,
  restoreVoiceList,
  VOICE_CACHE_VERSION,
  VoiceListStatus
} from "./voices";

enum Address {
  MICROSOFT_VOICES = "speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list",
  GEMINI_PAGE = "gemini.google.com/app",
  GOOGLE_VOICES = "gemini.google.com/_/BardChatUi/data/batchexecute",
  CLAUDE_ORGANIZATIONS = "claude.ai/api/organizations",
  CLAUDE_START = "claude.ai/edge-api/bootstrap/5b7f1b8e-6c0e-4f6e-9d57-2d6f6c1c0a11/app_start",
  CHATGPT_SESSION = "chatgpt.com/api/auth/session",
  CHATGPT_VOICES = "chatgpt.com/backend-api/settings/voices"
}

const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const SESSION_COOKIE = {
  name: "session",
  value: "session",
  domain: "example.com",
  hostOnly: false,
  httpOnly: true,
  path: "/",
  sameSite: "unspecified",
  secure: true,
  session: false,
  storeId: "0"
} as const;
const ARIA = {
  ShortName: "en-US-AriaNeural",
  FriendlyName: "Microsoft Aria Online (Natural) - English (United States)",
  Locale: "en-US",
  LocaleName: "English (United States)",
  Gender: VoiceGender.FEMALE,
  Description: "Positive, Confident"
};
const SERVED_ARIA = {
  ShortName: ARIA.ShortName,
  FriendlyName: ARIA.FriendlyName,
  Locale: ARIA.Locale,
  LocaleName: ARIA.LocaleName,
  Gender: ARIA.Gender,
  VoiceTag: {
    ContentCategories: ["News"],
    VoicePersonalities: ["Positive", "Confident"]
  }
};
const SIGNED_OUT_LIST = {
  status: VoiceListStatus.SIGNED_OUT,
  voices: []
};

const ANSWERS = {
  [Address.MICROSOFT_VOICES]: () => Response.json([SERVED_ARIA]),
  [Address.GEMINI_PAGE]: () => new Response('{"SNlM0e":"token"}'),
  [Address.GOOGLE_VOICES]: () => new Response(GOOGLE_VOICES_REPLY),
  [Address.CLAUDE_ORGANIZATIONS]: () =>
    Response.json([
      {
        uuid: "5b7f1b8e-6c0e-4f6e-9d57-2d6f6c1c0a11",
        capabilities: ["chat"]
      }
    ]),
  [Address.CLAUDE_START]: () => Response.json(CLAUDE_START_REPLY),
  [Address.CHATGPT_SESSION]: () =>
    Response.json({
      accessToken: "token",
      account: {
        id: "account-1"
      }
    }),
  [Address.CHATGPT_VOICES]: () => new Response(CHATGPT_VOICES_REPLY)
};

let isSignedIn = true;
let requests: string[] = [];

function stubServers(changedAnswers: Record<string, () => Response | Promise<Response>> = {}) {
  const answers = new Map(
    Object.entries({
      ...ANSWERS,
      ...changedAnswers
    })
  );
  vi.stubGlobal("fetch", async (url: string) => {
    const { host, pathname } = new URL(url);
    const address = `${host}${pathname}`;
    requests.push(address);
    const answer = answers.get(address);
    if (!answer) {
      throw new Error(`Unexpected ${address}`);
    }

    return answer();
  });
}

async function keepOldList({ key, voices }: { key: StorageKey; voices: object[] }) {
  await storage.setItem(key, {
    version: VOICE_CACHE_VERSION,
    voices,
    fetchedAt: Date.now() - TWO_DAYS_MS
  });
}

beforeEach(() => {
  fakeBrowser.reset();
  isSignedIn = true;
  requests = [];
  vi.spyOn(fakeBrowser.cookies, "get").mockImplementation(async () => (isSignedIn ? SESSION_COOKIE : null));
  stubServers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("what was heard of a voice", () => {
  it("outlives a newer list", async () => {
    const { voices } = await loadVoiceList(VoiceProvider.GOOGLE);
    const [firstVoice, ...otherVoices] = voices;
    await replaceVoices({
      provider: VoiceProvider.GOOGLE,
      voices: [
        {
          ...ARIA,
          ...firstVoice,
          HeardDescription: "British Accent"
        },
        ...otherVoices
      ]
    });
    const renewed = await renewVoiceList(VoiceProvider.GOOGLE);
    expect(renewed.voices.map(({ HeardDescription }) => HeardDescription)).toEqual([
      "British Accent",
      ...otherVoices.map(() => undefined)
    ]);
  });
});

describe("a fresh list", () => {
  it("is not used once its account signed out", async () => {
    await loadVoiceList(VoiceProvider.ANTHROPIC);
    isSignedIn = false;
    expect((await loadVoiceList(VoiceProvider.ANTHROPIC)).status).toBe(VoiceListStatus.SIGNED_OUT);
  });

  it("is asked for again when renewed", async () => {
    await loadVoiceList(VoiceProvider.OPENAI);
    const firstRequests = requests.length;
    await loadVoiceList(VoiceProvider.OPENAI);
    expect(requests).toHaveLength(firstRequests);
    await renewVoiceList(VoiceProvider.OPENAI);
    expect(requests).toHaveLength(firstRequests * 2);
  });
});

describe("a renewed list", () => {
  it("says why it is still the one from before", async () => {
    await loadVoiceList(VoiceProvider.ANTHROPIC);
    stubServers({ [Address.CLAUDE_ORGANIZATIONS]: () => new Response("", { status: 500 }) });
    const list = await renewVoiceList(VoiceProvider.ANTHROPIC);
    expect(list.voices).toEqual(CLAUDE_VOICES);
    expect(list.error).toBe("Claude refused the request (500)");
  });

  it("is gone when the session ended though its cookie stayed", async () => {
    await loadVoiceList(VoiceProvider.ANTHROPIC);
    stubServers({ [Address.CLAUDE_ORGANIZATIONS]: () => new Response("", { status: 401 }) });
    expect(await renewVoiceList(VoiceProvider.ANTHROPIC)).toEqual(SIGNED_OUT_LIST);
  });
});

describe("restoreVoiceList", () => {
  it("gives an old list without asking anybody", async () => {
    await keepOldList({
      key: StorageKey.CLAUDE_VOICES,
      voices: CLAUDE_VOICES
    });
    expect((await restoreVoiceList(VoiceProvider.ANTHROPIC)).voices).toEqual(CLAUDE_VOICES);
    expect((await restoreVoiceList(VoiceProvider.OPENAI)).status).toBe(VoiceListStatus.LOADING);
    expect(requests).toEqual([]);
  });

  it("gives none once its account signed out", async () => {
    await loadVoiceList(VoiceProvider.OPENAI);
    isSignedIn = false;
    expect(await restoreVoiceList(VoiceProvider.OPENAI)).toEqual(SIGNED_OUT_LIST);
  });
});

describe("loadVoicesAround", () => {
  it("asks only the company that was chosen, and only once", async () => {
    expect(await loadVoicesAround(VoiceProvider.GOOGLE)).toEqual(GOOGLE_VOICES);
    const expectedRequests = [Address.GEMINI_PAGE, Address.GOOGLE_VOICES];
    expect(requests).toEqual(expectedRequests);
    await loadVoicesAround(VoiceProvider.GOOGLE);
    expect(requests).toEqual(expectedRequests);
  });

  it("adds what is kept of the others", async () => {
    await loadVoiceList(VoiceProvider.ANTHROPIC);
    await loadVoiceList(VoiceProvider.OPENAI);
    expect(await loadVoicesAround(VoiceProvider.MICROSOFT)).toEqual([ARIA, ...CLAUDE_VOICES, ...CHATGPT_VOICES]);
  });

  it("answers with an old list without asking anybody", async () => {
    await keepOldList({
      key: StorageKey.GOOGLE_VOICES,
      voices: GOOGLE_VOICES
    });
    expect(await loadVoicesAround(VoiceProvider.GOOGLE)).toEqual(GOOGLE_VOICES);
    expect(requests).toEqual([]);
  });

  it("leaves out companies whose account signed out", async () => {
    await loadVoiceList(VoiceProvider.MICROSOFT);
    await loadVoiceList(VoiceProvider.ANTHROPIC);
    await loadVoiceList(VoiceProvider.OPENAI);
    isSignedIn = false;
    requests = [];
    expect(await loadVoicesAround(VoiceProvider.OPENAI)).toEqual([ARIA]);
    expect(requests).toEqual([]);
  });

  it("keeps the others' voices when the chosen one fails", async () => {
    await loadVoiceList(VoiceProvider.MICROSOFT);
    stubServers({ [Address.CHATGPT_SESSION]: () => new Response("", { status: 500 }) });
    expect(await loadVoicesAround(VoiceProvider.OPENAI)).toEqual([ARIA]);
  });
});

describe("loadVoiceList", () => {
  it.each([VoiceProvider.GOOGLE, VoiceProvider.ANTHROPIC, VoiceProvider.OPENAI])(
    "asks %s for nothing while nobody is signed in",
    async provider => {
      isSignedIn = false;
      expect(await loadVoiceList(provider)).toEqual(SIGNED_OUT_LIST);
      expect(requests).toEqual([]);
    }
  );

  it("keeps an old list after signing out only where its voices still read", async () => {
    isSignedIn = false;
    await keepOldList({
      key: StorageKey.GOOGLE_VOICES,
      voices: GOOGLE_VOICES
    });
    await keepOldList({
      key: StorageKey.CLAUDE_VOICES,
      voices: CLAUDE_VOICES
    });
    expect((await loadVoiceList(VoiceProvider.GOOGLE)).voices).toEqual(GOOGLE_VOICES);
    expect(await loadVoiceList(VoiceProvider.ANTHROPIC)).toEqual(SIGNED_OUT_LIST);
    expect(await storage.getItem(StorageKey.CLAUDE_VOICES)).toBeNull();
  });

  it("replaces a list that is over a day old", async () => {
    await keepOldList({
      key: StorageKey.GOOGLE_VOICES,
      voices: [ARIA]
    });
    expect((await loadVoiceList(VoiceProvider.GOOGLE)).voices).toEqual(GOOGLE_VOICES);
  });

  it("tells a failure from being signed out", async () => {
    stubServers({ [Address.CLAUDE_ORGANIZATIONS]: () => new Response("", { status: 500 }) });
    expect(await loadVoiceList(VoiceProvider.ANTHROPIC)).toEqual({
      status: VoiceListStatus.FAILED,
      voices: [],
      error: "Claude refused the request (500)"
    });
  });

  it("gives up on a site that hangs", async () => {
    vi.useFakeTimers();
    stubServers({ [Address.GEMINI_PAGE]: () => new Promise<Response>(() => {}) });
    const list = loadVoiceList(VoiceProvider.GOOGLE);
    await vi.runAllTimersAsync();
    expect(await list).toMatchObject({ status: VoiceListStatus.FAILED });
  });

  it("fetches again over a fresh cache an older version kept", async () => {
    await storage.setItem(StorageKey.VOICES, {
      voices: [],
      fetchedAt: Date.now()
    });
    expect((await loadVoiceList(VoiceProvider.MICROSOFT)).voices).toEqual([ARIA]);
  });

  it("fetches again over a cache in another shape", async () => {
    await storage.setItem(StorageKey.VOICES, {
      version: VOICE_CACHE_VERSION,
      voices: [{ ShortName: ARIA.ShortName }],
      fetchedAt: Date.now()
    });
    expect((await loadVoiceList(VoiceProvider.MICROSOFT)).voices).toEqual([ARIA]);
  });

  it("keeps a voice with a gender nobody documented and no words about it", async () => {
    stubServers({
      [Address.MICROSOFT_VOICES]: () =>
        Response.json([
          {
            ...SERVED_ARIA,
            Gender: "Robot",
            VoiceTag: {}
          }
        ])
    });
    const [voice] = (await loadVoiceList(VoiceProvider.MICROSOFT)).voices;
    expect(voice?.Gender).toBe(VoiceGender.UNKNOWN);
    expect(voice).not.toHaveProperty("Description");
  });
});

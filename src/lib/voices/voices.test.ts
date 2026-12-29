import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage } from "wxt/utils/storage";

import { CLAUDE_VOICES } from "@/lib/claude-tts/claude-voices";
import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES, GOOGLE_VOICES_REPLY } from "@/lib/google-tts/voice-list.fixture";
import { StorageKey } from "@/lib/storage-key";

import { loadVoices } from "./voices";

const SESSION_COOKIE = {
  name: "__Secure-1PSID",
  value: "session",
  domain: ".google.com",
  hostOnly: false,
  httpOnly: true,
  path: "/",
  sameSite: "unspecified",
  secure: true,
  session: false,
  storeId: "0"
} as const;
const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
const ARIA = {
  ShortName: "en-US-AriaNeural",
  FriendlyName: "Microsoft Aria Online (Natural) - English (United States)",
  Locale: "en-US",
  LocaleName: "English (United States)",
  Gender: VoiceGender.FEMALE
};

describe("loadVoices", () => {
  const fetchMicrosoft = vi.fn(async () => Response.json([ARIA]));
  const fetchPage = vi.fn(async () => new Response('{"SNlM0e":"token"}'));
  const fetchGoogle = vi.fn(async (_body: URLSearchParams) => new Response(GOOGLE_VOICES_REPLY));
  let isSignedIn = true;

  beforeEach(() => {
    fakeBrowser.reset();
    isSignedIn = true;
    vi.clearAllMocks();
    vi.stubGlobal("fetch", async (url: string, init?: { body: URLSearchParams }) => {
      if (url.endsWith("/app")) {
        return fetchPage();
      }

      const isGoogleCall = init !== undefined;
      return isGoogleCall ? fetchGoogle(init.body) : fetchMicrosoft();
    });
    vi.spyOn(fakeBrowser.cookies, "get").mockImplementation(async () => (isSignedIn ? SESSION_COOKIE : null));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("fetches both lists once, then reads them from the cache", async () => {
    const expected = {
      voices: [...CLAUDE_VOICES, ...GOOGLE_VOICES, ARIA],
      errors: []
    };
    expect(await loadVoices()).toEqual(expected);
    expect(await loadVoices()).toEqual(expected);
    expect(fetchMicrosoft).toHaveBeenCalledOnce();
    expect(fetchGoogle).toHaveBeenCalledOnce();
    expect(Object.fromEntries(fetchGoogle.mock.calls[0]?.[0] ?? [])).toEqual({
      "f.req": '[[["ehqUIc","[\\"en\\"]",null,"english"],["ehqUIc","[]",null,"every-language"]]]',
      at: "token"
    });
  });

  it("asks Google for nothing while nobody is signed in, and keeps the last list it sent", async () => {
    isSignedIn = false;
    expect((await loadVoices()).voices).toEqual([...CLAUDE_VOICES, ARIA]);
    await storage.setItem(StorageKey.GOOGLE_VOICES, {
      voices: GOOGLE_VOICES,
      fetchedAt: Date.now() - TWO_DAYS_MS
    });
    expect((await loadVoices()).voices).toEqual([...CLAUDE_VOICES, ...GOOGLE_VOICES, ARIA]);
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("replaces a list that is over a day old", async () => {
    await storage.setItem(StorageKey.GOOGLE_VOICES, {
      voices: [ARIA],
      fetchedAt: Date.now() - TWO_DAYS_MS
    });
    expect((await loadVoices()).voices).toEqual([...CLAUDE_VOICES, ...GOOGLE_VOICES, ARIA]);
  });

  it("keeps the other companies' voices when one fails, and says so", async () => {
    fetchGoogle.mockResolvedValueOnce(new Response("", { status: 500 }));
    expect(await loadVoices()).toEqual({
      voices: [...CLAUDE_VOICES, ARIA],
      errors: ["Couldn't get Google's voices (500)"]
    });
  });

  it("fetches again over a cache in another shape", async () => {
    await storage.setItem(StorageKey.VOICES, {
      voices: [{ ShortName: ARIA.ShortName }],
      fetchedAt: Date.now()
    });
    expect((await loadVoices()).voices).toContainEqual(ARIA);
    expect(fetchMicrosoft).toHaveBeenCalledOnce();
  });

  it("keeps the list when a voice has a gender nobody documented", async () => {
    fetchMicrosoft.mockResolvedValueOnce(
      Response.json([
        {
          ...ARIA,
          Gender: "Robot"
        }
      ])
    );
    expect((await loadVoices()).voices).toContainEqual({
      ...ARIA,
      Gender: VoiceGender.UNKNOWN
    });
  });
});

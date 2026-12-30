import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { hasSessionCookie } from "@/lib/voices/session-cookie";

import { fetchChatGptVoices } from "./voice-list";
import { CHATGPT_VOICES, CHATGPT_VOICES_REPLY } from "./voice-list.fixture";

vi.mock("@/lib/voices/session-cookie", () => ({ hasSessionCookie: vi.fn() }));

describe("parseChatGptVoices", () => {
  it("keeps the server's id, name and words", () => {
    expect(CHATGPT_VOICES[0]).toEqual({
      ShortName: "chatgpt-Arbor",
      ServerId: "fathom",
      FriendlyName: "ChatGPT Arbor",
      Locale: "mul",
      LocaleName: "Any language",
      Gender: VoiceGender.UNKNOWN,
      Description: "Easygoing and versatile · English (United Kingdom)"
    });
  });

  it("leaves out what the server doesn't say", () => {
    expect(CHATGPT_VOICES[1]?.Description).toBe("Test description");
    expect(CHATGPT_VOICES[2]).not.toHaveProperty("Description");
  });
});

describe("fetchChatGptVoices", () => {
  beforeEach(() => {
    vi.mocked(hasSessionCookie).mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks nothing when the browser holds no session", async () => {
    vi.mocked(hasSessionCookie).mockResolvedValue(false);
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    expect(await fetchChatGptVoices()).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("takes an ended session for signed out", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({}))
    );
    expect(await fetchChatGptVoices()).toBeNull();
  });

  it("lists the voices of the signed-in account", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            accessToken: "token",
            account: {
              id: "account"
            }
          })
        )
        .mockResolvedValueOnce(new Response(CHATGPT_VOICES_REPLY))
    );
    expect(await fetchChatGptVoices()).toEqual(CHATGPT_VOICES);
  });
});

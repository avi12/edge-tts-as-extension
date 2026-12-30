import { afterEach, describe, expect, it, vi } from "vitest";

import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { hasSessionCookie } from "@/lib/voices/session-cookie";

import { fetchClaudeVoices, parseClaudeVoices, readClaudeAccount } from "./voice-list";
import { CLAUDE_START_REPLY, CLAUDE_VOICES } from "./voice-list.fixture";

vi.mock(import("@/lib/voices/session-cookie"), () => ({ hasSessionCookie: vi.fn() }));

const ORGANIZATION = "5b7f1b8e-6c0e-4f6e-9d57-2d6f6c1c0a11";

function stubReplies(replies: Response[]) {
  const request = vi.fn(async (_url: string, _options: RequestInit) => replies.shift() ?? Response.error());
  vi.stubGlobal("fetch", request);
  return request;
}

function createOrganizationsReply() {
  return Response.json([
    {
      uuid: ORGANIZATION,
      capabilities: ["chat"]
    }
  ]);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseClaudeVoices", () => {
  it("keeps a voice once, under the first language that lists it", () => {
    expect(CLAUDE_VOICES.map(({ ShortName, Locale }) => [ShortName, Locale])).toEqual([
      ["claude-Buttery", "en"],
      ["claude-Airy", "en"],
      ["claude-Zh-CN-rouhe", "zh-CN"],
      ["claude-He-a", "he"]
    ]);
  });

  it("keeps the server's id and names, and nothing it didn't say", () => {
    expect(CLAUDE_VOICES[2]).toEqual({
      ShortName: "claude-Zh-CN-rouhe",
      ServerId: "zh-CN-rouhe",
      FriendlyName: "Claude 柔和",
      Locale: "zh-CN",
      LocaleName: "Chinese (Mandarin)",
      Gender: VoiceGender.MALE
    });
    expect(CLAUDE_VOICES[3]?.Gender).toBe(VoiceGender.UNKNOWN);
  });

  it("follows a rule that forces another list", () => {
    const { defaultValue } = CLAUDE_START_REPLY.org_growthbook.features["3144359428"];
    const [, , , hebrew] = defaultValue.speech_input.supported_languages;
    const voices = parseClaudeVoices({
      org_growthbook: {
        features: {
          "3144359428": {
            defaultValue,
            rules: [
              {},
              {
                force: {
                  speech_input: {
                    supported_languages: [hebrew]
                  }
                }
              }
            ]
          }
        }
      }
    });
    expect(voices.map(voice => voice.ServerId)).toEqual(["he-a"]);
  });
});

describe("fetchClaudeVoices", () => {
  it("asks nothing when the browser holds no session", async () => {
    vi.mocked(hasSessionCookie).mockResolvedValue(false);
    const request = stubReplies([]);

    expect(await fetchClaudeVoices()).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it("rides on the browser's cookies", async () => {
    vi.mocked(hasSessionCookie).mockResolvedValue(true);
    const request = stubReplies([createOrganizationsReply(), Response.json(CLAUDE_START_REPLY)]);

    expect(await fetchClaudeVoices()).toEqual(CLAUDE_VOICES);
    const [url, options] = request.mock.calls[1] ?? [];
    expect(url).toContain(`/edge-api/bootstrap/${ORGANIZATION}/app_start?`);
    expect(options).toEqual({ credentials: "include" });
  });

  it("is null once the session expired, and fails when the list doesn't come", async () => {
    vi.mocked(hasSessionCookie).mockResolvedValue(true);
    stubReplies([Response.json({}, { status: 403 }), createOrganizationsReply(), Response.json({}, { status: 500 })]);

    expect(await fetchClaudeVoices()).toBeNull();
    await expect(fetchClaudeVoices()).rejects.toThrow("500");
  });
});

describe("readClaudeAccount", () => {
  it("asks through the page it is given", async () => {
    const replies = [createOrganizationsReply(), Response.json(CLAUDE_START_REPLY)];

    expect(await readClaudeAccount(async () => replies.shift() ?? Response.error())).toEqual({
      organizationId: ORGANIZATION,
      voices: CLAUDE_VOICES
    });
  });
});

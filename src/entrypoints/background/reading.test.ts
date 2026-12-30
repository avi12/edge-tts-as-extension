import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage } from "wxt/utils/storage";

import { CHATGPT_SESSION_COOKIE } from "@/lib/chatgpt-tts/constants";
import { CHATGPT_VOICES } from "@/lib/chatgpt-tts/voice-list.fixture";
import { DEFAULT_VOICE } from "@/lib/edge-tts/constants";
import type { PlayerSpeakRequest } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { Command, IDLE_STATE, ReadingSource } from "@/lib/player/player-vocabulary";
import { DEFAULT_SETTINGS, saveSettings } from "@/lib/settings";
import { StorageKey } from "@/lib/storage-key";
import { VOICE_CACHE_VERSION } from "@/lib/voices/voices";

import { ensureOffscreen } from "./offscreen-document";
import { control, speak } from "./reading";

vi.mock("./offscreen-document", () => ({
  ensureOffscreen: vi.fn(),
  hasOffscreen: async () => true
}));

function speakText(text: string) {
  return speak({
    request: {
      text
    },
    source: ReadingSource.PAGE
  });
}

const CHATGPT_COOKIE = {
  name: CHATGPT_SESSION_COOKIE,
  value: "fake",
  domain: "chatgpt.com",
  hostOnly: true,
  path: "/",
  secure: true,
  httpOnly: true,
  sameSite: "lax",
  session: true,
  storeId: "0"
} as const;

describe("a reading that is still being prepared", () => {
  let playerOpening = Promise.withResolvers<void>();
  let spokenTexts: string[] = [];

  beforeEach(async () => {
    fakeBrowser.reset();
    await storage.setItem(StorageKey.VOICES, {
      voices: [],
      version: VOICE_CACHE_VERSION,
      fetchedAt: Date.now()
    });
    playerOpening = Promise.withResolvers();
    vi.mocked(ensureOffscreen).mockReturnValue(playerOpening.promise);
    spokenTexts = [];
    speechMessenger.removeAllListeners();
    speechMessenger.onMessage(SpeechMessage.PLAYER_CONTROL, () => IDLE_STATE);
    speechMessenger.onMessage(SpeechMessage.PLAYER_SPEAK, ({ data }) => {
      spokenTexts.push(data.text);
      return IDLE_STATE;
    });
  });

  it("is spoken once the player is open", async () => {
    const reading = speakText("Hello");
    playerOpening.resolve();
    await reading;
    expect(spokenTexts).toEqual(["Hello"]);
  });

  it("is dropped by a stop", async () => {
    const reading = speakText("Hello");
    await control(Command.STOP);
    playerOpening.resolve();
    await reading;
    expect(spokenTexts).toEqual([]);
  });

  it("is dropped by a newer reading", async () => {
    const readings = [speakText("Old"), speakText("New")];
    playerOpening.resolve();
    await Promise.all(readings);
    expect(spokenTexts).toEqual(["New"]);
  });
});

describe("the voice a reading gets", () => {
  let request: PlayerSpeakRequest | undefined;

  beforeEach(async () => {
    fakeBrowser.reset();
    vi.mocked(ensureOffscreen).mockResolvedValue();
    // Signed in to ChatGPT only
    vi.spyOn(fakeBrowser.cookies, "get").mockImplementation(async ({ name }) =>
      name === CHATGPT_SESSION_COOKIE ? CHATGPT_COOKIE : null
    );
    await storage.setItem(StorageKey.VOICES, {
      voices: [],
      version: VOICE_CACHE_VERSION,
      fetchedAt: Date.now()
    });
    await storage.setItem(StorageKey.CHATGPT_VOICES, {
      voices: CHATGPT_VOICES,
      version: VOICE_CACHE_VERSION,
      fetchedAt: Date.now()
    });
    request = undefined;
    speechMessenger.removeAllListeners();
    speechMessenger.onMessage(SpeechMessage.PLAYER_SPEAK, ({ data }) => {
      request = data;
      return IDLE_STATE;
    });
  });

  async function speakIn({ voice, source }: { voice: string; source: ReadingSource }) {
    await speak({
      request: {
        text: "Hello",
        voice
      },
      source
    });
    return request;
  }

  it("is ChatGPT's from the popup, with the id its server knows", async () => {
    expect(
      await speakIn({
        voice: "chatgpt-Spruce",
        source: ReadingSource.POPUP
      })
    ).toMatchObject({
      voice: "chatgpt-Spruce",
      serverVoice: "orbit"
    });
  });

  it.each([ReadingSource.PAGE, ReadingSource.EXTENSION])(
    "stays the listener's when a %s asks for one of ChatGPT's, which would change the account",
    async source => {
      expect(
        await speakIn({
          voice: "chatgpt-Spruce",
          source
        })
      ).toMatchObject({ voice: DEFAULT_VOICE });
    }
  );

  it("gives way to its company's first once it is no longer listed", async () => {
    const [firstVoice] = CHATGPT_VOICES;
    expect(
      await speakIn({
        voice: "chatgpt-Retired",
        source: ReadingSource.POPUP
      })
    ).toMatchObject({
      voice: firstVoice?.ShortName,
      serverVoice: firstVoice?.ServerId
    });
  });

  it.each([ReadingSource.PAGE, ReadingSource.EXTENSION])(
    "is not swapped for a %s, when that would change the account",
    async source => {
      await saveSettings({
        ...DEFAULT_SETTINGS,
        voice: "chatgpt-Retired"
      });
      expect(
        await speakIn({
          voice: "chatgpt-Spruce",
          source
        })
      ).toMatchObject({
        voice: "chatgpt-Retired",
        voiceError: "OpenAI no longer has this voice, pick another one"
      });
    }
  );

  it("comes with the reason when it cannot read", async () => {
    expect(
      await speakIn({
        voice: "google-Orbit",
        source: ReadingSource.PAGE
      })
    ).toMatchObject({ voiceError: "Sign in to Gemini to use this voice" });
  });
});

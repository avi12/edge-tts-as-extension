import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ContentScriptContext } from "wxt/utils/content-script-context";
import { storage } from "wxt/utils/storage";

// Beside the messenger rather than the script: WXT builds every .ts file directly in entrypoints/, tests included
import bridgeScript from "@/entrypoints/narration-bridge.content";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { IDLE_STATE } from "@/lib/player/player-vocabulary";
import { DEFAULT_SETTINGS, saveSettings } from "@/lib/settings";
import { StorageKey } from "@/lib/storage-key";

import type * as narrationBridge from "./narration-bridge";
import { NarrationMessage } from "./narration-bridge";

const SAVED_VOICE = "google-Orbit";
const PICKED_VOICE = "chatgpt-Spruce";
const FORGED_VOICE = "chatgpt-Forged";
const FASTER_RATE = 1.5;
const SAVED_SETTINGS = {
  ...DEFAULT_SETTINGS,
  voice: SAVED_VOICE
};

const page = vi.hoisted(() => ({
  handlers: new Map<string, (message: { data?: unknown }) => unknown>(),
  sent: new Array<string>()
}));

vi.mock("./narration-bridge", async importOriginal => ({
  ...(await importOriginal<typeof narrationBridge>()),
  narrationMessenger: {
    onMessage: (key: string, handler: (message: { data?: unknown }) => unknown) => page.handlers.set(key, handler),
    async sendMessage(key: string) {
      page.sent.push(key);
    }
  }
}));

let isVoiceKnown = true;
let askedVoices: string[] = [];
let spokenRequests: unknown[] = [];

async function askBridge({ key, data }: { key: NarrationMessage; data?: unknown }) {
  return page.handlers.get(key)?.({ data });
}

function stubUserActivation(isActive: boolean) {
  vi.stubGlobal("navigator", {
    userActivation: {
      isActive
    }
  });
}

async function pickVoice() {
  await askBridge({
    key: NarrationMessage.SET_VOICE,
    data: PICKED_VOICE
  });
}

beforeEach(async () => {
  fakeBrowser.reset();
  isVoiceKnown = true;
  askedVoices = [];
  spokenRequests = [];
  page.handlers.clear();
  stubUserActivation(true);
  // What WXT's context for a content script reaches for
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", new EventTarget());
  speechMessenger.removeAllListeners();
  speechMessenger.onMessage(SpeechMessage.GET_VOICE, () => SAVED_VOICE);
  speechMessenger.onMessage(SpeechMessage.SET_VOICE, ({ data }) => {
    askedVoices.push(data);
    return isVoiceKnown;
  });
  speechMessenger.onMessage(SpeechMessage.SPEAK, ({ data }) => {
    spokenRequests.push(data);
    return IDLE_STATE;
  });
  await saveSettings(SAVED_SETTINGS);
  await bridgeScript.main(new ContentScriptContext("narration-bridge", { noScriptStartedPostMessage: true }));
  page.sent = [];
});

describe("a voice picked in the page", () => {
  it("replaces the popup's in that frame and leaves the settings alone", async () => {
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(SAVED_VOICE);
    await pickVoice();
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(PICKED_VOICE);
    expect(await storage.getItem(StorageKey.SETTINGS)).toEqual(SAVED_SETTINGS);
  });

  it("goes along with what the page asks to be spoken", async () => {
    await pickVoice();
    await askBridge({
      key: NarrationMessage.SPEAK,
      data: {
        text: "Hello",
        pickedVoice: FORGED_VOICE
      }
    });
    expect(spokenRequests).toEqual([
      {
        text: "Hello",
        pickedVoice: PICKED_VOICE
      }
    ]);
  });

  it("cannot be forged by the page", async () => {
    await askBridge({
      key: NarrationMessage.SPEAK,
      data: {
        text: "Hello",
        pickedVoice: FORGED_VOICE
      }
    });
    expect(spokenRequests).toHaveLength(1);
    expect(spokenRequests).not.toContainEqual(expect.objectContaining({ pickedVoice: FORGED_VOICE }));
  });

  it("is refused without a click", async () => {
    stubUserActivation(false);
    await pickVoice();
    expect(askedVoices).toEqual([]);
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(SAVED_VOICE);
  });

  it("is refused when the background does not know it", async () => {
    isVoiceKnown = false;
    await pickVoice();
    expect(askedVoices).toEqual([PICKED_VOICE]);
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(SAVED_VOICE);
  });
});

describe("a change in the popup", () => {
  it("of the voice drops the page's pick and tells the page", async () => {
    await pickVoice();
    await saveSettings({
      ...SAVED_SETTINGS,
      voice: "google-Nova"
    });
    await vi.waitFor(() => expect(page.sent).toEqual([NarrationMessage.EXTENSION_READY]));
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(SAVED_VOICE);
  });

  it("of the speed keeps the page's pick", async () => {
    await pickVoice();
    await saveSettings({
      ...SAVED_SETTINGS,
      rate: FASTER_RATE
    });
    expect(page.sent).toEqual([]);
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(PICKED_VOICE);
  });

  it("of the speed keeps the page's pick even when nothing was saved before", async () => {
    await storage.removeItem(StorageKey.SETTINGS);
    await pickVoice();
    page.sent = [];
    await saveSettings({
      ...DEFAULT_SETTINGS,
      rate: FASTER_RATE
    });
    expect(page.sent).toEqual([]);
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(PICKED_VOICE);
  });
});

it.each([StorageKey.VOICES, StorageKey.GOOGLE_VOICES, StorageKey.CLAUDE_VOICES, StorageKey.CHATGPT_VOICES])(
  "a change to %s tells the page and keeps its pick",
  async key => {
    await pickVoice();
    await storage.setItem(key, { voices: [] });
    await vi.waitFor(() => expect(page.sent).toEqual([NarrationMessage.EXTENSION_READY]));
    expect(await askBridge({ key: NarrationMessage.GET_VOICE })).toBe(PICKED_VOICE);
  }
);

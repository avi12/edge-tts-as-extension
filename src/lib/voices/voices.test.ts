import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage } from "wxt/utils/storage";

import { CLAUDE_VOICES } from "@/lib/claude-tts/claude-voices";
import { VoiceGender } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES } from "@/lib/google-tts/google-voices";

import { loadVoices } from "./voices";

const CACHE_KEY = "local:voices";
const ARIA = {
  ShortName: "en-US-AriaNeural",
  FriendlyName: "Microsoft Aria Online (Natural) - English (United States)",
  Locale: "en-US",
  LocaleName: "English (United States)",
  Gender: VoiceGender.FEMALE
};

describe("loadVoices", () => {
  const fetchList = vi.fn(async () => Response.json([ARIA]));

  beforeEach(() => {
    fakeBrowser.reset();
    fetchList.mockClear();
    vi.stubGlobal("fetch", fetchList);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads a fresh cache without asking the service", async () => {
    await storage.setItem(CACHE_KEY, {
      voices: [ARIA],
      fetchedAt: Date.now()
    });
    expect(await loadVoices()).toEqual([...CLAUDE_VOICES, ...GOOGLE_VOICES, ARIA]);
    expect(fetchList).not.toHaveBeenCalled();
  });

  it("fetches again over a cache in another shape", async () => {
    await storage.setItem(CACHE_KEY, {
      voices: [{ ShortName: ARIA.ShortName }],
      fetchedAt: Date.now()
    });
    expect(await loadVoices()).toEqual([...CLAUDE_VOICES, ...GOOGLE_VOICES, ARIA]);
    expect(fetchList).toHaveBeenCalledOnce();
  });

  it("keeps the list when a voice has a gender nobody documented", async () => {
    fetchList.mockResolvedValueOnce(
      Response.json([
        {
          ...ARIA,
          Gender: "Robot"
        }
      ])
    );
    expect(await loadVoices()).toEqual([
      ...CLAUDE_VOICES,
      ...GOOGLE_VOICES,
      {
        ...ARIA,
        Gender: VoiceGender.UNKNOWN
      }
    ]);
  });
});

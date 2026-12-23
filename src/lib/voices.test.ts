import { loadVoices } from "@/lib/voices";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { storage } from "wxt/utils/storage";

const CACHE_KEY = "local:voices";
const ARIA = {
  ShortName: "en-US-AriaNeural",
  FriendlyName: "Microsoft Aria Online (Natural) - English (United States)",
  Locale: "en-US",
  LocaleName: "English (United States)",
  Gender: "Female"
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
    expect(await loadVoices()).toEqual([ARIA]);
    expect(fetchList).not.toHaveBeenCalled();
  });

  it("fetches again over a cache in another shape", async () => {
    await storage.setItem(CACHE_KEY, {
      voices: [{ ShortName: ARIA.ShortName }],
      fetchedAt: Date.now()
    });
    expect(await loadVoices()).toEqual([ARIA]);
    expect(fetchList).toHaveBeenCalledOnce();
  });
});

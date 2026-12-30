import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { VoiceProvider } from "@/lib/voices/voice-provider";
import { createVoiceList, loadVoiceList, VoiceListStatus } from "@/lib/voices/voices";

import { openSignIn, watchSignInTab } from "./sign-in-tab";

vi.mock(import("@/lib/voices/voices"), async importOriginal => ({
  ...(await importOriginal()),
  loadVoiceList: vi.fn()
}));

const CLAUDE_PAGE = "https://claude.ai/new";
const HOUR_MS = 60 * 60 * 1000;

function answerWith(status: VoiceListStatus) {
  vi.mocked(loadVoiceList).mockResolvedValue(createVoiceList({ status }));
}

async function finishLoading({ tabId, url }: { tabId: number; url: string }) {
  const tab = await fakeBrowser.tabs.get(tabId);
  await fakeBrowser.tabs.onUpdated.trigger(
    tabId,
    { status: "complete" },
    {
      ...tab,
      url
    }
  );
}

async function openClaude() {
  await openSignIn(VoiceProvider.ANTHROPIC);
  const tabs = await fakeBrowser.tabs.query({});
  return Math.max(...tabs.map(({ id }) => id ?? 0));
}

describe("watchSignInTab", () => {
  const removeTab = vi.spyOn(fakeBrowser.tabs, "remove");

  beforeEach(() => {
    fakeBrowser.reset();
    vi.useRealTimers();
    vi.mocked(loadVoiceList).mockReset();
    removeTab.mockReset().mockResolvedValue();
    watchSignInTab();
  });

  it("closes the tab once the company gives its voices, and only once", async () => {
    const tabId = await openClaude();
    answerWith(VoiceListStatus.SIGNED_OUT);
    await finishLoading({
      tabId,
      url: "https://claude.ai/login"
    });
    expect(removeTab).not.toHaveBeenCalled();

    answerWith(VoiceListStatus.LOADED);
    const page = {
      tabId,
      url: CLAUDE_PAGE
    };
    await finishLoading(page);
    await finishLoading(page);
    expect(removeTab.mock.calls).toEqual([[tabId]]);
  });

  it("leaves it open on another site, where the sign-in is still going", async () => {
    const tabId = await openClaude();
    answerWith(VoiceListStatus.LOADED);
    await finishLoading({
      tabId,
      url: "https://accounts.google.com/"
    });
    expect(loadVoiceList).not.toHaveBeenCalled();
    expect(removeTab).not.toHaveBeenCalled();
  });

  it("never closes a tab the listener opened", async () => {
    await openClaude();
    answerWith(VoiceListStatus.LOADED);
    const { id = 0 } = await fakeBrowser.tabs.create({ url: CLAUDE_PAGE });
    await finishLoading({
      tabId: id,
      url: CLAUDE_PAGE
    });
    expect(removeTab).not.toHaveBeenCalled();
  });

  it("forgets the tab after a browser restart, and after a while", async () => {
    answerWith(VoiceListStatus.LOADED);
    const firstTabId = await openClaude();
    await fakeBrowser.runtime.onStartup.trigger();
    await finishLoading({
      tabId: firstTabId,
      url: CLAUDE_PAGE
    });

    const secondTabId = await openClaude();
    vi.setSystemTime(Date.now() + HOUR_MS);
    await finishLoading({
      tabId: secondTabId,
      url: CLAUDE_PAGE
    });
    expect(removeTab).not.toHaveBeenCalled();
  });
});

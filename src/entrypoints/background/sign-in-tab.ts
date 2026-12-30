import { storage } from "wxt/utils/storage";

import { StorageKey } from "@/lib/storage-key";
import { getSignInSite } from "@/lib/voices/sign-in-sites";
import { VoiceProvider } from "@/lib/voices/voice-provider";
import { loadVoiceList, VoiceListStatus } from "@/lib/voices/voices";
import { z } from "@/lib/zod";

// Ours: long enough to find a password and a code. A tab still open after that is left to the listener
const SIGN_IN_WINDOW_MS = 30 * 60 * 1000;
const LOADED_STATUS = "complete";

const signInTabSchema = z.object({
  tabId: z.int().nonnegative(),
  provider: z.enum(VoiceProvider),
  openedAt: z.int().nonnegative()
});

type SignInTab = z.infer<typeof signInTabSchema>;

// Stored, because the service worker is stopped long before a sign-in is over
const signInTab = storage.defineItem<SignInTab | null>(StorageKey.SIGN_IN_TAB, { fallback: null });

async function readSignInTab(tabId: number) {
  const parsed = signInTabSchema.safeParse(await signInTab.getValue());
  const isOurs = parsed.success && parsed.data.tabId === tabId && Date.now() - parsed.data.openedAt < SIGN_IN_WINDOW_MS;
  return isOurs ? parsed.data : null;
}

export async function openSignIn(provider: VoiceProvider) {
  const site = getSignInSite(provider);
  if (!site) {
    return;
  }

  const [activeTab] = await browser.tabs.query({
    active: true,
    lastFocusedWindow: true
  });
  // Closing a tab goes back to the one that opened it
  const { id } = await browser.tabs.create({
    url: site.url,
    openerTabId: activeTab?.id
  });
  if (id !== undefined) {
    await signInTab.setValue({
      tabId: id,
      provider,
      openedAt: Date.now()
    });
  }
}

function isOnSite({ url, siteUrl }: Record<"url" | "siteUrl", string | undefined>) {
  const siteOrigin = siteUrl && new URL(siteUrl).origin;
  return url !== undefined && new URL(url).origin === siteOrigin;
}

// The company giving its voices is what tells that the sign-in worked: its pages open signed out too
async function closeOnceSignedIn({ tabId, url }: { tabId: number; url: string | undefined }) {
  const opened = await readSignInTab(tabId);
  const isBackOnSite =
    opened !== null &&
    isOnSite({
      url,
      siteUrl: getSignInSite(opened.provider)?.url
    });
  if (!isBackOnSite) {
    return;
  }

  const { status } = await loadVoiceList(opened.provider);
  // Read again: another page load in the tab may have closed it meanwhile, or the listener did
  const isStillOpen = (await readSignInTab(tabId)) !== null;
  const isDone = status === VoiceListStatus.LOADED && isStillOpen;
  if (!isDone) {
    return;
  }

  await signInTab.removeValue();
  await browser.tabs.remove(tabId);
}

export function watchSignInTab() {
  browser.tabs.onUpdated.addListener(async (tabId, { status }, { url }) => {
    if (status === LOADED_STATUS) {
      await closeOnceSignedIn({
        tabId,
        url
      });
    }
  });
  browser.tabs.onRemoved.addListener(async tabId => {
    if (await readSignInTab(tabId)) {
      await signInTab.removeValue();
    }
  });
  // Tab ids start over with the browser, so a kept one could be anybody's tab
  browser.runtime.onStartup.addListener(() => signInTab.removeValue());
}

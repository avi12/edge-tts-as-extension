import { storage } from "wxt/utils/storage";

import { CLAUDE_VOICES } from "@/lib/claude-tts/claude-voices";
import { fetchVoices, type Voice, voicesSchema } from "@/lib/edge-tts/voice-list";
import { getErrorMessage } from "@/lib/errors";
import { fetchGoogleVoices } from "@/lib/google-tts/voice-list";
import { StorageKey } from "@/lib/storage-key";
import { z } from "@/lib/zod";

import { VoiceProvider } from "./voice-provider";

// Our cache window, not the services': Microsoft's list is over 300 voices that change between Edge releases, so a
// day saves the round trip without going stale in any way a user would notice
const VOICE_CACHE_MS = 24 * 60 * 60 * 1000;

// A cache an older version wrote in another shape is fetched again rather than read
const voiceCacheSchema = z.object({
  voices: voicesSchema,
  fetchedAt: z.int().nonnegative()
});

type VoiceCache = z.infer<typeof voiceCacheSchema>;

// Local, not sync: nothing here was chosen by the user, it is only a cache that saves a network round
// trip, and Microsoft's list is far past sync's 102,400 byte quota
// https://developer.chrome.com/docs/extensions/reference/api/storage#property-sync-sync-QUOTA_BYTES
function createCachedList({ key, fetchList }: { key: StorageKey; fetchList: () => Promise<Voice[] | null> }) {
  const cache = storage.defineItem<VoiceCache | null>(key, { fallback: null });

  // The list last fetched outlives its day for as long as the service gives no newer one
  return async () => {
    const parsed = voiceCacheSchema.safeParse(await cache.getValue());
    const isCacheFresh = parsed.success && Date.now() - parsed.data.fetchedAt < VOICE_CACHE_MS;
    if (isCacheFresh) {
      return parsed.data.voices;
    }

    try {
      const voices = await fetchList();
      if (voices) {
        await cache.setValue({
          voices,
          fetchedAt: Date.now()
        });
        return voices;
      }
    } catch (error) {
      if (!parsed.success) {
        throw error;
      }
    }

    return parsed.data?.voices ?? [];
  };
}

const VOICE_LISTS = {
  [VoiceProvider.CLAUDE]: async () => CLAUDE_VOICES,
  [VoiceProvider.GOOGLE]: createCachedList({
    key: StorageKey.GOOGLE_VOICES,
    fetchList: fetchGoogleVoices
  }),
  [VoiceProvider.MICROSOFT]: createCachedList({
    key: StorageKey.VOICES,
    fetchList: fetchVoices
  })
};

export async function loadProviderVoices(provider: VoiceProvider) {
  return VOICE_LISTS[provider]();
}

// One company's failure leaves the others' voices
export async function loadVoices() {
  const lists = await Promise.allSettled(Object.values(VOICE_LISTS).map(loadList => loadList()));
  return {
    voices: lists.flatMap(list => (list.status === "fulfilled" ? list.value : [])),
    errors: lists.flatMap(list => (list.status === "rejected" ? [getErrorMessage(list.reason)] : []))
  };
}

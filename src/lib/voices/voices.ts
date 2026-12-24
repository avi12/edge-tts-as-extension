import { storage } from "wxt/utils/storage";

import { CLAUDE_VOICES } from "@/lib/claude-tts/claude-voices";
import { fetchVoices, voicesSchema } from "@/lib/edge-tts/voice-list";
import { GOOGLE_VOICES } from "@/lib/google-tts/google-voices";
import { StorageKey } from "@/lib/storage-key";
import { z } from "@/lib/zod";

// Our cache window, not the service's: the list is over 300 voices that change between Edge releases, so a
// day saves the round trip without going stale in any way a user would notice
const VOICE_CACHE_MS = 24 * 60 * 60 * 1000;

// A cache an older version wrote in another shape is fetched again rather than read
const voiceCacheSchema = z.object({
  voices: voicesSchema,
  fetchedAt: z.int().nonnegative()
});

type VoiceCache = z.infer<typeof voiceCacheSchema>;

// Local, not sync: nothing here was chosen by the user, it is only a cache that saves a network round
// trip, and the whole list is far past sync's 102,400 byte quota
// https://developer.chrome.com/docs/extensions/reference/api/storage#property-sync-sync-QUOTA_BYTES
const voiceCache = storage.defineItem<VoiceCache | null>(StorageKey.VOICES, { fallback: null });

async function loadMicrosoftVoices() {
  const parsed = voiceCacheSchema.safeParse(await voiceCache.getValue());
  const isCacheFresh = parsed.success && Date.now() - parsed.data.fetchedAt < VOICE_CACHE_MS;
  if (isCacheFresh) {
    return parsed.data.voices;
  }

  const voices = await fetchVoices();
  await voiceCache.setValue({
    voices,
    fetchedAt: Date.now()
  });
  return voices;
}

export async function loadVoices() {
  return [...CLAUDE_VOICES, ...GOOGLE_VOICES, ...(await loadMicrosoftVoices())];
}

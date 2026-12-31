import { storage } from "wxt/utils/storage";

import { CHATGPT_ORIGIN, CHATGPT_SESSION_COOKIE } from "@/lib/chatgpt-tts/constants";
import { fetchChatGptVoices } from "@/lib/chatgpt-tts/voice-list";
import { CLAUDE_ORIGIN, SESSION_COOKIE } from "@/lib/claude-tts/constants";
import { fetchClaudeVoices } from "@/lib/claude-tts/voice-list";
import { fetchVoices, type Voice, voicesSchema } from "@/lib/edge-tts/voice-list";
import { getErrorMessage } from "@/lib/errors";
import { fetchGoogleVoices } from "@/lib/google-tts/voice-list";
import { StorageKey } from "@/lib/storage-key";
import { z } from "@/lib/zod";

import { hasSessionCookie } from "./session-cookie";
import { VoiceProvider } from "./voice-provider";

// Our cache window, not the services': Microsoft's list is over 300 voices that change between Edge releases, so a
// day saves the round trip without going stale in any way a user would notice
const VOICE_CACHE_MS = 24 * 60 * 60 * 1000;
// Ours: a site that hangs must not keep a reading or the popup waiting
const LIST_TIMEOUT_MS = 10_000;

export enum VoiceListStatus {
  LOADING = "loading",
  LOADED = "loaded",
  SIGNED_OUT = "signed-out",
  FAILED = "failed"
}

export function createVoiceList({
  status,
  voices = [],
  error
}: {
  status: VoiceListStatus;
  voices?: Voice[];
  error?: string;
}) {
  return {
    status,
    voices,
    error
  };
}

export type VoiceList = ReturnType<typeof createVoiceList>;

function createLoadedList(voices: Voice[]) {
  return createVoiceList({
    status: VoiceListStatus.LOADED,
    voices
  });
}

// Raised whenever a list says more about its voices. One kept by an older version still parses, but would go
// without the new words until its day is over. The first version wrote no number
export const VOICE_CACHE_VERSION = 3;

// A cache of another version or shape is fetched again rather than read
const voiceCacheSchema = z.object({
  version: z.literal(VOICE_CACHE_VERSION),
  voices: voicesSchema,
  fetchedAt: z.int().nonnegative()
});

type VoiceCache = z.infer<typeof voiceCacheSchema>;

// What was heard of a voice outlives the list it was heard for
function keepHeard({ voices, keptVoices }: Record<"voices" | "keptVoices", Voice[]>) {
  const heard = new Map(keptVoices.map(({ ShortName, HeardDescription }) => [ShortName, HeardDescription]));
  return voices.map(voice => {
    const HeardDescription = heard.get(voice.ShortName);
    return HeardDescription === undefined
      ? voice
      : {
          ...voice,
          HeardDescription
        };
  });
}

// Local, not sync: nothing here was chosen by the user, it is only a cache that saves a network round
// trip, and Microsoft's list is far past sync's 102,400 byte quota
// https://developer.chrome.com/docs/extensions/reference/api/storage#property-sync-sync-QUOTA_BYTES
function createCachedList({
  key,
  fetchList,
  sessionCookie
}: {
  key: StorageKey;
  fetchList: () => Promise<Voice[] | null>;
  // Of a company whose voices no longer read once the account that listed them has signed out
  sessionCookie?: Parameters<typeof hasSessionCookie>[0];
}) {
  const cache = storage.defineItem<VoiceCache | null>(key, { fallback: null });

  async function fetchInTime() {
    const timeout = Promise.withResolvers<never>();
    const timeoutId = setTimeout(
      () => timeout.reject(new Error("The voice list took too long to load")),
      LIST_TIMEOUT_MS
    );
    try {
      return await Promise.race([fetchList(), timeout.promise]);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function readKept() {
    return voiceCacheSchema.safeParse(await cache.getValue());
  }

  // A renewed list is asked for again even while the kept one is fresh, and tells when it could not be had
  async function load({ isRenewed = false } = {}) {
    const parsed = await readKept();
    const keptVoices = parsed.success ? parsed.data.voices : null;
    const isCacheFresh = parsed.success && Date.now() - parsed.data.fetchedAt < VOICE_CACHE_MS;
    const isCacheUsed = isCacheFresh && !isRenewed && (!sessionCookie || (await hasSessionCookie(sessionCookie)));
    if (isCacheUsed) {
      return createLoadedList(parsed.data.voices);
    }

    try {
      const fetchedVoices = await fetchInTime();
      if (fetchedVoices) {
        const voices = keepHeard({
          voices: fetchedVoices,
          keptVoices: keptVoices ?? []
        });
        await cache.setValue({
          version: VOICE_CACHE_VERSION,
          voices,
          fetchedAt: Date.now()
        });
        return createLoadedList(voices);
      }
    } catch (error) {
      // The list last fetched outlives its day for as long as the service gives no newer one
      if (keptVoices && !isRenewed) {
        return createLoadedList(keptVoices);
      }

      return createVoiceList({
        status: keptVoices ? VoiceListStatus.LOADED : VoiceListStatus.FAILED,
        voices: keptVoices ?? [],
        error: getErrorMessage(error)
      });
    }

    if (keptVoices && !sessionCookie) {
      return createVoiceList({
        status: VoiceListStatus.LOADED,
        voices: keptVoices,
        error: isRenewed ? "you're signed out" : undefined
      });
    }

    await cache.removeValue();
    return createVoiceList({ status: VoiceListStatus.SIGNED_OUT });
  }

  return {
    load,
    async restore() {
      const isSignedOut = sessionCookie !== undefined && !(await hasSessionCookie(sessionCookie));
      if (isSignedOut) {
        return createVoiceList({ status: VoiceListStatus.SIGNED_OUT });
      }

      const parsed = await readKept();
      return parsed.success
        ? createLoadedList(parsed.data.voices)
        : createVoiceList({ status: VoiceListStatus.LOADING });
    },
    async replaceVoices(voices: Voice[]) {
      const parsed = await readKept();
      if (parsed.success) {
        await cache.setValue({
          ...parsed.data,
          voices
        });
      }
    }
  };
}

const VOICE_LISTS = {
  [VoiceProvider.MICROSOFT]: createCachedList({
    key: StorageKey.VOICES,
    fetchList: fetchVoices
  }),
  [VoiceProvider.GOOGLE]: createCachedList({
    key: StorageKey.GOOGLE_VOICES,
    fetchList: fetchGoogleVoices
  }),
  [VoiceProvider.ANTHROPIC]: createCachedList({
    key: StorageKey.CLAUDE_VOICES,
    fetchList: fetchClaudeVoices,
    sessionCookie: {
      url: CLAUDE_ORIGIN,
      name: SESSION_COOKIE
    }
  }),
  [VoiceProvider.OPENAI]: createCachedList({
    key: StorageKey.CHATGPT_VOICES,
    fetchList: fetchChatGptVoices,
    sessionCookie: {
      url: CHATGPT_ORIGIN,
      name: CHATGPT_SESSION_COOKIE
    }
  })
};

// What the browser holds of a list, however old, without asking the company: to show until loadVoiceList answers
export async function restoreVoiceList(provider: VoiceProvider) {
  return VOICE_LISTS[provider].restore();
}

// Never rejects: a list that could not be had says why
export async function loadVoiceList(provider: VoiceProvider) {
  return VOICE_LISTS[provider].load();
}

export async function replaceVoices({ provider, voices }: { provider: VoiceProvider; voices: Voice[] }) {
  await VOICE_LISTS[provider].replaceVoices(voices);
}

export async function renewVoiceList(provider: VoiceProvider) {
  return VOICE_LISTS[provider].load({ isRenewed: true });
}

// What is kept of every company's list, so it answers at once. Only the given one's is waited for when nothing is kept
export async function loadVoicesAround(provider: VoiceProvider) {
  const lists = await Promise.all(
    Object.values(VoiceProvider).map(async option => {
      const keptList = await restoreVoiceList(option);
      const isAsked = option === provider && keptList.status === VoiceListStatus.LOADING;
      return isAsked ? loadVoiceList(option) : keptList;
    })
  );
  return lists.flatMap(({ voices }) => voices);
}

let refreshing: Promise<void> | null = null;

async function refreshOnce() {
  try {
    await Promise.all(Object.values(VoiceProvider).map(loadVoiceList));
  } finally {
    refreshing = null;
  }
}

// Asks only for the lists that are missing or a day old, once for however many pages want them
export async function refreshVoiceLists() {
  refreshing ??= refreshOnce();
  await refreshing;
}

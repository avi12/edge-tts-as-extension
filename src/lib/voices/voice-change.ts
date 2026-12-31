import { DEFAULT_VOICE } from "@/lib/edge-tts/constants";
import type { Settings } from "@/lib/settings";

type StoredSettings = Partial<Settings> | null;

// Kept free of zod for the bridge content script. Settings that were never saved hold the default voice
export function isVoiceChanged({ settings, oldSettings }: Record<"settings" | "oldSettings", StoredSettings>) {
  return (settings?.voice ?? DEFAULT_VOICE) !== (oldSettings?.voice ?? DEFAULT_VOICE);
}

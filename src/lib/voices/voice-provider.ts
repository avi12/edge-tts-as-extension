// Zod-free, so the narration runtime embedded in pages can name a voice's provider too

export enum VoiceProvider {
  MICROSOFT = "Microsoft",
  GOOGLE = "Google"
}

// Ours: Google's voices go by plain names, while a Microsoft one always starts with its locale
export const GOOGLE_VOICE_PREFIX = "google-";

// A voice travels by its name alone - in the settings, the messages and the external API - so the name is
// what says whose it is
export function getVoiceProvider(shortName: string) {
  return shortName.startsWith(GOOGLE_VOICE_PREFIX) ? VoiceProvider.GOOGLE : VoiceProvider.MICROSOFT;
}

// Zod-free, so the narration runtime embedded in pages can name a voice's provider too

export enum VoiceProvider {
  MICROSOFT = "Microsoft",
  GOOGLE = "Google",
  ANTHROPIC = "Anthropic",
  OPENAI = "OpenAI"
}

// Ours: the other companies' voices go by plain names, while a Microsoft one always starts with its locale
export const GOOGLE_VOICE_PREFIX = "google-";
export const CLAUDE_VOICE_PREFIX = "claude-";
export const CHATGPT_VOICE_PREFIX = "chatgpt-";

const PREFIXED_PROVIDERS = [
  [GOOGLE_VOICE_PREFIX, VoiceProvider.GOOGLE],
  [CLAUDE_VOICE_PREFIX, VoiceProvider.ANTHROPIC],
  [CHATGPT_VOICE_PREFIX, VoiceProvider.OPENAI]
] as const;

// A voice travels by its name alone - in the settings, the messages and the external API - so the name is
// what says whose it is
export function getVoiceProvider(shortName: string) {
  const prefixed = PREFIXED_PROVIDERS.find(([prefix]) => shortName.startsWith(prefix));
  return prefixed ? prefixed[1] : VoiceProvider.MICROSOFT;
}

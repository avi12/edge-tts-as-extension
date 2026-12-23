import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import { ANY_LANGUAGE } from "@/lib/voices/language";
import { GOOGLE_VOICE_PREFIX } from "@/lib/voices/voice-provider";

const ANY_LANGUAGE_LOCALE = {
  Locale: ANY_LANGUAGE,
  LocaleName: "Any language"
};
// The server swaps these three for another voice when the text is not in English
const ENGLISH_LOCALE = {
  Locale: "en-US",
  LocaleName: "English (United States)"
};

// Gemini's own list needs a signed-in page, so it is written out here: each voice's name there, and the id the
// speech server knows it by (research/gemini.md)
const VOICES = [
  ["Polaris", "E22", VoiceGender.FEMALE, ENGLISH_LOCALE],
  ["Flare", "E20", VoiceGender.FEMALE, ENGLISH_LOCALE],
  ["Glow", "E5", VoiceGender.MALE, ENGLISH_LOCALE],
  ["Capella", "capella", VoiceGender.FEMALE, ANY_LANGUAGE_LOCALE],
  ["Dipper", "dipper", VoiceGender.MALE, ANY_LANGUAGE_LOCALE],
  ["Eclipse", "eclipse", VoiceGender.FEMALE, ANY_LANGUAGE_LOCALE],
  ["Lyra", "lyra", VoiceGender.FEMALE, ANY_LANGUAGE_LOCALE],
  ["Nova", "nova", VoiceGender.MALE, ANY_LANGUAGE_LOCALE],
  ["Orbit", "orbit", VoiceGender.MALE, ANY_LANGUAGE_LOCALE],
  ["Orion", "orion", VoiceGender.MALE, ANY_LANGUAGE_LOCALE],
  ["Pegasus", "pegasus", VoiceGender.MALE, ANY_LANGUAGE_LOCALE],
  ["Ursa", "ursa", VoiceGender.FEMALE, ANY_LANGUAGE_LOCALE],
  ["Vega", "vega", VoiceGender.FEMALE, ANY_LANGUAGE_LOCALE]
] as const;

const SERVER_IDS = new Map<string, string>(VOICES.map(([name, id]) => [`${GOOGLE_VOICE_PREFIX}${name}`, id]));

export const GOOGLE_VOICES = VOICES.map<Voice>(([name, , Gender, locale]) => ({
  ShortName: `${GOOGLE_VOICE_PREFIX}${name}`,
  FriendlyName: `Google ${name}`,
  Gender,
  ...locale
}));

// Without an id the server reads in a voice of its own choosing
export function getServerId(shortName: string) {
  return SERVER_IDS.get(shortName);
}

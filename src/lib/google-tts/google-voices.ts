import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import { ANY_LANGUAGE } from "@/lib/voices/language";
import { GOOGLE_VOICE_PREFIX } from "@/lib/voices/voice-provider";

// The server calls every one of these voices en-us. The accents are measured from their sound (research/gemini.md)
const ANY_LANGUAGE_AMERICAN = {
  Locale: ANY_LANGUAGE,
  LocaleName: "Any language (US accent)"
};
const ANY_LANGUAGE_BRITISH = {
  Locale: ANY_LANGUAGE,
  LocaleName: "Any language (UK accent)"
};
// The server swaps the English ones for another voice when the text is in another language
const ENGLISH_AMERICAN = {
  Locale: "en-US",
  LocaleName: "English (United States)"
};
const ENGLISH_BRITISH = {
  Locale: "en-GB",
  LocaleName: "English (United Kingdom)"
};

// Gemini's own list needs a signed-in page, so it is written out here: each voice's name there, and the id the
// speech server knows it by (research/gemini.md)
const VOICES = [
  ["Polaris", "E22", VoiceGender.FEMALE, ENGLISH_BRITISH],
  ["Flare", "E20", VoiceGender.FEMALE, ENGLISH_AMERICAN],
  ["Glow", "E5", VoiceGender.MALE, ENGLISH_AMERICAN],
  ["Capella", "capella", VoiceGender.FEMALE, ANY_LANGUAGE_BRITISH],
  ["Dipper", "dipper", VoiceGender.MALE, ANY_LANGUAGE_AMERICAN],
  ["Eclipse", "eclipse", VoiceGender.FEMALE, ANY_LANGUAGE_AMERICAN],
  ["Lyra", "lyra", VoiceGender.FEMALE, ANY_LANGUAGE_AMERICAN],
  ["Nova", "nova", VoiceGender.MALE, ANY_LANGUAGE_AMERICAN],
  ["Orbit", "orbit", VoiceGender.MALE, ANY_LANGUAGE_AMERICAN],
  ["Orion", "orion", VoiceGender.MALE, ANY_LANGUAGE_AMERICAN],
  ["Pegasus", "pegasus", VoiceGender.MALE, ANY_LANGUAGE_AMERICAN],
  ["Ursa", "ursa", VoiceGender.FEMALE, ANY_LANGUAGE_AMERICAN],
  ["Vega", "vega", VoiceGender.FEMALE, ANY_LANGUAGE_AMERICAN]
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

import type { Voice, VoiceGender } from "@/lib/edge-tts/voice-list";

import { getVoiceProvider } from "./voice-provider";

// The shape FriendlyName actually arrives in from the Read Aloud voice list (the Azure REST reference
// documents the other fields but not this one), measured against the live list:
// "Microsoft Aria Online (Natural) - English (United States)" -> "Aria". Our own lists of the other
// companies' voices write theirs the same way: "Google Orbit"
// The names go by the product, the company beside them is the provider's
const VOICE_NAME_PREFIX = /^(?:Microsoft|Google|Claude|ChatGPT) /;
const VOICE_NAME_SUFFIX = / Online.*$/;
// The service's multilingual voices carry the word in their ShortName, and read text in any language. In a
// name it is glued on: "EmmaMultilingual"
// https://learn.microsoft.com/azure/ai-services/speech-service/language-support?tabs=tts#multilingual-voices
export const MULTILINGUAL_MARKER = "Multilingual";
const MULTILINGUAL_SUFFIX = new RegExp(`(?<=\\p{Ll})${MULTILINGUAL_MARKER}$`, "u");

// "en-IN-NeerjaExpressiveNeural" goes by the same name as "en-IN-NeerjaNeural". Only the ShortName tells them apart
const EXPRESSIVE_SHORT_NAME = /ExpressiveNeural$/;

export function getVoiceName(voice: Voice) {
  const name = voice.FriendlyName.replace(VOICE_NAME_PREFIX, "")
    .replace(VOICE_NAME_SUFFIX, "")
    .replace(MULTILINGUAL_SUFFIX, " (Multilingual)");
  return EXPRESSIVE_SHORT_NAME.test(voice.ShortName) ? `${name} (Expressive)` : name;
}

// Typed by the enum but written out, because importing its value would bring zod into the narration runtime
const UNSTATED_GENDER: `${VoiceGender.UNKNOWN}` = "Unknown";

export function getStatedGender(voice: Voice) {
  const isStated = `${voice.Gender}` !== UNSTATED_GENDER;
  return isStated ? voice.Gender : undefined;
}

const DETAIL_SEPARATOR = " · ";

export function joinDetails(details: (string | undefined)[]) {
  return details.filter(Boolean).join(DETAIL_SEPARATOR);
}

// How it sounds, in the service's own words where it has them
export function getDescription({ Description, HeardDescription }: Voice) {
  return Description ?? HeardDescription;
}

// All there is to say after the name
export function getVoiceDetails(voice: Voice) {
  return joinDetails([
    getVoiceProvider(voice.ShortName),
    getDescription(voice),
    voice.LocaleName,
    getStatedGender(voice)
  ]);
}

export function getVoiceLabel(voice: Voice) {
  return joinDetails([getVoiceName(voice), getVoiceDetails(voice)]);
}

// LocaleName is a language with its region behind it, "English (United States)" - or bare, "Catalan". Our own
// "Any language (UK accent)" is written the same way
const LANGUAGE_AND_REGION = /^(?<language>.+?)(?: \((?<region>.+)\))?$/;

export function getLanguageName(voice: Voice) {
  return LANGUAGE_AND_REGION.exec(voice.LocaleName)?.groups?.language ?? voice.LocaleName;
}

export function getRegionName(voice: Voice) {
  return LANGUAGE_AND_REGION.exec(voice.LocaleName)?.groups?.region;
}

const WORD_GAPS = /[^\p{L}\p{N}]+/u;

function splitWords(text: string) {
  return text.toLowerCase().split(WORD_GAPS).filter(Boolean);
}

// Whether each word typed starts a word of the text, in any order
export function matchesQuery({ text, query }: { text: string; query: string }) {
  const words = splitWords(text);
  return splitWords(query).every(typedWord => words.some(word => word.startsWith(typedWord)));
}

// By label, the server's description included, product ("claude") or locale: "goo male" finds Google's male voices, and only those
export function searchVoices({ voices, query }: { voices: Voice[]; query: string }) {
  return voices.filter(voice =>
    matchesQuery({
      text: `${getVoiceLabel(voice)} ${voice.FriendlyName} ${voice.Locale}`,
      query
    })
  );
}

import type { Voice } from "@/lib/edge-tts/voice-list";

import { getVoiceProvider } from "./voice-provider";

// The shape FriendlyName actually arrives in from the Read Aloud voice list (the Azure REST reference
// documents the other fields but not this one), measured against the live list:
// "Microsoft Aria Online (Natural) - English (United States)" -> "Aria". Our own list of Google's voices
// writes theirs the same way: "Google Orbit"
const VOICE_NAME_PREFIX = /^(?:Microsoft|Google) /;
const VOICE_NAME_SUFFIX = / Online.*$/;
// The service's multilingual voices carry the word in their ShortName, and read text in any language. In a
// name it is glued on: "EmmaMultilingual"
// https://learn.microsoft.com/azure/ai-services/speech-service/language-support?tabs=tts#multilingual-voices
export const MULTILINGUAL_MARKER = "Multilingual";
const MULTILINGUAL_SUFFIX = new RegExp(`(?<=\\p{Ll})${MULTILINGUAL_MARKER}$`, "u");

export function getVoiceName(voice: Voice) {
  return voice.FriendlyName.replace(VOICE_NAME_PREFIX, "")
    .replace(VOICE_NAME_SUFFIX, "")
    .replace(MULTILINGUAL_SUFFIX, " (Multilingual)");
}

export function getVoiceLabel(voice: Voice) {
  return [getVoiceName(voice), getVoiceProvider(voice.ShortName), voice.LocaleName, voice.Gender].join(" · ");
}

// LocaleName is a language with its region behind it, "English (United States)" - or bare, "Catalan". Our own
// "Any language (UK accent)" is written the same way
const LANGUAGE_AND_REGION = /^(?<language>.+?)(?: \((?<region>.+)\))?$/;

export function getLanguageName(voice: Voice) {
  return LANGUAGE_AND_REGION.exec(voice.LocaleName)?.groups?.language ?? voice.LocaleName;
}

// The whole LocaleName when it has no region: "Catalan"
export function getRegionName(voice: Voice) {
  return LANGUAGE_AND_REGION.exec(voice.LocaleName)?.groups?.region ?? voice.LocaleName;
}

// Enough beside voices of the same company and language
export function getShortVoiceLabel(voice: Voice) {
  return [getVoiceName(voice), getRegionName(voice), voice.Gender].join(" · ");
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

// By label or locale: "goo male" finds Google's male voices, and only those
export function searchVoices({ voices, query }: { voices: Voice[]; query: string }) {
  return voices.filter(voice =>
    matchesQuery({
      text: `${getVoiceLabel(voice)} ${voice.Locale}`,
      query
    })
  );
}

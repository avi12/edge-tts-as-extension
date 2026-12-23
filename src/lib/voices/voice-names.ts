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

const WORD_GAPS = /[^\p{L}\p{N}]+/u;

function splitWords(text: string) {
  return text.toLowerCase().split(WORD_GAPS).filter(Boolean);
}

// The voices whose label or locale has a word starting with each word typed, in any order: "goo male" finds
// Google's male voices, and only those
export function searchVoices({ voices, query }: { voices: Voice[]; query: string }) {
  const typedWords = splitWords(query);
  return voices.filter(voice => {
    const voiceWords = splitWords(`${getVoiceLabel(voice)} ${voice.Locale}`);
    return typedWords.every(typedWord => voiceWords.some(voiceWord => voiceWord.startsWith(typedWord)));
  });
}

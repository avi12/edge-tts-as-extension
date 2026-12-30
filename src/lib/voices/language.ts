import { LOCALE_SEPARATOR } from "@/lib/edge-tts/constants";
import type { Voice, VoiceGender } from "@/lib/edge-tts/voice-list";

import { getVoiceProvider } from "./voice-provider";

// ISO 639-1 codes, the same ones a voice's Locale starts with
enum ScriptLanguage {
  JAPANESE = "ja",
  HEBREW = "he",
  ARABIC = "ar",
  RUSSIAN = "ru",
  GREEK = "el",
  KOREAN = "ko",
  CHINESE = "zh",
  THAI = "th",
  HINDI = "hi",
  ARMENIAN = "hy",
  GEORGIAN = "ka"
}

// Unicode script properties (UTS #18) that name their language outright. Latin is shared by too many
// languages to guess from
// https://unicode.org/reports/tr18/#Script_Property
const SCRIPT_LANGUAGES = [
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/gu, ScriptLanguage.JAPANESE],
  [/\p{Script=Hebrew}/gu, ScriptLanguage.HEBREW],
  [/\p{Script=Arabic}/gu, ScriptLanguage.ARABIC],
  [/\p{Script=Cyrillic}/gu, ScriptLanguage.RUSSIAN],
  [/\p{Script=Greek}/gu, ScriptLanguage.GREEK],
  [/\p{Script=Hangul}/gu, ScriptLanguage.KOREAN],
  [/\p{Script=Han}/gu, ScriptLanguage.CHINESE],
  [/\p{Script=Thai}/gu, ScriptLanguage.THAI],
  [/\p{Script=Devanagari}/gu, ScriptLanguage.HINDI],
  [/\p{Script=Armenian}/gu, ScriptLanguage.ARMENIAN],
  [/\p{Script=Georgian}/gu, ScriptLanguage.GEORGIAN]
] as const;

// What ISO 639-2 calls "multiple languages": the locale of a voice that reads whichever the text is in
// https://www.loc.gov/standards/iso639-2/php/code_list.php
export const ANY_LANGUAGE = "mul";

const LATIN_LETTER = /\p{Script=Latin}/gu;
// BCP 47 puts a 2 to 3 letter language first and gives each later subtag 2 to 8 characters (section 2.1) -
// matched loosely, only to tell a tag from free text
// https://www.rfc-editor.org/rfc/rfc5646
const LANGUAGE_TAG = /^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i;

// The language whose script most of the letters are written in, or null when Latin (or nothing) wins
export function detectLanguage(text: string) {
  function countLetters(pattern: RegExp) {
    return text.match(pattern)?.length ?? 0;
  }

  let detectedLanguage: ScriptLanguage | null = null;
  let mostLetters = countLetters(LATIN_LETTER);
  for (const [pattern, language] of SCRIPT_LANGUAGES) {
    const letters = countLetters(pattern);
    const isMoreLikely = letters > mostLetters;
    if (isMoreLikely) {
      detectedLanguage = language;
      mostLetters = letters;
    }
  }

  return detectedLanguage;
}

export function getLanguage(locale: string) {
  return locale.split(LOCALE_SEPARATOR)[0]?.toLowerCase() ?? "";
}

// A bare language means its main region, e.g. fr is fr-FR and he is he-IL
export function getLikelyLocale(locale: string) {
  if (!LANGUAGE_TAG.test(locale)) {
    return locale;
  }

  const { language, region } = new Intl.Locale(locale).maximize();
  return region ? `${language}${LOCALE_SEPARATOR}${region}` : language;
}

export function findVoice({ voices, shortName }: { voices: Voice[]; shortName: string | null }) {
  return voices.find(voice => voice.ShortName === shortName);
}

export function isFluent({ voice, locale }: { voice: Voice; locale: string }) {
  const voiceLanguage = getLanguage(voice.Locale);
  return voiceLanguage === ANY_LANGUAGE || voiceLanguage === getLanguage(locale);
}

const FALLBACK_LANGUAGE = "en";

// The voice that reads for a picked one. Once its company no longer lists it, that is the company's first in a language
// the listener reads, else in English, else its first. Undefined while none of the company's voices are known
export function findVoiceInUse({
  voices,
  shortName,
  userLocales
}: {
  voices: Voice[];
  shortName: string;
  userLocales: readonly string[];
}) {
  const pickedVoice = findVoice({
    voices,
    shortName
  });
  if (pickedVoice) {
    return pickedVoice;
  }

  const provider = getVoiceProvider(shortName);
  const providerVoices = voices.filter(voice => getVoiceProvider(voice.ShortName) === provider);
  for (const locale of [...userLocales, FALLBACK_LANGUAGE]) {
    const fluentVoice = providerVoices.find(voice =>
      isFluent({
        voice,
        locale
      })
    );
    if (fluentVoice) {
      return fluentVoice;
    }
  }

  return providerVoices[0];
}

// The exact locale asked for first, then the gender
export function findClosestVoice({
  voices,
  locale,
  gender
}: {
  voices: Voice[];
  locale: string;
  gender: VoiceGender | undefined;
}) {
  const likelyLocale = getLikelyLocale(locale).toLowerCase();

  function isExactLocale(voice: Voice) {
    return voice.Locale.toLowerCase() === likelyLocale;
  }

  function isSameGender(voice: Voice) {
    return voice.Gender === gender;
  }

  return (
    voices.find(voice => isExactLocale(voice) && isSameGender(voice)) ??
    voices.find(isExactLocale) ??
    voices.find(isSameGender) ??
    voices[0]
  );
}

// Keeps the preferred voice when it already speaks the language, otherwise the closest voice that does. Always one
// of the same provider's, so a text never goes to a company the listener did not pick
export function pickVoice({
  voices,
  locale,
  preferredVoice
}: {
  voices: Voice[];
  locale: string;
  preferredVoice: string;
}) {
  const provider = getVoiceProvider(preferredVoice);
  const preferred = findVoice({
    voices,
    shortName: preferredVoice
  });
  const isPreferredFluent =
    preferred !== undefined &&
    isFluent({
      voice: preferred,
      locale
    });
  if (isPreferredFluent) {
    return preferredVoice;
  }

  const fluentVoices = voices.filter(
    voice =>
      getVoiceProvider(voice.ShortName) === provider &&
      isFluent({
        voice,
        locale
      })
  );
  const closestVoice = findClosestVoice({
    voices: fluentVoices,
    locale,
    gender: preferred?.Gender
  });
  return closestVoice?.ShortName ?? preferredVoice;
}

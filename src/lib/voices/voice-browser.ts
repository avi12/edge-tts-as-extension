import type { Voice, VoiceGender } from "@/lib/edge-tts/voice-list";

import { ANY_LANGUAGE, findClosestVoice, findVoice, getLanguage, getLikelyLocale, isFluent } from "./language";
import {
  getDescription,
  getLanguageName,
  getRegionName,
  getStatedGender,
  joinDetails,
  matchesQuery,
  searchVoices
} from "./voice-names";
import { getVoiceProvider, VoiceProvider } from "./voice-provider";

// How a voice is looked for: whose it is, then what it reads, then the voice itself
export interface VoiceFilter {
  provider: VoiceProvider;
  language: string;
}

interface LanguageOption {
  language: string;
  name: string;
  // In the language itself, e.g. עברית
  nativeName: string;
  voiceCount: number;
}

// These companies' voices each speak a language of their own, so that is chosen first. The others' read any language,
// and are all in one list
const PROVIDERS_BY_LANGUAGE = new Set([VoiceProvider.MICROSOFT, VoiceProvider.ANTHROPIC]);

export function isBrowsedByLanguage(provider: VoiceProvider) {
  return PROVIDERS_BY_LANGUAGE.has(provider);
}

function isOffered({ voice, filter }: { voice: Voice; filter: VoiceFilter }) {
  return (
    getVoiceProvider(voice.ShortName) === filter.provider &&
    isFluent({
      voice,
      locale: filter.language
    })
  );
}

// What a voice's row says after its name. Of the voices of the chosen company and language, only what tells them
// apart: a word they all share would repeat on every row
export function createVoiceDescriber({ voices, filter }: { voices: Voice[]; filter: VoiceFilter }) {
  function getOfferedDetails(voice: Voice) {
    return [getDescription(voice), getRegionName(voice), getStatedGender(voice)];
  }

  const [firstDetails, ...otherDetails] = voices
    .filter(voice =>
      isOffered({
        voice,
        filter
      })
    )
    .map(getOfferedDetails);

  const isAlone = otherDetails.length === 0;
  const tellingDetails = firstDetails?.map(
    (firstDetail, iDetail) => isAlone || otherDetails.some(details => details[iDetail] !== firstDetail)
  );

  return (voice: Voice) => {
    const isListed = isOffered({
      voice,
      filter
    });
    const provider = getVoiceProvider(voice.ShortName);
    return {
      otherProvider: provider === filter.provider ? undefined : provider,
      details: joinDetails(
        isListed
          ? getOfferedDetails(voice).filter((_, iDetail) => tellingDetails?.[iDetail])
          : [getDescription(voice), voice.LocaleName, getStatedGender(voice)]
      )
    };
  };
}

// The user's own region of a language, or its main one
function getHomeLocale({ language, userLocales }: { language: string; userLocales: readonly string[] }) {
  return getLikelyLocale(userLocales.find(locale => getLanguage(locale) === language) ?? language);
}

// The user's own region of the language first
function listVoices({
  voices,
  filter,
  userLocales
}: {
  voices: Voice[];
  filter: VoiceFilter;
  userLocales: readonly string[];
}) {
  const homeLocale = getHomeLocale({
    language: filter.language,
    userLocales
  });
  const offeredVoices = voices.filter(voice =>
    isOffered({
      voice,
      filter
    })
  );
  return [
    ...offeredVoices.filter(voice => voice.Locale === homeLocale),
    ...offeredVoices.filter(voice => voice.Locale !== homeLocale)
  ];
}

// Until something is typed, the voices of the chosen company and language. Typing searches all of them, those first
export function findVoices({
  voices,
  filter,
  userLocales,
  query
}: {
  voices: Voice[];
  filter: VoiceFilter;
  userLocales: readonly string[];
  query: string;
}) {
  const offeredVoices = listVoices({
    voices,
    filter,
    userLocales
  });
  if (query.trim() === "") {
    return offeredVoices;
  }

  return searchVoices({
    voices: [...new Set([...offeredVoices, ...voices])],
    query
  });
}

function getNativeName(language: string) {
  return new Intl.DisplayNames([language], { type: "language" }).of(language) ?? "";
}

// The languages a company's voices read: any language first, then the user's own, then by name
export function listLanguages({
  voices,
  provider,
  userLocales
}: {
  voices: Voice[];
  provider: VoiceProvider;
  userLocales: readonly string[];
}) {
  const providerVoices = voices.filter(voice => getVoiceProvider(voice.ShortName) === provider);
  const languageNames = new Map(providerVoices.map(voice => [getLanguage(voice.Locale), getLanguageName(voice)]));
  const firstLanguages = [ANY_LANGUAGE, ...userLocales.map(getLanguage)];

  function getRank(language: string) {
    const iFirst = firstLanguages.indexOf(language);
    return iFirst < 0 ? firstLanguages.length : iFirst;
  }

  return [...languageNames]
    .map<LanguageOption>(([language, name]) => ({
      language,
      name,
      nativeName: language === ANY_LANGUAGE ? name : getNativeName(language),
      voiceCount: providerVoices.filter(voice =>
        isFluent({
          voice,
          locale: language
        })
      ).length
    }))
    .sort(
      (first, second) => getRank(first.language) - getRank(second.language) || first.name.localeCompare(second.name)
    );
}

export function searchLanguages({ languages, query }: { languages: LanguageOption[]; query: string }) {
  return languages.filter(({ language, name, nativeName }) =>
    matchesQuery({
      text: `${name} ${nativeName} ${language}`,
      query
    })
  );
}

// The language to show for a company: the first wanted one it has, else one that suits any text, else the user's
export function chooseLanguage({
  languages,
  wantedLanguages,
  userLocales
}: {
  languages: LanguageOption[];
  wantedLanguages: (string | null)[];
  userLocales: readonly string[];
}) {
  const offeredLanguages = new Set(languages.map(({ language }) => language));
  return (
    [...wantedLanguages, ANY_LANGUAGE, ...userLocales.map(getLanguage)].find(
      language => language !== null && offeredLanguages.has(language)
    ) ??
    languages[0]?.language ??
    ANY_LANGUAGE
  );
}

// The voice to land on in a company and language: one used there before, else the closest to the voice left behind
export function chooseVoice({
  voices,
  filter,
  userLocales,
  recentVoices,
  gender
}: {
  voices: Voice[];
  filter: VoiceFilter;
  userLocales: readonly string[];
  recentVoices: string[];
  gender: VoiceGender | undefined;
}) {
  const offeredVoices = listVoices({
    voices,
    filter,
    userLocales
  });
  const recentVoice = recentVoices.find(shortName =>
    findVoice({
      voices: offeredVoices,
      shortName
    })
  );
  return (
    recentVoice ??
    findClosestVoice({
      voices: offeredVoices,
      locale: getHomeLocale({
        language: filter.language,
        userLocales
      }),
      gender
    })?.ShortName
  );
}

<script lang="ts">
  import type { Voice } from "@/lib/edge-tts/voice-list";
  import { GEMINI_APP_URL } from "@/lib/google-tts/gemini-page";
  import type { Settings } from "@/lib/settings";
  import { ANY_LANGUAGE, findVoice, getLanguage, isFluent } from "@/lib/voices/language";
  import {
    chooseLanguage,
    chooseVoice,
    findVoices,
    isOffered,
    listLanguages,
    searchLanguages,
    type VoiceFilter
  } from "@/lib/voices/voice-browser";
  import { getRegionName, getVoiceName } from "@/lib/voices/voice-names";
  import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";

  import ProviderSwitch from "./ProviderSwitch.svelte";
  import SearchField from "./SearchField.svelte";

  const userLocales = navigator.languages;

  const {
    voices,
    settings,
    readingVoice,
    onchange
  }: {
    voices: Voice[];
    settings: Settings;
    readingVoice: Voice | undefined;
    onchange: (patch: Partial<Settings>) => void;
  } = $props();

  // Kept apart from the voice, because a voice for any language does not say which one it was picked for
  let wantedLanguage = $state<string | null>(null);
  let recentVoices: string[] = [];
  let isGoogleAsked = $state(false);

  const isLoading = $derived(voices.length === 0);
  const pickedVoice = $derived(
    findVoice({
      voices,
      shortName: settings.voice
    })
  );
  const provider = $derived(getVoiceProvider(settings.voice));
  // Google lists its voices to a signed-in account only
  const isGoogleListed = $derived(voices.some(voice => getVoiceProvider(voice.ShortName) === VoiceProvider.GOOGLE));
  const isGoogleWanted = $derived(isGoogleAsked || provider === VoiceProvider.GOOGLE);
  const isGoogleSignInNeeded = $derived(isGoogleWanted && !isGoogleListed && !isLoading);
  const languages = $derived(
    listLanguages({
      voices,
      provider,
      userLocales
    })
  );
  const isWantedLanguageRead = $derived.by(() => {
    if (!pickedVoice || wantedLanguage === null) {
      return false;
    }

    return isFluent({
      voice: pickedVoice,
      locale: wantedLanguage
    });
  });
  const pickedLanguage = $derived(pickedVoice ? getLanguage(pickedVoice.Locale) : null);
  const language = $derived(
    chooseLanguage({
      languages,
      wantedLanguages: [isWantedLanguageRead ? wantedLanguage : null, pickedLanguage],
      userLocales
    })
  );
  const filter = $derived<VoiceFilter>({
    provider,
    language
  });

  function pickVoice(voice: string) {
    recentVoices = [...new Set([voice, settings.voice, ...recentVoices])];
    onchange({ voice });
  }

  // Lands on a voice right away, so the fields always show the voice that would read
  function moveTo(nextFilter: VoiceFilter) {
    const voice = chooseVoice({
      voices,
      filter: nextFilter,
      userLocales,
      recentVoices: [settings.voice, ...recentVoices],
      gender: pickedVoice?.Gender
    });
    if (voice) {
      pickVoice(voice);
    }
  }

  function switchProvider(nextProvider: VoiceProvider) {
    isGoogleAsked = nextProvider === VoiceProvider.GOOGLE;
    wantedLanguage ??= language;
    moveTo({
      provider: nextProvider,
      language: chooseLanguage({
        languages: listLanguages({
          voices,
          provider: nextProvider,
          userLocales
        }),
        wantedLanguages: [wantedLanguage],
        userLocales
      })
    });
  }

  function pickLanguage(nextLanguage: string) {
    wantedLanguage = nextLanguage;
    moveTo({
      provider,
      language: nextLanguage
    });
  }

  function pickFoundVoice(voice: Voice) {
    const voiceLanguage = getLanguage(voice.Locale);
    if (voiceLanguage !== ANY_LANGUAGE) {
      wantedLanguage = voiceLanguage;
    }

    pickVoice(voice.ShortName);
  }
</script>

<ProviderSwitch {isLoading} onpick={switchProvider} {provider} />

{#if isGoogleSignInNeeded}
  <p class="meta note">
    <a href={GEMINI_APP_URL} rel="noreferrer" target="_blank">Sign in to Gemini</a> to get Google's voices, then open
    this again
  </p>
{/if}

<search class="fields">
  <SearchField
    find={query => searchLanguages({ languages, query })}
    getId={option => option.language}
    {isLoading}
    label="Language"
    onpick={option => pickLanguage(option.language)}
    pickedId={language}
    pickedLabel={languages.find(option => option.language === language)?.name ?? ""}
  >
    {#snippet row(option)}
      <span>{option.name}</span>
      {#if option.nativeName !== option.name}
        <bdi class="meta" lang={option.language}>{option.nativeName}</bdi>
      {/if}
      <span class="meta detail">{option.voiceCount} voices</span>
    {/snippet}
  </SearchField>
  <SearchField
    find={query => findVoices({ voices, filter, userLocales, query })}
    getId={option => option.ShortName}
    {isLoading}
    label="Voice"
    onpick={pickFoundVoice}
    pickedId={settings.voice}
    pickedLabel={pickedVoice ? `${getVoiceName(pickedVoice)} · ${getRegionName(pickedVoice)}` : settings.voice}
  >
    {#snippet row(option)}
      <span>{getVoiceName(option)}</span>
      {#if isOffered({ voice: option, filter })}
        <span class="meta detail">{getRegionName(option)} · {option.Gender}</span>
      {:else}
        <span class="badge detail">{getVoiceProvider(option.ShortName)}</span>
        <span class="meta elsewhere">{option.LocaleName} · {option.Gender}</span>
      {/if}
    {/snippet}
  </SearchField>
</search>

<label class="toggle">
  <input
    checked={settings.isMatchingLanguage}
    onchange={e => onchange({ isMatchingLanguage: e.currentTarget.checked })}
    type="checkbox"
  />
  <span>Match the text's language</span>
</label>

{#if readingVoice}
  <p class="meta note">
    Reading with <strong>{getVoiceName(readingVoice)} · {getVoiceProvider(readingVoice.ShortName)}</strong>
  </p>
{/if}

<style>
  .fields {
    display: grid;
    grid-template-columns: 2fr 3fr;
    gap: var(--s-2);
    anchor-name: --search-fields;
  }

  .meta {
    font-weight: 400;
  }

  /* The generic monospace font differs by language, and Arabic's comes out stretched */
  bdi {
    font-family: var(--font-sans);
  }

  .detail {
    margin-inline-start: auto;
  }

  .elsewhere {
    flex-basis: 100%;
  }

  .toggle {
    display: flex;
    gap: var(--s-2);
    align-items: center;
    cursor: pointer;

    input {
      display: grid;
      place-content: center;
      width: 18px;
      height: 18px;
      border-color: var(--border-strong);

      &::before {
        content: "";
        width: 8px;
        height: 8px;
        background: var(--primary);
        box-shadow: var(--cyber-glow-primary);
        transition: scale var(--dur-short) var(--ease-emph);
        scale: 0;
      }

      &:checked {
        background: var(--primary-container);

        &::before {
          scale: 1;
        }
      }
    }
  }

  .note {
    margin: 0;
    font-size: 12px;

    strong {
      color: var(--fg);
      font-weight: 400;
    }
  }
</style>

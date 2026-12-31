<script lang="ts">
  import type { Voice } from "@/lib/edge-tts/voice-list";
  import type { Settings } from "@/lib/settings";
  import type { Accounts } from "@/lib/voices/account";
  import { ANY_LANGUAGE, findVoice, findVoiceInUse, getLanguage, isFluent } from "@/lib/voices/language";
  import { getSignInSite } from "@/lib/voices/sign-in-sites";
  import {
    chooseLanguage,
    chooseVoice,
    createVoiceDescriber,
    findVoices,
    isBrowsedByLanguage,
    listLanguages,
    searchLanguages,
    type VoiceFilter
  } from "@/lib/voices/voice-browser";
  import { getVoiceName, joinDetails } from "@/lib/voices/voice-names";
  import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";
  import { type VoiceList, VoiceListStatus } from "@/lib/voices/voices";

  import AccountRow from "./AccountRow.svelte";
  import ProviderSelect from "./ProviderSelect.svelte";
  import RefetchButton from "./RefetchButton.svelte";
  import SearchField from "./SearchField.svelte";

  const userLocales = navigator.languages;

  const {
    accounts,
    voices,
    voiceLists,
    settings,
    readingVoice,
    onaccount,
    onchange,
    ondescribe,
    onprovider,
    onrefetch,
    onsignin,
    onswitchaccount
  }: {
    accounts: Accounts;
    voices: Voice[];
    voiceLists: Record<VoiceProvider, VoiceList>;
    settings: Settings;
    readingVoice: Voice | undefined;
    // Asks the company whose account it is, as the row is shown
    onaccount: (provider: VoiceProvider) => Promise<void>;
    onchange: (patch: Partial<Settings>) => void;
    // Finds words for the voices a company has none for, after they are shown
    ondescribe: (provider: VoiceProvider) => Promise<void>;
    onprovider: (provider: VoiceProvider) => Promise<void>;
    onrefetch: (provider: VoiceProvider) => Promise<void>;
    onsignin: (provider: VoiceProvider) => Promise<void>;
    onswitchaccount: (provider: VoiceProvider) => Promise<void>;
  } = $props();

  // Kept apart from the voice, because a voice for any language does not say which one it was picked for
  let wantedLanguage = $state<string | null>(null);
  let recentVoices: string[] = [];
  // A company chosen while its voices load, or while it has none to pick. The stored voice stays another's until one can be
  let askedProvider = $state<VoiceProvider | null>(null);
  let loadingProvider = $state<VoiceProvider | null>(null);

  const storedVoice = $derived(
    findVoiceInUse({
      voices,
      shortName: settings.voice,
      userLocales
    })
  );
  const provider = $derived(askedProvider ?? getVoiceProvider(settings.voice));
  const pickedVoice = $derived(askedProvider === null ? storedVoice : undefined);
  const list = $derived(voiceLists[provider]);
  const hasProviderVoices = $derived(list.voices.length > 0);
  const emptyText = $derived.by(() => {
    if (list.status === VoiceListStatus.LOADING) {
      return "Loading…";
    }

    return hasProviderVoices ? null : "No voices yet";
  });
  // These companies list their voices to a signed-in account only
  const signInSite = $derived(list.status === VoiceListStatus.SIGNED_OUT ? getSignInSite(provider) : undefined);
  // Shown while the voices still load, so nobody waits for them to see whose account it is
  const switchAccountUrl = $derived(
    list.status === VoiceListStatus.SIGNED_OUT ? undefined : getSignInSite(provider)?.switchAccountUrl
  );
  const isAccountVoiceChanged = $derived(provider === VoiceProvider.OPENAI);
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
  const isLanguageShown = $derived(isBrowsedByLanguage(provider));
  const filter = $derived<VoiceFilter>({
    provider,
    language
  });
  const describeVoice = $derived(
    createVoiceDescriber({
      voices,
      filter
    })
  );
  const pickedLabel = $derived.by(() => {
    if (pickedVoice) {
      return joinDetails([getVoiceName(pickedVoice), describeVoice(pickedVoice).details]);
    }

    return loadingProvider === provider ? "Loading…" : "Pick a voice";
  });

  function pickVoice(voice: string) {
    askedProvider = null;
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
      gender: storedVoice?.Gender
    });
    if (voice) {
      pickVoice(voice);
      return;
    }

    askedProvider = nextFilter.provider;
  }

  async function switchProvider(nextProvider: VoiceProvider) {
    if (pickedVoice && isLanguageShown) {
      wantedLanguage ??= language;
    }

    askedProvider = nextProvider;
    loadingProvider = nextProvider;
    await onprovider(nextProvider);

    if (loadingProvider === nextProvider) {
      loadingProvider = null;
    }

    const isStillAsked = askedProvider === nextProvider;
    if (!isStillAsked) {
      return;
    }

    // A voice of the company picked before, in a language nobody asked to leave
    const lastVoice = [settings.voice, ...recentVoices]
      .filter(voice => getVoiceProvider(voice) === nextProvider)
      .map(shortName =>
        findVoice({
          voices,
          shortName
        })
      )
      .find(voice => voice !== undefined);
    moveTo({
      provider: nextProvider,
      language: chooseLanguage({
        languages: listLanguages({
          voices,
          provider: nextProvider,
          userLocales
        }),
        wantedLanguages: [wantedLanguage, lastVoice ? getLanguage(lastVoice.Locale) : null],
        userLocales
      })
    });
    await ondescribe(nextProvider);
  }

  async function refetch() {
    const refetchedProvider = provider;
    await onrefetch(refetchedProvider);

    // There may be a voice to land on now
    if (askedProvider === refetchedProvider) {
      await switchProvider(refetchedProvider);
    }
  }

  function pickLanguage(nextLanguage: string) {
    wantedLanguage = nextLanguage;
    moveTo({
      provider,
      language: nextLanguage
    });
  }

  async function signIn(event: MouseEvent) {
    event.preventDefault();
    // They may have signed in elsewhere since the list was asked for
    const askedToSignIn = provider;
    await switchProvider(askedToSignIn);

    const isStillSignedOut = signInSite !== undefined && provider === askedToSignIn;
    if (isStillSignedOut) {
      await onsignin(askedToSignIn);
    }
  }

  function pickFoundVoice(voice: Voice) {
    const voiceLanguage = getLanguage(voice.Locale);
    if (voiceLanguage !== ANY_LANGUAGE) {
      wantedLanguage = voiceLanguage;
    }

    pickVoice(voice.ShortName);
  }
</script>

<div class="provider">
  <ProviderSelect onpick={switchProvider} {provider} />
  {#key provider}
    <RefetchButton onrefetch={refetch} />
  {/key}
</div>

{#if switchAccountUrl}
  {#key provider}
    <AccountRow
      account={accounts[provider]}
      onshow={() => onaccount(provider)}
      onswitch={() => onswitchaccount(provider)}
      {switchAccountUrl}
    />
  {/key}
{/if}

{#if signInSite}
  <p class="meta note">
    <a href={signInSite.url} onclick={signIn}>Sign in to {signInSite.name}</a> to get its voices, then open this again
  </p>
{:else if list.error && hasProviderVoices}
  <p class="meta note">Couldn't refetch voices, so these are the ones from before: {list.error}</p>
{:else if list.error}
  <p class="meta note">Couldn't load voices: {list.error}</p>
{:else if isAccountVoiceChanged}
  <p class="meta note">ChatGPT reads in your account's voice, so reading with one here also sets it in ChatGPT</p>
{/if}

<search class={["fields", isLanguageShown && "with-language"]}>
  {#if isLanguageShown}
    <SearchField
      {emptyText}
      find={query => searchLanguages({ languages, query })}
      getId={option => option.language}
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
  {/if}
  <SearchField
    {emptyText}
    find={query => findVoices({ voices, filter, userLocales, query })}
    getId={option => option.ShortName}
    label="Voice"
    onpick={pickFoundVoice}
    pickedId={storedVoice?.ShortName ?? settings.voice}
    {pickedLabel}
  >
    {#snippet row(option)}
      {const { otherProvider, details } = $derived(describeVoice(option))}
      <bdi>{getVoiceName(option)}</bdi>
      {#if otherProvider}
        <span class="badge detail">{otherProvider}</span>
      {/if}
      {#if details}
        <span class="meta details">{details}</span>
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
    Reading with <strong><bdi>{getVoiceName(readingVoice)}</bdi> · {getVoiceProvider(readingVoice.ShortName)}</strong>
  </p>
{/if}

<style>
  .provider {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--s-2);
    align-items: end;
  }

  .fields {
    display: grid;
    gap: var(--s-2);
    anchor-name: --search-fields;

    &.with-language {
      grid-template-columns: 2fr 3fr;
    }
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

  .details {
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

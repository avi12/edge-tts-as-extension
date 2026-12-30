<script lang="ts">
  import type { Voice } from "@/lib/edge-tts/voice-list";
  import type { SpeakingState } from "@/lib/player/player-state";
  import { PlayerStatus } from "@/lib/player/player-vocabulary";
  import { findVoice, getLanguage } from "@/lib/voices/language";
  import {
    chooseLanguage,
    createVoiceDescriber,
    findVoices,
    isBrowsedByLanguage,
    listLanguages,
    type VoiceFilter
  } from "@/lib/voices/voice-browser";
  import { getVoiceDetails, getVoiceName, joinDetails, MULTILINGUAL_MARKER } from "@/lib/voices/voice-names";
  import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";

  import Icon from "./Icon.svelte";
  import { interest } from "./interest";
  import { ElementId, IconPath, PanelAction, UiAttribute } from "./ui-vocabulary";

  const GAP_AND_WORD = /\s*\S+/g;
  // A voice id is the service's ShortName, spelled language-region-NameNeural, with Multilingual
  // before Neural on the multilingual voices
  // https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech#get-a-list-of-voices
  const AROUND_VOICE_NAME = new RegExp(`^.*-|(?:${MULTILINGUAL_MARKER})?Neural$`, "g");
  const HALVED = 2;
  const OPEN_STATE = "open";
  const userLocales = navigator.languages;

  interface PanelView {
    state: SpeakingState | null;
    card: {
      iCard: number;
      title: string;
    } | null;
    locale: string | null;
    voices: Voice[];
    voice: string;
  }

  const {
    cardCount,
    onaction,
    onvoice
  }: {
    cardCount: number;
    onaction: (action: PanelAction) => Promise<void>;
    onvoice: (voice: string) => Promise<void>;
  } = $props();

  let view = $state.raw<PanelView>({
    state: null,
    card: null,
    locale: null,
    voices: [],
    voice: ""
  });
  let voiceQuery = $state("");
  // Where the open list is looking, which moves the reading only once a voice in it is picked
  let filter = $state.raw<VoiceFilter>({
    provider: VoiceProvider.MICROSOFT,
    language: ""
  });
  // Outlives a visit to a company that lacks it
  let wantedLanguage: string | null = null;
  let elVoiceList = $state<HTMLElement>();
  let elVoiceSearch = $state<HTMLInputElement>();

  // Everything the panel shows arrives in one call, the way its imperative version worked
  export function render(next: PanelView) {
    view = next;
  }

  const { state: reading, card, locale, voices, voice } = $derived(view);
  const status = $derived(reading?.status ?? PlayerStatus.IDLE);
  const heading = $derived(card ? `${card.iCard + 1}/${cardCount} ${card.title}` : "");
  const tourLabel = $derived(`Play tour · ${cardCount} ${cardCount === 1 ? "card" : "cards"}`);
  const voiceName = $derived(reading?.voice?.replaceAll(AROUND_VOICE_NAME, "") ?? "");
  const pickedVoice = $derived(
    findVoice({
      voices,
      shortName: voice
    })
  );
  // One company only where an older extension or an app hands over the voices
  const providers = $derived(
    Object.values(VoiceProvider).filter(provider =>
      voices.some(option => getVoiceProvider(option.ShortName) === provider)
    )
  );
  const languages = $derived(
    listLanguages({
      voices,
      provider: filter.provider,
      userLocales
    })
  );
  const describeVoice = $derived(
    createVoiceDescriber({
      voices,
      filter
    })
  );
  const shownVoices = $derived(
    findVoices({
      voices,
      filter,
      userLocales,
      query: voiceQuery
    })
  );

  // An error has no words to follow, so the subtitle empties rather than freezing mid-sentence
  const subtitleText = $derived(status === PlayerStatus.ERROR ? "" : (reading?.text ?? ""));
  const spokenStart = $derived(reading?.word?.start ?? -1);
  // Every word is its own span, so a click on one can jump the narration there. The gap before it is
  // kept as it was written, so a line break in a script still reads as one
  const parts = $derived(
    Array.from(subtitleText.matchAll(GAP_AND_WORD), ({ 0: gapAndWord, index }) => {
      const word = gapAndWord.trimStart();
      const gap = gapAndWord.slice(0, -word.length);
      return {
        gap,
        word,
        start: index + gap.length
      };
    })
  );
  const trailingText = $derived(subtitleText.slice(subtitleText.trimEnd().length));

  function scrollToMiddle(elItem: HTMLElement | null | undefined) {
    const elScroller = elItem?.parentElement;
    if (elScroller) {
      elScroller.scrollTop = elItem.offsetTop - (elScroller.clientHeight - elItem.offsetHeight) / HALVED;
    }
  }

  // The spoken word stays in the middle of the pane instead of scrolling off the bottom of it.
  // The word is found in the DOM, so the position it follows has to be read here for this attachment
  // to run again on the next word
  function followSpokenWord(elSubtitle: HTMLElement) {
    const isFollowingAWord = spokenStart >= 0 && subtitleText !== "";
    if (isFollowingAWord) {
      scrollToMiddle(elSubtitle.querySelector<HTMLElement>(`[${UiAttribute.SPOKEN_WORD}]`));
    }
  }

  function pickLanguage(language: string) {
    wantedLanguage = language;
    filter = {
      ...filter,
      language
    };
  }

  function getRowDetails(option: Voice) {
    const { otherProvider, details } = describeVoice(option);
    return joinDetails([otherProvider, details]);
  }

  function pickProvider(name: string) {
    const provider = providers.find(option => option === name);
    if (provider) {
      browse({
        provider,
        wantedLanguages: [wantedLanguage]
      });
    }
  }

  async function pickVoice(shortName: string) {
    elVoiceList?.hidePopover();
    await onvoice(shortName);
  }

  function browse({ provider, wantedLanguages }: { provider: VoiceProvider; wantedLanguages: (string | null)[] }) {
    filter = {
      provider,
      language: chooseLanguage({
        languages: listLanguages({
          voices,
          provider,
          userLocales
        }),
        wantedLanguages,
        userLocales
      })
    };
  }

  // Before it shows, so the list is already the right one when it is scrolled to the picked voice
  function onVoiceListOpening(event: ToggleEvent) {
    const isOpening = event.newState === OPEN_STATE;
    if (!isOpening) {
      return;
    }

    wantedLanguage = pickedVoice ? getLanguage(pickedVoice.Locale) : null;
    browse({
      provider: getVoiceProvider(voice),
      wantedLanguages: [wantedLanguage]
    });
  }

  function onVoiceListToggle(event: ToggleEvent) {
    voiceQuery = "";
    const isOpened = event.newState === OPEN_STATE;
    if (isOpened) {
      elVoiceSearch?.focus({ preventScroll: true });
      scrollToMiddle(elVoiceList?.querySelector<HTMLElement>(".option:has([aria-current])"));
    }
  }
</script>

<!-- A name can be in any script, and must not reorder the words after it -->
{#snippet voiceLabel({ name, details }: { name: string; details: string })}
  <bdi>{name}</bdi>{details && ` · ${details}`}
{/snippet}

{#snippet labelWithTip({ tipId, name, details }: { tipId: string; name: string; details: string })}
  {@render voiceLabel({ name, details })}<span id={tipId} class="tip" aria-hidden="true" popover="hint">
    {@render voiceLabel({ name, details })}
  </span>
{/snippet}

<!-- A button that shows an icon instead of a label is named by its hint -->
{#snippet control({
  action,
  hint,
  label,
  icon
}: {
  action: PanelAction;
  hint: string;
  label?: string;
  icon?: IconPath;
})}
  {const hintId = $derived(`hint-${action}`)}
  <li data-action={action}>
    <button
      {@attach interest(hintId)}
      aria-labelledby={icon ? hintId : undefined}
      onclick={() => onaction(action)}
      type="button"
    >
      {#if icon}
        <Icon path={icon} />
      {:else}
        {label}
      {/if}
    </button>
    <span id={hintId} class="hint" popover="hint">{hint}</span>
  </li>
{/snippet}

<section class="panel" data-status={status}>
  <header>
    <span class="label">Narration</span>
    <output class="title" dir="auto">{heading}</output>
    {#if voices.length > 0}
      <button
        class="voice voice-picker"
        {@attach interest(ElementId.VOICE_TIP)}
        aria-label="Voice"
        popovertarget={ElementId.VOICE_LIST}
        type="button"
      >
        {@render labelWithTip({
          tipId: ElementId.VOICE_TIP,
          name: pickedVoice ? getVoiceName(pickedVoice) : voice,
          details: pickedVoice ? getVoiceDetails(pickedVoice) : ""
        })}
      </button>
      <div
        bind:this={elVoiceList}
        id={ElementId.VOICE_LIST}
        class="voice-list"
        onbeforetoggle={onVoiceListOpening}
        ontoggle={onVoiceListToggle}
        popover="auto"
      >
        <search class="voice-filter">
          {#if providers.length > 1}
            <select aria-label="Voices by" onchange={e => pickProvider(e.currentTarget.value)} value={filter.provider}>
              {#each providers as provider (provider)}
                <option value={provider}>{provider}</option>
              {/each}
            </select>
          {/if}
          {#if isBrowsedByLanguage(filter.provider)}
            <select aria-label="Language" onchange={e => pickLanguage(e.currentTarget.value)} value={filter.language}>
              {#each languages as option (option.language)}
                <option value={option.language}>{option.name}</option>
              {/each}
            </select>
          {/if}
          <input
            bind:this={elVoiceSearch}
            aria-label="Search voices"
            autocomplete="off"
            placeholder="Search voices"
            type="search"
            bind:value={voiceQuery}
          />
        </search>
        <ul aria-label="Voices">
          {#each shownVoices as option (option.ShortName)}
            {const tipId = $derived(`${ElementId.VOICE_TIP}-${option.ShortName}`)}
            <li class="option">
              <button
                {@attach interest(tipId)}
                aria-current={option.ShortName === voice || undefined}
                onclick={() => pickVoice(option.ShortName)}
                type="button"
              >
                {@render labelWithTip({ tipId, name: getVoiceName(option), details: getRowDetails(option) })}
              </button>
            </li>
          {/each}
        </ul>
      </div>
    {:else}
      <output class="voice" aria-label="Voice">{voiceName}</output>
    {/if}
  </header>
  <!-- A click on a word seeks, and the runtime that mounts this panel listens for it on the shadow root -->
  <p class="subtitle" {@attach followSpokenWord} dir="auto" lang={locale ?? ""}>
    {#each parts as { gap, word, start } (start)}
      {const isSpoken = $derived(start <= spokenStart && spokenStart < start + word.length)}
      {gap}<span data-spoken={isSpoken ? "" : undefined} data-start={start}>{word}</span>
    {/each}{trailingText}
  </p>
  <p class="error">{reading?.error ?? ""}</p>
  <menu class="controls">
    <li data-action={PanelAction.TOUR}>
      <button onclick={() => onaction(PanelAction.TOUR)} type="button">
        <Icon path={IconPath.PLAY} />
        {tourLabel}
      </button>
    </li>
    {@render control({ action: PanelAction.PREVIOUS, hint: "Previous card", label: "Prev" })}
    {@render control({ action: PanelAction.BACK, hint: "Back to the start of the sentence", label: "Back" })}
    {@render control({ action: PanelAction.PAUSE, hint: "Pause", icon: IconPath.PAUSE })}
    {@render control({ action: PanelAction.RESUME, hint: "Resume", icon: IconPath.PLAY })}
    {@render control({ action: PanelAction.NEXT, hint: "Next card", label: "Next" })}
    {@render control({ action: PanelAction.STOP, hint: "Stop", label: "Stop" })}
  </menu>
</section>

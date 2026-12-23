<script lang="ts">
  import type { Voice } from "@/lib/edge-tts/voice-list";
  import { findVoice } from "@/lib/voices/language";
  import { getVoiceLabel, getVoiceName, searchVoices } from "@/lib/voices/voice-names";
  import { getVoiceProvider } from "@/lib/voices/voice-provider";

  import { KeyboardKey } from "./keyboard-key";

  const {
    voices,
    voice,
    onpick
  }: {
    voices: Voice[];
    voice: string;
    onpick: (voice: string) => void;
  } = $props();
  const listId = $props.id();

  // What was typed so far, or null while the list is closed and the field shows the picked voice
  let query = $state<string | null>(null);
  let iActive = $state(0);

  const isOpen = $derived(query !== null);
  const matches = $derived(
    searchVoices({
      voices,
      query: query ?? ""
    })
  );
  const activeVoice = $derived(matches[iActive]);
  const pickedVoice = $derived(
    findVoice({
      voices,
      shortName: voice
    })
  );
  const pickedLabel = $derived(pickedVoice ? getVoiceLabel(pickedVoice) : voice);

  function getOptionId(option: Voice) {
    return `${listId}-${option.ShortName}`;
  }

  function open() {
    if (isOpen) {
      return;
    }

    query = "";
    iActive = Math.max(
      voices.findIndex(option => option.ShortName === voice),
      0
    );
  }

  function close() {
    query = null;
  }

  function search(text: string) {
    query = text;
    iActive = 0;
  }

  function pick(option: Voice) {
    close();
    onpick(option.ShortName);
  }

  function onkeydown(event: KeyboardEvent) {
    const isArrow = event.key === KeyboardKey.ARROW_DOWN || event.key === KeyboardKey.ARROW_UP;
    if (isArrow) {
      event.preventDefault();

      if (!isOpen) {
        open();
        return;
      }

      const step = event.key === KeyboardKey.ARROW_DOWN ? 1 : -1;
      iActive = Math.max(0, Math.min(iActive + step, matches.length - 1));
      return;
    }

    if (!isOpen) {
      return;
    }

    if (event.key === KeyboardKey.ESCAPE) {
      // Or Chrome closes the whole popup
      event.preventDefault();
      close();
      return;
    }

    const isPicking = event.key === KeyboardKey.ENTER && activeVoice !== undefined;
    if (isPicking) {
      event.preventDefault();
      pick(activeVoice);
    }
  }

  // Selected whole, the picked voice gives way to the first letter typed
  function selectPickedVoice(elField: HTMLInputElement) {
    if (!isOpen) {
      elField.select();
    }
  }

  function showList(elList: HTMLElement) {
    elList.showPopover();
    $effect(() => {
      if (activeVoice) {
        document.getElementById(getOptionId(activeVoice))?.scrollIntoView({ block: "nearest" });
      }
    });
  }
</script>

<label class="field">
  <span class="label">Voice</span>
  <input
    class="control chamfer-s"
    {@attach selectPickedVoice}
    aria-activedescendant={isOpen && activeVoice ? getOptionId(activeVoice) : undefined}
    aria-autocomplete="list"
    aria-controls={listId}
    aria-expanded={isOpen}
    autocomplete="off"
    disabled={voices.length === 0}
    onblur={close}
    onclick={open}
    oninput={e => search(e.currentTarget.value)}
    {onkeydown}
    placeholder={voices.length === 0 ? "Loading voices…" : pickedLabel}
    role="combobox"
    spellcheck="false"
    type="text"
    value={query ?? (voices.length === 0 ? "" : pickedLabel)}
  />
</label>

{#if isOpen}
  <!-- Pressing the list, its scrollbar included, leaves the focus in the field, or the field would close it -->
  <div
    id={listId}
    class="voice-list"
    {@attach showList}
    aria-label="Voices"
    onmousedown={e => e.preventDefault()}
    popover="manual"
    role="listbox"
    tabindex="-1"
  >
    {#each matches as option (option.ShortName)}
      <button
        id={getOptionId(option)}
        class="option"
        aria-selected={option.ShortName === voice}
        data-active={option === activeVoice}
        onclick={() => pick(option)}
        role="option"
        tabindex="-1"
        type="button"
      >
        <span class="name">{getVoiceName(option)}</span>
        <span class="badge" data-provider={getVoiceProvider(option.ShortName)}>
          {getVoiceProvider(option.ShortName)}
        </span>
        <span class="meta">{option.LocaleName} · {option.Gender}</span>
      </button>
    {:else}
      <p class="meta">No voice matches "{query}"</p>
    {/each}
  </div>
{/if}

<style>
  input {
    min-height: 36px;
    padding: 0 var(--s-3);
    text-overflow: ellipsis;
    cursor: text;
    anchor-name: --voice-search;

    &::placeholder {
      color: var(--fg-subtle);
    }
  }

  .voice-list {
    overflow-y: auto;
    max-height: 260px;
    padding: 0;
    border: 2px solid var(--border-strong);
    background: var(--surface);
    color: var(--fg);
    box-shadow: var(--shadow-lg);

    /* Chrome before 125 centers it in the popup instead */
    @supports (position-area: block-end) {
      inset: auto;
      justify-self: stretch;
      width: auto;
      max-height: min(260px, 100%);
      margin: 2px 0;
      position-anchor: --voice-search;
      position-area: block-end center;
      position-try-fallbacks: flip-block;
      position-try-order: most-block-size;
    }

    p {
      margin: 0;
      padding: var(--s-3);
    }
  }

  .option {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0 var(--s-2);
    align-items: center;
    width: 100%;
    padding: var(--s-2) var(--s-3);
    border: none;
    background: none;
    color: inherit;
    font: var(--t-body-m);
    text-align: start;
    cursor: pointer;

    &:hover {
      background: var(--surface-2);
    }

    &[data-active="true"] {
      background: var(--primary-container);
    }

    &[aria-selected="true"] .name {
      font-weight: 700;
    }

    .badge[data-provider="Google"] {
      border-color: var(--primary);
      background: var(--primary);
      color: var(--on-primary);
    }

    .meta {
      grid-column: 1 / -1;
    }
  }
</style>

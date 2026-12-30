<script generics="Option" lang="ts">
  import type { Snippet } from "svelte";

  import { KeyboardKey } from "@/entrypoints/popup/components/keyboard-key";

  const {
    label,
    pickedId,
    pickedLabel,
    emptyText,
    find,
    getId,
    onpick,
    row
  }: {
    label: string;
    pickedId: string;
    pickedLabel: string;
    // Said in place of what is picked while there is nothing to pick from
    emptyText: string | null;
    // What to offer for what was typed, which is nothing at first
    find: (query: string) => Option[];
    getId: (option: Option) => string;
    onpick: (option: Option) => void;
    row: Snippet<[Option]>;
  } = $props();
  const listId = $props.id();

  let isOpen = $state(false);
  // Null until something is typed, while the field still shows what is picked
  let typedText = $state<string | null>(null);
  let iActive = $state(0);

  const matches = $derived(isOpen ? find(typedText ?? "") : []);
  const activeOption = $derived(matches[iActive]);
  const shownLabel = $derived(emptyText === null ? pickedLabel : "");

  function getOptionId(option: Option) {
    return `${listId}-${getId(option)}`;
  }

  function open() {
    if (isOpen) {
      return;
    }

    isOpen = true;
    iActive = Math.max(
      matches.findIndex(option => getId(option) === pickedId),
      0
    );
  }

  function close() {
    isOpen = false;
    typedText = null;
  }

  function search(text: string) {
    isOpen = true;
    typedText = text;
    iActive = 0;
  }

  function pick(option: Option) {
    close();
    onpick(option);
  }

  function onkeydown(event: KeyboardEvent) {
    // While an input method composes a word, its keys belong to it
    if (event.isComposing) {
      return;
    }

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

    const isPicking = event.key === KeyboardKey.ENTER && activeOption !== undefined;
    if (isPicking) {
      event.preventDefault();
      pick(activeOption);
    }
  }

  // Selected whole, what is picked gives way to the first letter typed
  function selectPicked(elField: HTMLInputElement) {
    // Selecting takes the focus along, which is only for the field that has it
    const isFocused = document.activeElement === elField;
    const isShowingPicked = typedText === null && shownLabel !== "";
    if (isFocused && isShowingPicked) {
      elField.select();
    }
  }

  // A press on selected text would leave a caret in it, and what is typed next would land inside the picked name
  function onmousedown(event: MouseEvent & { currentTarget: HTMLInputElement }) {
    if (typedText !== null) {
      return;
    }

    event.preventDefault();
    event.currentTarget.focus();
    selectPicked(event.currentTarget);
  }

  function showList(elList: HTMLElement) {
    elList.showPopover();
    $effect(() => {
      if (activeOption) {
        document.getElementById(getOptionId(activeOption))?.scrollIntoView({ block: "nearest" });
      }
    });
  }
</script>

<label class="field">
  <span class="label">{label}</span>
  <span class="dropdown">
    <input
      class="control chamfer-s"
      {@attach selectPicked}
      aria-activedescendant={isOpen && activeOption ? getOptionId(activeOption) : undefined}
      aria-autocomplete="list"
      aria-controls={listId}
      aria-expanded={isOpen}
      autocomplete="off"
      disabled={emptyText !== null}
      onblur={close}
      onclick={open}
      oninput={e => search(e.currentTarget.value)}
      {onkeydown}
      {onmousedown}
      placeholder={emptyText ?? "Type to search"}
      role="combobox"
      spellcheck="false"
      type="text"
      value={typedText ?? shownLabel}
    />
  </span>
</label>

{#if isOpen}
  <div class="list" {@attach showList} popover="manual">
    <!-- Pressing the options, their scrollbar included, leaves the focus in the field, or the field would close them -->
    <div
      id={listId}
      class="options"
      aria-label={label}
      onmousedown={e => e.preventDefault()}
      role="listbox"
      tabindex="-1"
    >
      {#each matches as option (getId(option))}
        <button
          id={getOptionId(option)}
          class="option"
          aria-selected={getId(option) === pickedId}
          data-active={option === activeOption}
          onclick={() => pick(option)}
          role="option"
          tabindex="-1"
          type="button"
        >
          {@render row(option)}
        </button>
      {/each}
    </div>
    <!-- Always there while the list is open, because only a change inside it is announced -->
    <output class="meta">
      {#if matches.length === 0}
        Nothing matches "{typedText}"
      {/if}
    </output>
  </div>
{/if}

<style>
  .dropdown {
    display: grid;
    align-items: center;

    > * {
      grid-area: 1 / 1;
    }

    &::after {
      content: "";
      grid-area: 1 / 1;
      justify-self: end;
      width: 10px;
      height: 6px;
      margin-inline-end: var(--s-3);
      background: var(--fg-muted);
      clip-path: polygon(0 0, 100% 0, 50% 100%);
      pointer-events: none;
    }
  }

  input {
    min-height: 36px;
    padding-block: 0;
    padding-inline: var(--s-3) 28px;
    text-overflow: ellipsis;
    cursor: text;

    &::placeholder {
      color: var(--fg-subtle);
    }
  }

  .list {
    flex-direction: column;
    overflow: hidden;
    max-height: 260px;
    padding: 0;
    border: 2px solid var(--border-strong);
    background: var(--surface);
    color: var(--fg);
    box-shadow: var(--shadow-lg);

    /* As wide as the element around the fields, which names itself --search-fields.
       Chrome before 125 centers the list in the popup instead */
    @supports (position-area: block-end) {
      inset: auto;
      justify-self: stretch;
      width: auto;
      max-height: min(260px, 100%);
      margin: 2px 0;
      position-anchor: --search-fields;
      position-area: block-end center;
      position-try-fallbacks: flip-block;
      position-try-order: most-block-size;
    }

    &:popover-open {
      display: flex;
    }

    output:not(:empty) {
      padding: var(--s-3);
    }
  }

  .options {
    overflow-y: auto;
    min-height: 0;

    /* Its own, though the list has it too: Chrome smooths text less sharply in a scroller without one */
    background: var(--surface);
    scrollbar-color: var(--fg-muted) var(--surface-2);
    scrollbar-width: thin;
  }

  .option {
    display: flex;
    flex-wrap: wrap;
    gap: 0 var(--s-2);
    align-items: center;
    width: 100%;
    min-height: 32px;
    padding: var(--s-1) var(--s-3);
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

    &[aria-selected="true"] {
      font-weight: 700;
      box-shadow: inset 4px 0 0 var(--primary);
    }
  }
</style>

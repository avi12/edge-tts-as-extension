<script lang="ts">
  import type { SpeakingState } from "@/lib/player/player-state";

  const { text, word }: Pick<SpeakingState, "text" | "word"> = $props();

  const iWordStart = $derived(word?.start ?? text.length);
  const iWordEnd = $derived(iWordStart + (word?.length ?? 0));

  // "nearest" scrolls as little as it takes, so a word already in the pane never moves it
  // https://developer.mozilla.org/docs/Web/API/Element/scrollIntoView
  function followWord(elMark: HTMLElement) {
    elMark.scrollIntoView({ block: "nearest" });
  }
</script>

<div class="control chamfer-s text-pane" aria-live="off" dir="auto">
  {text.slice(0, iWordStart)}{#if word}
    {#key iWordStart}<mark {@attach followWord}>{text.slice(iWordStart, iWordEnd)}</mark>{/key}
  {/if}{text.slice(iWordEnd)}
</div>

<style>
  mark {
    padding: 0 2px;
    background: var(--primary-container);
    color: var(--on-primary-container);
    box-shadow: var(--cyber-glow-mark);

    @media (prefers-reduced-motion: no-preference) {
      animation: mark-in var(--dur-medium) var(--ease-emph);
    }
  }

  @keyframes mark-in {
    from {
      background: transparent;
      box-shadow: none;
    }
  }
</style>

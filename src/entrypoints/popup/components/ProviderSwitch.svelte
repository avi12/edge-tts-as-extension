<script lang="ts">
  import { VoiceProvider } from "@/lib/voices/voice-provider";

  const {
    provider,
    isLoading,
    onpick
  }: {
    provider: VoiceProvider;
    isLoading: boolean;
    onpick: (provider: VoiceProvider) => void;
  } = $props();
</script>

<fieldset class="chamfer-s" disabled={isLoading}>
  <legend class="visually-hidden">Voices by</legend>
  {#each Object.values(VoiceProvider) as option (option)}
    <label class="label">
      <input
        name="provider"
        class="visually-hidden"
        checked={option === provider}
        onchange={() => onpick(option)}
        type="radio"
        value={option}
      />
      {option}
    </label>
  {/each}
</fieldset>

<style>
  fieldset {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    margin: 0;
    padding: 0;
    border: 2px solid var(--border);
    background: var(--surface-2);
  }

  .label {
    display: grid;
    place-content: center;
    min-height: 32px;
    cursor: pointer;

    &:hover {
      background: var(--hover);
    }

    &:has(:checked) {
      background: var(--primary);
      color: var(--on-primary);
    }

    &:has(:focus-visible) {
      outline: 2px solid var(--fg);
      outline-offset: -5px;
    }

    &:has(:checked:focus-visible) {
      outline-color: var(--on-primary);
    }
  }
</style>

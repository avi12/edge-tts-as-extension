<script lang="ts">
  import type { Voice } from "@/lib/edge-tts/voice-list";
  import type { Settings } from "@/lib/settings";
  import { getVoiceName, groupVoicesByLocale } from "@/lib/voices/voice-names";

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
</script>

<label class="field">
  <span class="label">Voice</span>
  <select class="control chamfer-s" onchange={e => onchange({ voice: e.currentTarget.value })} value={settings.voice}>
    {#each groupVoicesByLocale(voices) as group (group.locale)}
      <optgroup label={group.label}>
        {#each group.voices as option (option.ShortName)}
          <option value={option.ShortName}>{getVoiceName(option)} · {option.Gender}</option>
        {/each}
      </optgroup>
    {:else}
      <option value={settings.voice}>Loading voices…</option>
    {/each}
  </select>
</label>

<label class="toggle">
  <input
    checked={settings.isMatchingLanguage}
    onchange={e => onchange({ isMatchingLanguage: e.currentTarget.checked })}
    type="checkbox"
  />
  <span>Match the text's language</span>
</label>

{#if readingVoice}
  <p class="meta reading-voice">
    Reading with <strong>{getVoiceName(readingVoice)} · {readingVoice.LocaleName}</strong>
  </p>
{/if}

<style>
  select {
    min-height: 36px;
    padding: 0 var(--s-3);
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

  .reading-voice {
    margin: 0;
    font-size: 12px;

    strong {
      color: var(--fg);
      font-weight: 400;
    }
  }
</style>

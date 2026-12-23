<script lang="ts">
  import type { Voice } from "@/lib/edge-tts/voice-list";
  import type { Settings } from "@/lib/settings";
  import { getVoiceName } from "@/lib/voices/voice-names";
  import { getVoiceProvider } from "@/lib/voices/voice-provider";

  import VoiceSearch from "./VoiceSearch.svelte";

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

<VoiceSearch onpick={voice => onchange({ voice })} voice={settings.voice} {voices} />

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
    Reading with <strong>{getVoiceName(readingVoice)} · {getVoiceProvider(readingVoice.ShortName)}</strong>
  </p>
{/if}

<style>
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

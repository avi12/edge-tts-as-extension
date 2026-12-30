<script lang="ts">
  import { VoiceProvider } from "@/lib/voices/voice-provider";

  import { PROVIDER_LOGOS } from "./provider-logos";

  const PROVIDERS = Object.values(VoiceProvider);
  const OPTIONS = PROVIDERS.map(name => ({
    name,
    logo: PROVIDER_LOGOS[name]
  }));

  const {
    provider,
    onpick
  }: {
    provider: VoiceProvider;
    onpick: (provider: VoiceProvider) => Promise<void>;
  } = $props();

  async function pick(name: string) {
    const picked = PROVIDERS.find(option => option === name);
    if (picked) {
      await onpick(picked);
    }
  }
</script>

<label class="field">
  <span class="label">Voices by</span>
  <select name="provider" class="control chamfer-s" onchange={e => pick(e.currentTarget.value)} value={provider}>
    <button type="button">
      <selectedcontent></selectedcontent>
    </button>
    {#each OPTIONS as { name, logo } (name)}
      <option value={name}>
        <svg aria-hidden="true" viewBox={logo.viewBox}>
          {#each logo.shapes as { fill, path } (path)}
            <path d={path} {fill} />
          {/each}
        </svg>
        <span>{name}</span>
      </option>
    {/each}
  </select>
</label>

<style>
  select {
    min-height: 36px;
    padding-block: 0;
    padding-inline: var(--s-3);
    cursor: pointer;
  }

  /* Chrome before 135 shows its own list, with the names alone */
  @supports (appearance: base-select) {
    select,
    select::picker(select) {
      appearance: base-select;
    }

    select {
      display: flex;
      align-items: center;

      &::picker-icon {
        content: "";
        width: 10px;
        height: 6px;
        margin-inline-start: auto;
        background: var(--fg-muted);
        clip-path: polygon(0 0, 100% 0, 50% 100%);
      }

      &::picker(select) {
        width: anchor-size(width);
        margin-block: 2px;
        padding: 0;
        border: 2px solid var(--border-strong);
        background: var(--surface);
        color: var(--fg);
        box-shadow: var(--shadow-lg);
      }
    }

    selectedcontent,
    option {
      display: flex;
      gap: var(--s-2);
      align-items: center;
    }

    option {
      min-height: 32px;
      padding: var(--s-1) var(--s-3);
      cursor: pointer;

      &::checkmark {
        display: none;
      }

      &:hover {
        background: var(--surface-2);
      }

      &:focus-visible {
        background: var(--primary-container);
        outline: none;
      }

      &:checked {
        font-weight: 700;
        box-shadow: inset 4px 0 0 var(--primary);
      }
    }

    svg {
      flex: none;
      width: 16px;
      height: 16px;
    }
  }
</style>

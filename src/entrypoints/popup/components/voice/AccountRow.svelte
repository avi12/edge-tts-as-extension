<script lang="ts">
  import { onMount } from "svelte";

  import { type Accounts, getInitials } from "@/lib/voices/account";
  import type { VoiceProvider } from "@/lib/voices/voice-provider";

  const {
    account,
    switchAccountUrl,
    onshow,
    onswitch
  }: {
    account: Accounts[VoiceProvider];
    switchAccountUrl: string;
    onshow: () => Promise<void>;
    onswitch: () => Promise<void>;
  } = $props();

  let failedPicture = $state<string | null>(null);

  onMount(async () => {
    await onshow();
  });
</script>

{#if account}
  {const { name, picture } = $derived(account)}
  <div class="account">
    <span class="avatar" aria-hidden="true">
      {#if picture && picture !== failedPicture}
        <img
          alt=""
          decoding="sync"
          onerror={() => (failedPicture = picture)}
          referrerpolicy="no-referrer"
          src={picture}
        />
      {:else}
        {getInitials(name)}
      {/if}
    </span>
    <div class="who with-tooltip">
      <p>Signed in as <bdi>{name}</bdi></p>
      <bdi class="tooltip" aria-hidden="true">{name}</bdi>
    </div>
    <a class="btn" href={switchAccountUrl} onclick={onswitch} rel="noreferrer" target="_blank">Switch account</a>
  </div>
{/if}

<style>
  .account {
    display: flex;
    gap: var(--s-2);
    align-items: center;
    min-width: 0;
    font-size: 12px;
  }

  .avatar {
    display: grid;
    flex: none;
    place-items: center;
    overflow: hidden;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: var(--primary-container);
    color: var(--on-primary-container);
  }

  img {
    object-fit: cover;
    width: 100%;
    height: 100%;
  }

  .who {
    flex: 1;
    min-width: 0;

    .tooltip {
      inset-inline: 0 auto;
    }
  }

  p {
    overflow: hidden;
    margin: 0;
    color: var(--fg-muted);
    white-space: nowrap;
  }

  p bdi {
    display: block;
    overflow: hidden;
    color: var(--fg);
    text-overflow: ellipsis;
  }

  .btn {
    flex: none;
    min-height: 28px;
    padding: 0 var(--s-3);
    font-size: 11px;
    letter-spacing: 0.04em;
    text-decoration: none;
  }
</style>

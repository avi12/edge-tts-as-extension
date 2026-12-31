<script lang="ts">
  const { onrefetch }: { onrefetch: () => Promise<void> } = $props();

  let isRefetching = $state(false);

  async function refetch() {
    isRefetching = true;
    await onrefetch();
    isRefetching = false;
  }
</script>

<div class="with-tooltip">
  <button
    class="btn"
    aria-busy={isRefetching}
    aria-label="Refetch voices"
    disabled={isRefetching}
    onclick={refetch}
    type="button"
  >
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5" />
    </svg>
  </button>
  <span class="tooltip" aria-hidden="true">Refetch voices</span>
</div>

<style>
  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
  }

  .btn {
    justify-content: center;
    width: 36px;
    padding: 0;

    &:disabled {
      cursor: default;
    }

    &:focus-visible {
      border-color: var(--primary);
      outline: none;
      box-shadow: var(--cyber-active-ring);
    }

    &[aria-busy="true"] svg {
      @media (prefers-reduced-motion: no-preference) {
        animation: turn 900ms linear infinite;
      }
    }
  }

  @keyframes turn {
    to {
      rotate: 360deg;
    }
  }
</style>

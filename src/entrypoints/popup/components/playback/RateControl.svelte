<script lang="ts">
  import { RateRange } from "@/lib/edge-tts/ssml";

  // Ours: one decimal reads the slider back at exactly the precision the step moves it in
  const RATE_FRACTION_DIGITS = 1;
  // How finely the slider cuts the range the service honors - the service has no say in it
  const RATE_STEP = 0.1;

  const {
    rate,
    onchange
  }: {
    rate: number;
    onchange: (rate: number) => void;
  } = $props();

  let liveRate = $derived(rate);
</script>

<label class="field">
  <span class="label speed">Speed <output class="num">{liveRate.toFixed(RATE_FRACTION_DIGITS)}×</output></span>
  <input
    max={RateRange.MAX}
    min={RateRange.MIN}
    onchange={() => onchange(liveRate)}
    step={RATE_STEP}
    type="range"
    bind:value={liveRate}
  />
</label>

<style>
  .speed {
    display: flex;
    justify-content: space-between;

    output {
      color: var(--fg);
      font-size: 13px;
    }
  }

  input {
    width: 100%;
    height: 12px;
    outline-offset: 3px;

    /* Chrome has no standard pseudo-element for a range thumb */
    &::-webkit-slider-thumb {
      appearance: none;
      width: 14px;
      height: 22px;
      border: 2px solid var(--border-strong);
      background: var(--primary-container);
      box-shadow: var(--cyber-glow-primary);
    }
  }
</style>

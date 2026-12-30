// How loud each of eight bands of a sound is, a hundred times a second. Ported from avi/edge-plus
// (split-core/src/speech/spectrum.rs), by way of avi/ide-code-walkthrough

// The one rate the bands are laid out for, and the one Google speaks in
export const SAMPLE_RATE = 24_000;
// From one frame to the next
const HOP_SAMPLES = 240;
const WINDOW_SAMPLES = 512;
// The first window starts this long before the sound, so that it lies around its frame
const LEAD_SAMPLES = (WINDOW_SAMPLES - HOP_SAMPLES) / 2;
// Where the bands end, in Hz. Below the first is the hum that some voices have in their pauses
const BAND_EDGES = [150, 400, 700, 1100, 1600, 2300, 3300, 4800, 7500];
const BAND_COUNT = BAND_EDGES.length - 1;
// Added to every band: silence is as loud as this, not infinitely quiet
const QUIETEST = 1e-3;

// One frequency of the transform: what to weigh a window's samples with to find how much of it there is
function createFrequency(iFrequency: number) {
  const hertz = (iFrequency * SAMPLE_RATE) / WINDOW_SAMPLES;
  const turn = (2 * Math.PI) / WINDOW_SAMPLES;

  function getHann(iSample: number) {
    return (1 - Math.cos((2 * Math.PI * iSample) / (WINDOW_SAMPLES - 1))) / 2;
  }

  return {
    iBand: BAND_EDGES.findLastIndex(edge => edge <= hertz),
    cosines: Float32Array.from({ length: WINDOW_SAMPLES }, (_, i) => getHann(i) * Math.cos(turn * iFrequency * i)),
    sines: Float32Array.from({ length: WINDOW_SAMPLES }, (_, i) => getHann(i) * Math.sin(turn * iFrequency * i))
  };
}

// The energy in each band, for every 10 ms of a mono sound at SAMPLE_RATE
export function measureFrames(sound: Float32Array) {
  const samples = new Float32Array(LEAD_SAMPLES + sound.length + WINDOW_SAMPLES);
  samples.set(sound, LEAD_SAMPLES);
  const frequencies = Array.from({ length: WINDOW_SAMPLES / 2 }, (_, i) => createFrequency(i)).filter(
    ({ iBand }) => iBand >= 0 && iBand < BAND_COUNT
  );
  return Array.from({ length: Math.floor(sound.length / HOP_SAMPLES) }, (_, iFrame) => {
    const start = iFrame * HOP_SAMPLES;
    const energies = Array.from({ length: BAND_COUNT }, () => QUIETEST);
    for (const { iBand, cosines, sines } of frequencies) {
      let real = 0;
      let imaginary = 0;
      for (let i = 0; i < WINDOW_SAMPLES; i += 1) {
        const sample = samples[start + i] ?? 0;
        real += sample * (cosines[i] ?? 0);
        imaginary += sample * (sines[i] ?? 0);
      }
      energies[iBand] = (energies[iBand] ?? 0) + real * real + imaginary * imaginary;
    }
    return energies;
  });
}

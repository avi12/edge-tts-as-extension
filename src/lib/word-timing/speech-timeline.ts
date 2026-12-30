const FRAME_SECONDS = 0.01;
// A frame this much quieter than the loud ones is silence. A breath stays under it, a soft consonant mostly doesn't
const SILENCE_RATIO = 0.04;
// One frame in ten is louder than what counts as loud
const LOUD_ONE_IN = 10;
// The sound stops for up to a tenth of a second inside a word too, before a P or a T
const MIN_PAUSE_FRAMES = 12;

interface Pause {
  // How much was spoken before it, itself and the pauses before it left out
  spokenBefore: number;
  duration: number;
}

export type SpeechTimeline = ReturnType<typeof createSpeechTimeline>;

function measureLoudness({ sound, sampleRate }: { sound: Float32Array; sampleRate: number }) {
  const frameLength = Math.round(sampleRate * FRAME_SECONDS);
  return Array.from({ length: Math.floor(sound.length / frameLength) }, (_, iFrame) => {
    let energy = 0;
    for (let i = iFrame * frameLength; i < (iFrame + 1) * frameLength; i += 1) {
      energy += (sound[i] ?? 0) ** 2;
    }
    return Math.sqrt(energy / frameLength);
  });
}

// Where speech stops and goes on again
export function createSpeechTimeline(audio: { sound: Float32Array; sampleRate: number }) {
  const loudness = measureLoudness(audio);
  const loud = loudness.toSorted((first, second) => second - first)[Math.floor(loudness.length / LOUD_ONE_IN)] ?? 0;
  const isHeard = loudness.map(level => level > loud * SILENCE_RATIO);
  const iFirst = Math.max(isHeard.indexOf(true), 0);
  const iLast = isHeard.lastIndexOf(true);

  const pauses: Pause[] = [];
  let spokenFrames = 0;
  let silentFrames = 0;
  for (let i = iFirst; i <= iLast; i += 1) {
    if (!isHeard[i]) {
      silentFrames += 1;
      continue;
    }

    if (silentFrames >= MIN_PAUSE_FRAMES) {
      pauses.push({
        spokenBefore: spokenFrames * FRAME_SECONDS,
        duration: silentFrames * FRAME_SECONDS
      });
    } else {
      spokenFrames += silentFrames;
    }

    silentFrames = 0;
    spokenFrames += 1;
  }

  return {
    // From the first sound to the last, without the pauses
    spokenSeconds: spokenFrames * FRAME_SECONDS,
    pauses,
    // When, in the audio, that much has been spoken. Where a pause lies, that is after it
    getTime(spokenSeconds: number) {
      let time = iFirst * FRAME_SECONDS + spokenSeconds;
      for (const { spokenBefore, duration } of pauses) {
        if (spokenBefore > spokenSeconds) {
          break;
        }

        time += duration;
      }
      return time;
    }
  };
}

import type { Voice } from "@/lib/edge-tts/voice-list";
import { NarrationMessage, narrationMessenger } from "@/lib/narration/narration-bridge";
import type { CueTiming, NarrationClip } from "@/lib/narration/narration-clip";
import { findNarrationHost, type HostRecording } from "@/lib/narration/narration-host";
import { findWordTime } from "@/lib/narration/words";
import { findVoice, isFluent } from "@/lib/voices/language";
import { MULTILINGUAL_MARKER } from "@/lib/voices/voice-names";

// The voice list and the picked voice, kept by the extension. Before the extension says it is there, and on
// a page without it, nothing answers these
const extensionVoices = {
  listVoices: () => narrationMessenger.sendMessage(NarrationMessage.LIST_VOICES),
  getVoice: () => narrationMessenger.sendMessage(NarrationMessage.GET_VOICE),
  setVoice: (voice: string) => narrationMessenger.sendMessage(NarrationMessage.SET_VOICE, voice)
};

// A pinned voice is the author's call, and a voice can only take over a card it can read - one in its own
// language, whatever region
function canReadCard({ clip, voice }: { clip: NarrationClip; voice: Voice }) {
  const isMultilingual = voice.ShortName.includes(MULTILINGUAL_MARKER);
  const isCardLanguage = isFluent({
    voice,
    locale: clip.locale
  });
  return !clip.pinnedVoice && (isMultilingual || isCardLanguage);
}

// A cue's time follows the first word at or after it, as the narrate CLI times it
function toHostClip({ clip, voice, recording }: { clip: NarrationClip; voice: Voice; recording: HostRecording }) {
  const { words, duration } = recording;
  const cues = clip.cues.map<CueTiming>(([name, , start]) => [
    name,
    findWordTime({
      words,
      start
    }) ?? duration,
    start
  ]);
  return {
    ...clip,
    ...recording,
    voice: voice.ShortName,
    locale: voice.Locale,
    cues
  };
}

// The voices the panel offers, the one the listener picked, and the page's clips recorded in it - which
// only a page with a host can do
export function createListenerVoice() {
  const host = findNarrationHost();
  const voiceSource = host ?? extensionVoices;
  let voices: Voice[] = [];
  let pickedVoice: string | null = null;
  // One recording per card and voice, shared by a play, a voice switch and the tour's look-ahead
  const recordings = new Map<string, Promise<NarrationClip>>();

  async function load() {
    [voices, pickedVoice] = await Promise.all([voiceSource.listVoices(), voiceSource.getVoice()]);
  }

  // Read back from the extension, which may refuse a voice and offers others once one is picked. Settles only where
  // something answers
  async function pick(voice: string) {
    pickedVoice = voice;
    await voiceSource.setVoice(voice);
    const isStillPicked = pickedVoice === voice;
    if (!host && isStillPicked) {
      await load();
    }
  }

  // None when the card's embedded recording is the one to play
  function findRecordingVoice(clip: NarrationClip) {
    const voice = findVoice({
      voices,
      shortName: pickedVoice
    });
    const isRecordable =
      host !== null &&
      voice !== undefined &&
      voice.ShortName !== clip.voice &&
      canReadCard({
        clip,
        voice
      });
    return isRecordable ? voice : undefined;
  }

  // A recording that fails falls back to the embedded one, so the card still speaks
  async function getClip(clip: NarrationClip) {
    const voice = findRecordingVoice(clip);
    const isPlayedAsEmbedded = !host || !voice;
    if (isPlayedAsEmbedded) {
      return clip;
    }

    const key = `${voice.ShortName}\n${clip.text}`;
    const recording =
      recordings.get(key) ??
      host
        .record({
          text: clip.text,
          voice: voice.ShortName
        })
        .then(hostRecording =>
          toHostClip({
            clip,
            voice,
            recording: hostRecording
          })
        );
    recordings.set(key, recording);
    return recording.catch((error: unknown) => {
      recordings.delete(key);
      console.warn(`Narration: could not record in ${voice.ShortName}`, error);
      return clip;
    });
  }

  return {
    isHosted: host !== null,
    load,
    pick,
    getClip,
    getVoices: () => voices,
    getPickedVoice: () => pickedVoice
  };
}

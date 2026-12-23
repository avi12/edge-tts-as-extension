import { DomExceptionName, getErrorMessage, isDomException } from "@/lib/errors";
import type { NarrationClip } from "@/lib/narration/narration-clip";
import { findSpokenWord, findWordTime } from "@/lib/narration/words";
import { IDLE_STATE, PlayerStatus } from "@/lib/player/player-vocabulary";

import type { NarrationEngine, ReportState } from "./engine";

// The media element events that move a reading along
// https://html.spec.whatwg.org/multipage/media.html#mediaevents
enum AudioEvent {
  PLAYING = "playing",
  PAUSE = "pause",
  SEEKED = "seeked",
  ENDED = "ended"
}

// Plays the audio the narrate CLI embedded in the page - works in any browser
export function createRecordedEngine(reportState: ReportState) {
  const elAudio = new Audio();
  // "auto" asks for the whole clip up front - a hint the browser may ignore, and a cheap one here, since
  // the source is a data URI already in the page
  // https://developer.mozilla.org/docs/Web/API/HTMLMediaElement/preload
  elAudio.preload = "auto";
  let clip: NarrationClip | null = null;
  let status = PlayerStatus.IDLE;
  let error: string | null = null;
  let frameRequest = 0;
  let playRequest = 0;

  function report() {
    if (!clip) {
      return;
    }

    reportState({
      ...IDLE_STATE,
      status,
      text: clip.text,
      word: findSpokenWord({
        words: clip.words,
        seconds: elAudio.currentTime
      }),
      error,
      voice: clip.voice
    });
  }

  function changeStatus(newStatus: PlayerStatus) {
    status = newStatus;
    report();
  }

  function followAudio() {
    report();

    if (status === PlayerStatus.PLAYING) {
      frameRequest = requestAnimationFrame(followAudio);
    }
  }

  async function startPlayback() {
    playRequest += 1;
    const thisPlayRequest = playRequest;
    try {
      await elAudio.play();
    } catch (playError) {
      const isReplacedByNewerPlay = thisPlayRequest !== playRequest;
      const isInterrupted = isDomException({
        error: playError,
        name: DomExceptionName.ABORT
      });
      const isStale = isReplacedByNewerPlay || isInterrupted;
      if (isStale) {
        return;
      }

      error = getErrorMessage(playError);
      changeStatus(PlayerStatus.ERROR);
    }
  }

  elAudio.addEventListener(AudioEvent.PLAYING, () => {
    status = PlayerStatus.PLAYING;
    cancelAnimationFrame(frameRequest);
    followAudio();
  });
  elAudio.addEventListener(AudioEvent.PAUSE, () => {
    if (!elAudio.ended) {
      changeStatus(PlayerStatus.PAUSED);
    }
  });
  elAudio.addEventListener(AudioEvent.SEEKED, report);
  elAudio.addEventListener(AudioEvent.ENDED, () => changeStatus(PlayerStatus.FINISHED));

  // A clip in another voice says the same text, so a switch picks it up at the word the last one was on.
  // A position set before the audio loads becomes where it starts playing
  // https://html.spec.whatwg.org/multipage/media.html#default-playback-start-position
  async function playFrom({ nextClip, start }: { nextClip: NarrationClip; start: number }) {
    cancelAnimationFrame(frameRequest);
    clip = nextClip;
    error = null;
    elAudio.src = clip.audio;
    elAudio.currentTime =
      findWordTime({
        words: clip.words,
        start
      }) ?? 0;
    changeStatus(PlayerStatus.LOADING);
    await startPlayback();
  }

  const engine: NarrationEngine = {
    play: nextClip =>
      playFrom({
        nextClip,
        start: 0
      }),
    async pause() {
      elAudio.pause();
    },
    resume: startPlayback,
    async seek(start) {
      const wordTime = findWordTime({
        words: clip?.words ?? [],
        start
      });
      if (wordTime === undefined) {
        return;
      }

      elAudio.currentTime = wordTime;
    },
    async stop() {
      clip = null;
      status = PlayerStatus.IDLE;
      elAudio.pause();
    }
  };
  return {
    ...engine,
    playFrom
  };
}

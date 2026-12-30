import { getErrorMessage } from "@/lib/errors";
import type { WordTiming } from "@/lib/narration/narration-clip";
import { findSpokenWord } from "@/lib/narration/words";
import type { PlayerSpeakRequest, PlayerVoiceChange } from "@/lib/player/message-schemas";
import type { SpeakingState } from "@/lib/player/player-state";
import { IDLE_STATE, isReadingStatus, PlayerStatus } from "@/lib/player/player-vocabulary";

import { streamSpeech } from "./stream-speech";

// Ours, tuned for read-along highlighting: how often the spoken word is recomputed from the audio clock
const WORD_TICK_MS = 50;

function ignoreInterruptedPlay() {}

export function createPlayer(onChange: (state: SpeakingState) => void) {
  const elAudio = new Audio();
  let state = IDLE_STATE;
  let session = new AbortController();
  let words: WordTiming[] = [];
  let tickerId: ReturnType<typeof setInterval> | undefined;
  // How far into the reading the audio now being streamed starts. A voice picked mid-reading
  // synthesizes the rest from the current word, so only the offset moves - what the listener is told,
  // text and word positions alike, stays in terms of the whole reading
  let spokenOffset = 0;
  // A voice picked while paused has nothing to continue yet, so it waits for the resume
  let pausedVoiceChange: PlayerVoiceChange | null = null;

  function setState(patch: Partial<SpeakingState>) {
    state = {
      ...state,
      ...patch
    };
    onChange(state);
  }

  function reportCurrentWord() {
    const word = findSpokenWord({
      words,
      seconds: elAudio.currentTime
    });
    const isNewWord = word?.start !== state.word?.start;
    if (isNewWord) {
      setState({ word });
    }
  }

  // Playback interrupted again before it starts rejects, which is nothing to report - play() returns a
  // promise, and beyond NotAllowedError and NotSupportedError "other exceptions may be reported,
  // depending on browser implementation details"
  // https://developer.mozilla.org/docs/Web/API/HTMLMediaElement/play
  async function play() {
    await elAudio.play().catch(ignoreInterruptedPlay);
  }

  async function startPlayback() {
    const isWaitingToStart = elAudio.paused && state.status === PlayerStatus.LOADING;
    if (isWaitingToStart) {
      await play();
    }
  }

  // Silent, so replacing or finishing a reading never flashes an idle state - idle means stopped
  function release() {
    session.abort();
    elAudio.pause();
    // An object URL keeps its MediaSource alive until it is revoked, so every reading releases its own
    // https://developer.mozilla.org/docs/Web/API/URL/revokeObjectURL_static
    URL.revokeObjectURL(elAudio.src);
    elAudio.removeAttribute("src");
    words = [];
    clearInterval(tickerId);
  }

  function stop() {
    release();

    if (state.status !== PlayerStatus.IDLE) {
      setState(IDLE_STATE);
    }
  }

  function finish() {
    release();
    setState({
      ...IDLE_STATE,
      status: PlayerStatus.FINISHED,
      text: state.text,
      voice: state.voice
    });
  }

  // Streams from the word being spoken to the end of the reading, so a new voice keeps the listener's
  // place. Before the first word is spoken, the offset stays where it was
  async function streamRest(change: PlayerVoiceChange) {
    release();
    session = new AbortController();
    const { signal } = session;
    tickerId = setInterval(reportCurrentWord, WORD_TICK_MS);
    pausedVoiceChange = null;
    spokenOffset = state.word?.start ?? spokenOffset;
    setState({
      status: PlayerStatus.LOADING,
      voice: change.voice,
      word: null,
      error: null
    });

    try {
      await streamSpeech({
        ...change,
        elAudio,
        text: state.text.slice(spokenOffset),
        signal,
        onWord: ([time, start, length]) => words.push([time, start + spokenOffset, length]),
        onEstimatedWords(estimatedWords) {
          const newWords = estimatedWords.map<WordTiming>(([time, start, length]) => [
            time,
            start + spokenOffset,
            length
          ]);
          const iFirst = newWords[0]?.[1] ?? Infinity;
          words = [...words.filter(([, start]) => start < iFirst), ...newWords];
        },
        onAudioAppended: startPlayback
      });
    } catch (error) {
      if (signal.aborted) {
        return;
      }

      release();
      setState({
        status: PlayerStatus.ERROR,
        word: null,
        error: getErrorMessage(error)
      });
    }
  }

  async function speak({ text, source, ...change }: PlayerSpeakRequest) {
    state = {
      ...IDLE_STATE,
      text,
      source
    };
    spokenOffset = 0;
    await streamRest(change);
  }

  async function respeak(change: PlayerVoiceChange) {
    if (state.status === PlayerStatus.PAUSED) {
      pausedVoiceChange = change;
      return;
    }

    if (isReadingStatus(state.status)) {
      await streamRest(change);
    }
  }

  function pause() {
    if (state.status !== PlayerStatus.PLAYING) {
      return;
    }

    elAudio.pause();
    setState({ status: PlayerStatus.PAUSED });
  }

  async function resume() {
    if (state.status !== PlayerStatus.PAUSED) {
      return;
    }

    // A voice picked while paused takes effect here, from the word the pause stopped on
    if (pausedVoiceChange !== null) {
      await streamRest(pausedVoiceChange);
      return;
    }

    await play();
  }

  // "playing" is "fired after playback is first started, and whenever it is restarted", including after
  // a stall for data, so it is the real transition out of loading or paused; "ended" fires when
  // "playback or streaming has stopped because the end of the media was reached"
  // https://developer.mozilla.org/docs/Web/API/HTMLMediaElement/playing_event
  // https://developer.mozilla.org/docs/Web/API/HTMLMediaElement/ended_event
  elAudio.onplaying = () => setState({ status: PlayerStatus.PLAYING });
  elAudio.onended = finish;

  return {
    speak,
    respeak,
    pause,
    resume,
    stop,
    getState: () => state
  };
}

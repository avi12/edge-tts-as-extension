import type { NarrationClip, NarrationData } from "@/lib/narration/narration-clip";
import type { SpeakingState } from "@/lib/player/player-state";
import { IDLE_STATE, PlayerStatus } from "@/lib/player/player-vocabulary";
import type { NarrationEngine } from "@/narration-runtime/engines/engine";
import { createLiveEngine } from "@/narration-runtime/engines/live-engine";
import { createRecordedEngine } from "@/narration-runtime/engines/recorded-engine";
import { createTourPanel } from "@/narration-runtime/ui/shadow-hosts";
import { PanelAction } from "@/narration-runtime/ui/ui-vocabulary";

import { findBackTarget } from "./back-target";
import { createListenerVoice } from "./listener-voice";
import { createNarratedCards, markCues, type NarratedCard, presentCard, releaseCard } from "./narrated-card";

function hasRecording(clip: NarrationClip) {
  return clip.audio !== "";
}

export function startNarration({ clips }: NarrationData) {
  let activeCard: NarratedCard | null = null;
  // The active card's clip in the voice that reads it
  let activeClip: NarrationClip | null = null;
  let state: SpeakingState | null = null;
  // Outlives the card whose reading failed, so the panel can say why
  let failure: SpeakingState | null = null;
  let isTouring = false;
  // A voice picked while paused starts paused, however many are picked before one is ready
  let isStartingPaused = false;
  let playRequest = 0;

  const recordedEngine = createRecordedEngine(followEngine);
  const liveEngine = createLiveEngine({
    reportState: followEngine,
    async onAvailable() {
      if (!listenerVoice.isHosted) {
        await showVoices();
      }
    }
  });
  let engine: NarrationEngine = recordedEngine;
  const listenerVoice = createListenerVoice();

  const panelActions: Record<PanelAction, () => Promise<void>> = {
    [PanelAction.TOUR]: startTour,
    [PanelAction.PREVIOUS]: () => narrateCard(Math.max((activeCard?.iCard ?? 0) - 1, 0)),
    [PanelAction.BACK]: seekBack,
    [PanelAction.PAUSE]: () => engine.pause(),
    [PanelAction.RESUME]: () => engine.resume(),
    [PanelAction.NEXT]: () => narrateCard((activeCard?.iCard ?? -1) + 1),
    [PanelAction.STOP]: stop
  };
  const cards = createNarratedCards({
    clips,
    onPlay: toggleCard
  });
  const panel = createTourPanel({
    cardCount: cards.length,
    onAction: action => panelActions[action](),
    onSeek: start => engine.seek(start),
    onVoice: changeVoice
  });

  function render() {
    const card = activeCard;
    const reading = state;
    const isCardReading = card !== null && reading !== null;
    if (isCardReading) {
      markCues({
        card,
        state: reading
      });
      card.overlay.setStatus(reading.status);
    }

    panel.render({
      state: isCardReading ? reading : failure,
      card: isCardReading ? card : null,
      locale: isCardReading ? (activeClip ?? card.clip).locale : null,
      voices: listenerVoice.getVoices(),
      voice: listenerVoice.getPickedVoice() ?? activeClip?.voice ?? clips[0]?.voice ?? ""
    });
  }

  // The card is released before the engine is told, so no state can arrive for a card already let go
  async function stop() {
    if (activeCard) {
      releaseCard(activeCard);
    }

    activeCard = null;
    activeClip = null;
    state = null;
    isTouring = false;
    playRequest += 1;
    render();
    await engine.stop();
  }

  // Getting ready takes a moment: another engine to silence, or a recording to make in the listener's
  // voice. Only the newest request may start after it, a stop included. The check and the start share one
  // turn, so no other request can come between them
  async function startClip({
    clip,
    word,
    isLive,
    start
  }: Pick<SpeakingState, "word"> & {
    clip: NarrationClip;
    isLive: boolean;
    start: (clip: NarrationClip) => Promise<void>;
  }) {
    playRequest += 1;
    const thisPlayRequest = playRequest;
    const previousEngine = engine;
    engine = isLive ? liveEngine : recordedEngine;
    state = {
      ...IDLE_STATE,
      status: PlayerStatus.LOADING,
      text: clip.text,
      word,
      voice: listenerVoice.getPickedVoice()
    };
    render();

    // The extension's player replaces what it reads, and stopping it first would read as someone stopping it
    const isReplacedInPlace = isLive && previousEngine === liveEngine;
    if (!isReplacedInPlace) {
      await previousEngine.stop();
    }

    const readyClip = isLive ? clip : await listenerVoice.getClip(clip);
    const isSuperseded = thisPlayRequest !== playRequest;
    if (isSuperseded) {
      return;
    }

    activeClip = readyClip;
    await start(readyClip);
  }

  async function narrateCard(iCard: number) {
    const card = cards[iCard];
    if (!card) {
      await stop();
      return;
    }

    if (activeCard) {
      releaseCard(activeCard);
    }

    activeCard = card;
    activeClip = null;
    failure = null;
    isStartingPaused = false;
    presentCard(card);
    // A page narrated by the extension alone has no recording to play, so it always speaks live
    const isLive = liveEngine.isAvailable() || !hasRecording(card.clip);
    await startClip({
      clip: card.clip,
      // Not the last card's word, which would light up this one's parts before they are spoken
      word: null,
      isLive,
      async start(clip) {
        await engine.play(clip);
        const isLookingAhead = isTouring && !isLive;
        const nextCard = isLookingAhead ? cards[iCard + 1] : undefined;
        if (nextCard) {
          await listenerVoice.getClip(nextCard.clip);
        }
      }
    });
  }

  // The new voice carries on from the word the old one was on, paused if it was paused
  async function changeVoice(voice: string) {
    // Never answered on a page without the extension, so it cannot be awaited
    void listenerVoice.pick(voice).then(render);
    render();

    if (!activeCard) {
      return;
    }

    const isPlayingRecording = state !== null && engine === recordedEngine;
    if (!isPlayingRecording) {
      return;
    }

    const word = state?.word ?? null;
    isStartingPaused ||= state?.status === PlayerStatus.PAUSED;
    await startClip({
      clip: activeCard.clip,
      word,
      isLive: false,
      async start(nextClip) {
        await recordedEngine.playFrom({
          nextClip,
          start: word?.start ?? 0
        });

        if (isStartingPaused) {
          isStartingPaused = false;
          await recordedEngine.pause();
        }
      }
    });
  }

  // Both engines report here; only the active card's own text counts
  async function followEngine(nextState: SpeakingState) {
    if (!activeCard) {
      return;
    }

    const isIdle = nextState.status === PlayerStatus.IDLE;
    const isForActiveCard = isIdle || nextState.text === activeCard.clip.text;
    if (!isForActiveCard) {
      return;
    }

    const isFailed = nextState.status === PlayerStatus.ERROR;
    const isRecordingLeft = isFailed && engine === liveEngine && hasRecording(activeCard.clip);
    if (isRecordingLeft) {
      engine = recordedEngine;
      await recordedEngine.play(activeCard.clip);
      return;
    }

    if (isIdle) {
      await stop();
      return;
    }

    if (isFailed) {
      failure = {
        ...IDLE_STATE,
        status: PlayerStatus.ERROR,
        error: nextState.error
      };
      await stop();
      return;
    }

    state = nextState;
    render();

    if (nextState.status === PlayerStatus.FINISHED) {
      // The tour ends by asking for the card after the last one, which stops it
      await (isTouring ? narrateCard(activeCard.iCard + 1) : stop());
    }
  }

  async function toggleCard(iCard: number) {
    const status = activeCard?.iCard === iCard ? state?.status : undefined;
    switch (status) {
      case PlayerStatus.PLAYING:
        await engine.pause();
        return;
      case PlayerStatus.PAUSED:
        await engine.resume();
        return;
      case PlayerStatus.LOADING:
        return;
      default:
        isTouring = false;
        await narrateCard(iCard);
    }
  }

  async function startTour() {
    isTouring = true;
    await narrateCard(0);
  }

  async function seekBack() {
    await engine.seek(
      findBackTarget({
        text: activeCard?.clip.text ?? "",
        spokenStart: state?.word?.start ?? 0
      })
    );
  }

  async function showVoices() {
    try {
      await listenerVoice.load();
      render();
    } catch (error) {
      console.warn("Narration: no voices to offer", error);
    }
  }

  render();

  if (listenerVoice.isHosted) {
    // The host is the app's own code and may never answer, so nothing can wait for it
    void showVoices();
  }
}

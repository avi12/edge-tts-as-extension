import { NarrationMessage, narrationMessenger } from "@/lib/narration/narration-bridge";
import type { NarrationClip } from "@/lib/narration/narration-clip";
import type { SpeakingState } from "@/lib/player/player-state";
import { Command, IDLE_STATE, isReadingStatus, PlayerStatus } from "@/lib/player/player-vocabulary";

import type { NarrationEngine, ReportState } from "./engine";

// Shown only for a card with no recording to play instead
const EXTENSION_MISSING_MESSAGE =
  "This card needs the Edge Read Aloud extension - install it, or reload the page if you already have it";

// Speaks through the Edge Read Aloud extension when it is installed, in the voice picked in its popup
export function createLiveEngine({
  reportState,
  onAvailable
}: {
  reportState: ReportState;
  onAvailable: () => Promise<void>;
}) {
  let isAvailable = false;
  let clip: NarrationClip | null = null;
  // The player cannot seek, so a jump re-speaks the text from that word and positions are shifted back
  let spokenText = "";
  let spokenOffset = 0;
  // Late states for a card this page already left are not a takeover
  const sentTexts = new Set<string>();

  async function markAvailable() {
    isAvailable = true;
    await onAvailable();
  }

  function followPlayer(state: SpeakingState) {
    if (!clip) {
      return;
    }

    if (state.text === spokenText) {
      reportState({
        ...state,
        text: clip.text,
        word: state.word && {
          start: state.word.start + spokenOffset,
          length: state.word.length
        }
      });
      return;
    }

    // Someone else took the player over (the popup, another page), or stopped it
    const isPlayerBusyOrStopped = isReadingStatus(state.status) || state.status === PlayerStatus.IDLE;
    const isTakenOver = !sentTexts.has(state.text) && isPlayerBusyOrStopped;
    if (isTakenOver) {
      clip = null;
      reportState({
        ...state,
        status: PlayerStatus.IDLE
      });
    }
  }

  // The bridge announces itself for a runtime that was already listening; a runtime that started
  // later asks instead, and a page with no extension is simply never answered - the one send that
  // cannot be awaited, since nothing settles it
  narrationMessenger.onMessage(NarrationMessage.EXTENSION_READY, markAvailable);
  narrationMessenger.onMessage(NarrationMessage.PLAYER_STATE, ({ data }) => followPlayer(data));
  void narrationMessenger.sendMessage(NarrationMessage.IS_EXTENSION_READY).then(markAvailable);

  function reportMissing(text: string) {
    reportState({
      ...IDLE_STATE,
      status: PlayerStatus.ERROR,
      text,
      error: EXTENSION_MISSING_MESSAGE
    });
  }

  async function speakFrom(start: number) {
    if (!clip) {
      return;
    }

    const spokenClip = clip;
    spokenText = clip.text.slice(start);
    spokenOffset = start;
    sentTexts.add(spokenText);
    // What the card asks for: a pinned voice by name, or the language it declared. A card that asks for
    // neither is read by the voice picked in the popup, whatever language that voice speaks
    try {
      await narrationMessenger.sendMessage(NarrationMessage.SPEAK, {
        text: spokenText,
        voice: clip.pinnedVoice ?? undefined,
        locale: clip.declaredLanguage ?? undefined
      });
    } catch {
      // Updating the extension leaves its old script in open pages, cut off from the new one, and it turns
      // down everything it is asked - measured in Chrome 156 ("Extension context invalidated")
      const isStillSpoken = clip === spokenClip;
      if (isStillSpoken) {
        clip = null;
        reportMissing(spokenClip.text);
      }
    }
  }

  const engine: NarrationEngine = {
    async play(nextClip) {
      // Nothing would ever answer, so the card would wait forever
      if (!isAvailable) {
        reportMissing(nextClip.text);
        return;
      }

      clip = nextClip;
      reportState({
        ...IDLE_STATE,
        status: PlayerStatus.LOADING,
        text: clip.text
      });
      await speakFrom(0);
    },
    seek: speakFrom,
    pause: () => narrationMessenger.sendMessage(NarrationMessage.CONTROL, Command.PAUSE),
    resume: () => narrationMessenger.sendMessage(NarrationMessage.CONTROL, Command.RESUME),
    async stop() {
      if (!clip) {
        return;
      }

      clip = null;
      await narrationMessenger.sendMessage(NarrationMessage.CONTROL, Command.STOP);
    }
  };
  return {
    ...engine,
    isAvailable: () => isAvailable
  };
}

import { NarrationMessage, narrationMessenger } from "@/lib/narration/narration-bridge";
import { Command } from "@/lib/player/command";
import type { SpeakingState } from "@/lib/player/player-state";
import { isReadingStatus, PlayerStatus } from "@/lib/player/player-status";

import type { NarrationEngine, ReportState } from "./engine";

// Speaks through the Edge Read Aloud extension when it is installed, in the voice picked in its popup
export function createLiveEngine(reportState: ReportState) {
  let isAvailable = false;
  let speakingText: string | null = null;
  let fullText = "";
  // What the card asks for: a pinned voice by name, or the language it declared. A card that asks for
  // neither is read by the voice picked in the popup, whatever language that voice speaks
  let pinnedVoice: string | undefined;
  let declaredLanguage: string | undefined;
  // The player cannot seek, so a jump re-speaks the text from that word and positions are shifted back
  let spokenOffset = 0;
  // Late states for a card this page already left are not a takeover
  const sentTexts = new Set<string>();

  function followPlayer(state: SpeakingState) {
    if (speakingText === null) {
      return;
    }

    if (state.text === speakingText) {
      reportState({
        ...state,
        text: fullText,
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
      speakingText = null;
      reportState({
        ...state,
        status: PlayerStatus.IDLE
      });
    }
  }

  // The bridge announces itself for a runtime that was already listening; a runtime that started
  // later asks instead, and a page with no extension is simply never answered - the one send that
  // cannot be awaited, since nothing settles it
  narrationMessenger.onMessage(NarrationMessage.EXTENSION_READY, () => {
    isAvailable = true;
  });
  narrationMessenger.onMessage(NarrationMessage.PLAYER_STATE, ({ data }) => followPlayer(data));
  void narrationMessenger.sendMessage(NarrationMessage.IS_EXTENSION_READY).then(() => {
    isAvailable = true;
  });

  async function speakFrom(start: number) {
    spokenOffset = start;
    speakingText = fullText.slice(start);
    sentTexts.add(speakingText);
    await narrationMessenger.sendMessage(NarrationMessage.SPEAK, {
      text: speakingText,
      voice: pinnedVoice,
      locale: declaredLanguage
    });
  }

  const engine: NarrationEngine = {
    async play(clip) {
      fullText = clip.text;
      pinnedVoice = clip.pinnedVoice ?? undefined;
      declaredLanguage = clip.declaredLanguage ?? undefined;
      reportState({
        status: PlayerStatus.LOADING,
        text: clip.text,
        word: null,
        error: null,
        voice: null,
        source: null
      });
      await speakFrom(0);
    },
    async seek(start) {
      if (speakingText === null) {
        return;
      }

      await speakFrom(start);
    },
    async pause() {
      await narrationMessenger.sendMessage(NarrationMessage.CONTROL, Command.PAUSE);
    },
    async resume() {
      await narrationMessenger.sendMessage(NarrationMessage.CONTROL, Command.RESUME);
    },
    async stop() {
      if (speakingText === null) {
        return;
      }

      speakingText = null;
      await narrationMessenger.sendMessage(NarrationMessage.CONTROL, Command.STOP);
    }
  };
  return {
    ...engine,
    isAvailable: () => isAvailable
  };
}

import { defineExtensionMessaging } from "@webext-core/messaging";

import type { Voice } from "@/lib/edge-tts/voice-list";
import type { VoiceProvider } from "@/lib/voices/voice-provider";

import type { BridgeSpeakRequest, ControlCommand, PlayerSpeakRequest, PlayerVoiceChange } from "./message-schemas";
import type { SpeakingState } from "./player-state";

// One runtime bus carries both halves of the extension, and the message type is the routing: the
// background answers Speak and Control, the offscreen player answers the Player pair. The strings are
// ours - @webext-core/messaging keys its protocol map by them, so they only have to stay distinct
// https://webext-core.aklinker1.io/messaging/installation
export enum SpeechMessage {
  SPEAK = "speak",
  CONTROL = "control",
  PLAYER_SPEAK = "player-speak",
  // Same reading, new voice or speed, carried on from where it has got to
  PLAYER_RESPEAK = "player-respeak",
  PLAYER_CONTROL = "player-control",
  // The player's own state, broadcast to the background and the popup, and relayed to the frame
  // that asked for the reading
  PLAYER_STATE = "player-state",
  LIST_VOICES = "list-voices",
  GET_VOICE = "get-voice",
  SET_VOICE = "set-voice",
  // The popup is gone once a tab opens, so the background opens it and closes it when the sign-in is done
  OPEN_SIGN_IN = "open-sign-in"
}

// Every request is answered with the player's state
interface SpeechProtocolMap {
  [SpeechMessage.SPEAK](request: BridgeSpeakRequest): SpeakingState;
  [SpeechMessage.CONTROL](command: ControlCommand): SpeakingState;
  [SpeechMessage.PLAYER_SPEAK](request: PlayerSpeakRequest): SpeakingState;
  [SpeechMessage.PLAYER_RESPEAK](change: PlayerVoiceChange): SpeakingState;
  [SpeechMessage.PLAYER_CONTROL](command: ControlCommand): SpeakingState;
  [SpeechMessage.PLAYER_STATE](state: SpeakingState): void;
  [SpeechMessage.LIST_VOICES](): Voice[];
  [SpeechMessage.GET_VOICE](): string;
  // For the page that asks, not the popup. Answers whether the voice is one it can have
  [SpeechMessage.SET_VOICE](voice: string): boolean;
  [SpeechMessage.OPEN_SIGN_IN](provider: VoiceProvider): void;
}

export const speechMessenger = defineExtensionMessaging<SpeechProtocolMap>();

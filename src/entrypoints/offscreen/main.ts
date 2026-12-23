import {
  type ControlCommand,
  controlCommandSchema,
  playerSpeakRequestSchema,
  playerVoiceChangeSchema
} from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { Command } from "@/lib/player/player-vocabulary";

import { createPlayer } from "./player";

function ignoreClosedPopup() {}

const player = createPlayer(async state => {
  await speechMessenger.sendMessage(SpeechMessage.PLAYER_STATE, state).catch(ignoreClosedPopup);
});

async function control(command: ControlCommand) {
  switch (command) {
    case Command.PAUSE:
      player.pause();
      return;
    case Command.RESUME:
      await player.resume();
      return;
    case Command.STOP:
      player.stop();
      return;
    case Command.GET_STATE:
  }
}

// Only the background means to send here, but the runtime bus carries a content script's messages to
// every extension page, this one included - so what arrives is checked like anything else
speechMessenger.onMessage(SpeechMessage.PLAYER_SPEAK, ({ data }) => {
  // The reading outlives the message that starts it: the answer is the state it starts in, and the
  // rest of it follows through PlayerState
  void player.speak(playerSpeakRequestSchema.parse(data));
  return player.getState();
});

// The reading carries on under the new voice, so the answer is the state it carries on in
speechMessenger.onMessage(SpeechMessage.PLAYER_RESPEAK, ({ data }) => {
  // Same as a speak: the reading outlives the message, and the rest follows through PlayerState
  void player.respeak(playerVoiceChangeSchema.parse(data));
  return player.getState();
});

speechMessenger.onMessage(SpeechMessage.PLAYER_CONTROL, async ({ data }) => {
  await control(controlCommandSchema.parse(data));
  return player.getState();
});

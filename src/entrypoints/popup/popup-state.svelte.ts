import type { Voice } from "@/lib/edge-tts/voice-list";
import { getErrorMessage } from "@/lib/errors";
import type { ControlCommand } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { type SpeakingState, speakingStateSchema } from "@/lib/player/player-state";
import { Command, IDLE_STATE } from "@/lib/player/player-vocabulary";
import { DEFAULT_SETTINGS, readDraft, readSettings, saveDraft, saveSettings, type Settings } from "@/lib/settings";
import { loadVoices } from "@/lib/voices/voices";

interface PopupState {
  text: string;
  voices: Voice[];
  settings: Settings;
  player: SpeakingState;
  error: string | null;
}

export const popup: PopupState = $state({
  text: "",
  voices: [],
  settings: DEFAULT_SETTINGS,
  player: IDLE_STATE,
  error: null
});

export async function speak() {
  popup.player = await speechMessenger.sendMessage(SpeechMessage.SPEAK, {
    text: popup.text,
    voice: popup.settings.voice,
    rate: popup.settings.rate,
    isMatchingLanguage: popup.settings.isMatchingLanguage
  });
}

export async function control(command: ControlCommand) {
  popup.player = await speechMessenger.sendMessage(SpeechMessage.CONTROL, command);
}

export async function updateText(text: string) {
  popup.text = text;
  await saveDraft(text);
}

export async function updateSettings(patch: Partial<Settings>) {
  popup.settings = {
    ...popup.settings,
    ...patch
  };
  try {
    await saveSettings($state.snapshot(popup.settings));
  } catch (error) {
    popup.error = `Couldn't save settings: ${getErrorMessage(error)}`;
  }
}

async function showVoices() {
  try {
    popup.voices = await loadVoices();
  } catch (error) {
    popup.error = `Couldn't load voices: ${getErrorMessage(error)}`;
  }
}

export async function startPopup() {
  speechMessenger.onMessage(SpeechMessage.PLAYER_STATE, ({ data }) => {
    popup.player = speakingStateSchema.parse(data);
  });
  [popup.settings, popup.text] = await Promise.all([readSettings(), readDraft()]);
  await Promise.all([control(Command.GET_STATE), showVoices()]);
}

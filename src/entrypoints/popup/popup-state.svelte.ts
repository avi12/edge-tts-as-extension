import { getErrorMessage } from "@/lib/errors";
import { hearVoices, isUnheard } from "@/lib/google-tts/accent/hear-voices";
import type { ControlCommand } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { type SpeakingState, speakingStateSchema } from "@/lib/player/player-state";
import { Command, IDLE_STATE } from "@/lib/player/player-vocabulary";
import { DEFAULT_SETTINGS, readDraft, readSettings, saveDraft, saveSettings, type Settings } from "@/lib/settings";
import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";
import {
  createVoiceList,
  loadVoiceList,
  renewVoiceList,
  replaceVoices,
  type VoiceList,
  VoiceListStatus
} from "@/lib/voices/voices";

interface PopupState {
  text: string;
  voiceLists: Record<VoiceProvider, VoiceList>;
  settings: Settings;
  player: SpeakingState;
  error: string | null;
}

const LOADING_LIST = createVoiceList({ status: VoiceListStatus.LOADING });

export const popup: PopupState = $state({
  text: "",
  voiceLists: {
    [VoiceProvider.MICROSOFT]: LOADING_LIST,
    [VoiceProvider.GOOGLE]: LOADING_LIST,
    [VoiceProvider.ANTHROPIC]: LOADING_LIST,
    [VoiceProvider.OPENAI]: LOADING_LIST
  },
  settings: DEFAULT_SETTINGS,
  player: IDLE_STATE,
  error: null
});

export async function speak() {
  popup.player = await speechMessenger.sendMessage(SpeechMessage.SPEAK, {
    text: popup.text,
    ...popup.settings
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

// One request for a company at a time, or a late failure would replace a list that came
const loadingLists: Partial<Record<VoiceProvider, Promise<void>>> = {};

// The first of ChatGPT's voices is the one its account has now, and landing on another would change the account. A
// kept list no longer knows it once it was changed elsewhere
async function loadList(provider: VoiceProvider) {
  const isAccountVoiceFirst = provider === VoiceProvider.OPENAI;
  popup.voiceLists[provider] = LOADING_LIST;
  popup.voiceLists[provider] = await (isAccountVoiceFirst ? renewVoiceList(provider) : loadVoiceList(provider));
  delete loadingLists[provider];
}

// Asked for once its company is chosen. A list that could not be had is asked for again
export async function showVoices(provider: VoiceProvider) {
  const isLoaded = popup.voiceLists[provider].status === VoiceListStatus.LOADED;
  if (isLoaded) {
    return;
  }

  loadingLists[provider] ??= loadList(provider);
  await loadingLists[provider];
}

// Google has no words for some of its voices, so they are listened to once their list is shown. One that cannot be heard
// now is asked again the next time
export async function describeVoices(provider: VoiceProvider) {
  const { voices } = popup.voiceLists[provider];
  const isNeeded = provider === VoiceProvider.GOOGLE && voices.some(isUnheard);
  if (!isNeeded) {
    return;
  }

  try {
    const heardVoices = await hearVoices($state.snapshot(voices));
    popup.voiceLists[provider] = {
      ...popup.voiceLists[provider],
      voices: heardVoices
    };
    await replaceVoices({
      provider,
      voices: heardVoices
    });
  } catch (error) {
    console.warn("Couldn't listen to Google's voices", error);
  }
}

export async function openSignIn(provider: VoiceProvider) {
  await speechMessenger.sendMessage(SpeechMessage.OPEN_SIGN_IN, provider);
}

export async function startPopup() {
  speechMessenger.onMessage(SpeechMessage.PLAYER_STATE, ({ data }) => {
    popup.player = speakingStateSchema.parse(data);
  });
  [popup.settings, popup.text] = await Promise.all([readSettings(), readDraft()]);
  const provider = getVoiceProvider(popup.settings.voice);
  await Promise.all([control(Command.GET_STATE), showVoices(provider)]);
  await describeVoices(provider);
}

import { getErrorMessage } from "@/lib/errors";
import { hearVoices, isUnheard } from "@/lib/google-tts/accent/hear-voices";
import type { ControlCommand } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { type SpeakingState, speakingStateSchema } from "@/lib/player/player-state";
import { Command, IDLE_STATE } from "@/lib/player/player-vocabulary";
import { DEFAULT_SETTINGS, readDraft, readSettings, saveDraft, saveSettings, type Settings } from "@/lib/settings";
import { type Accounts, keepAccounts, readAccount, readKeptAccounts } from "@/lib/voices/account";
import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";
import {
  createVoiceList,
  loadVoiceList,
  renewVoiceList,
  replaceVoices,
  restoreVoiceList,
  type VoiceList,
  VoiceListStatus
} from "@/lib/voices/voices";

interface PopupState {
  text: string;
  voiceLists: Record<VoiceProvider, VoiceList>;
  accounts: Accounts;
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
  accounts: {},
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
// A list kept from before is shown at once, and still asked for once
const askedProviders: Partial<Record<VoiceProvider, true>> = {};

// The first of ChatGPT's voices is the one its account has now, and landing on another would change the account. A
// kept list no longer knows it once it was changed elsewhere
async function loadList(provider: VoiceProvider) {
  const isAccountVoiceFirst = provider === VoiceProvider.OPENAI;
  const hasFailed = popup.voiceLists[provider].status === VoiceListStatus.FAILED;
  if (hasFailed) {
    popup.voiceLists[provider] = LOADING_LIST;
  }

  popup.voiceLists[provider] = await (isAccountVoiceFirst ? renewVoiceList(provider) : loadVoiceList(provider));
  askedProviders[provider] = true;
  delete loadingLists[provider];
}

// Asked for once its company is chosen. A list that could not be had is asked for again
export async function showVoices(provider: VoiceProvider) {
  const isFresh = askedProviders[provider] && popup.voiceLists[provider].status === VoiceListStatus.LOADED;
  if (isFresh) {
    return;
  }

  loadingLists[provider] ??= loadList(provider);
  await loadingLists[provider];
}

// The kept voices stay to pick from meanwhile
export async function refetchVoices(provider: VoiceProvider) {
  await loadingLists[provider];
  popup.voiceLists[provider] = await renewVoiceList(provider);
  await describeVoices(provider);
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

async function setAccount({ provider, account }: { provider: VoiceProvider; account: Accounts[VoiceProvider] }) {
  popup.accounts[provider] = account;
  await keepAccounts($state.snapshot(popup.accounts));
}

// A session can end while its cookie and its kept voices stay, and then the voices no longer read
async function dropEndedSession(provider: VoiceProvider) {
  await loadingLists[provider];

  const isLoaded = popup.voiceLists[provider].status === VoiceListStatus.LOADED;
  if (isLoaded) {
    popup.voiceLists[provider] = await renewVoiceList(provider);
  }
}

// The kept account stays while the site can't be asked
export async function refreshAccount(provider: VoiceProvider) {
  try {
    const account = await readAccount(provider);
    await setAccount({
      provider,
      account: account ?? undefined
    });

    const isSignedOut = account === null;
    if (isSignedOut) {
      await dropEndedSession(provider);
    }
  } catch {
    console.warn(`Couldn't read the ${provider} account`);
  }
}

// Before the listener switches, or the popup would open with the old one
export async function forgetAccount(provider: VoiceProvider) {
  await setAccount({
    provider,
    account: undefined
  });
}

async function restoreProvider(provider: VoiceProvider) {
  popup.voiceLists[provider] = await restoreVoiceList(provider);

  const isSignedOut = popup.voiceLists[provider].status === VoiceListStatus.SIGNED_OUT;
  if (isSignedOut) {
    await forgetAccount(provider);
  }
}

// What is kept in the browser, read before anything is shown so the first frame is already right
export async function restorePopup() {
  try {
    [popup.settings, popup.text, popup.accounts] = await Promise.all([readSettings(), readDraft(), readKeptAccounts()]);
    await Promise.all(Object.values(VoiceProvider).map(restoreProvider));
  } catch (error) {
    popup.error = `Couldn't load settings: ${getErrorMessage(error)}`;
  }
}

export async function startPopup() {
  speechMessenger.onMessage(SpeechMessage.PLAYER_STATE, ({ data }) => {
    popup.player = speakingStateSchema.parse(data);
  });
  const provider = getVoiceProvider(popup.settings.voice);
  await Promise.all([control(Command.GET_STATE), showVoices(provider)]);
  await describeVoices(provider);
}

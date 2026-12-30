import type { ControlCommand, SpeakRequest } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { Command, IDLE_STATE, isReadingStatus, ReadingSource } from "@/lib/player/player-vocabulary";
import { readSettings, type Settings } from "@/lib/settings";
import { detectLanguage, findVoice, findVoiceInUse, pickVoice } from "@/lib/voices/language";
import { getSignInSite } from "@/lib/voices/sign-in-sites";
import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";
import { loadVoiceList, type VoiceList, VoiceListStatus } from "@/lib/voices/voices";

import { ensureOffscreen, hasOffscreen } from "./offscreen-document";

// What the current reading asked for, so a voice picked halfway through is chosen the way it was
// chosen the first time. Forgotten with the worker, which costs only the locale a page declared - the
// text's own writing system still speaks for itself
let readingLocale: string | undefined;
// Getting ready takes a moment - settings, the voice list, opening the player - and only the newest
// request may speak after it, a stop included
let newestRequest = 0;
// The same for a voice or speed changed halfway: a slow voice list must not bring back an abandoned one
let newestChange = 0;

// A voice of a company that lists its own ids cannot be asked for without one
function explainMissingVoice({ list, voice }: { list: VoiceList; voice: string }) {
  const provider = getVoiceProvider(voice);
  if (list.status === VoiceListStatus.SIGNED_OUT) {
    return `Sign in to ${getSignInSite(provider)?.name ?? provider} to use this voice`;
  }

  return list.error ?? `${provider} no longer has this voice, pick another one`;
}

// Without the voice list there is nothing to switch to, so the picked voice reads
async function chooseVoiceAndRate({
  text,
  locale,
  settings,
  source
}: {
  text: string;
  locale: string | undefined;
  settings: Settings;
  source: ReadingSource | null;
}) {
  const language = (settings.isMatchingLanguage ? detectLanguage(text) : null) ?? locale;
  const isLanguageKnown = language !== undefined;
  const provider = getVoiceProvider(settings.voice);
  const list = await loadVoiceList(provider);
  const { voices } = list;
  // Another of ChatGPT's voices in place of one it dropped would change the account, which is for the popup
  const isStandInAllowed = provider !== VoiceProvider.OPENAI || source === ReadingSource.POPUP;
  const standIn = isStandInAllowed
    ? findVoiceInUse({
        voices,
        shortName: settings.voice,
        userLocales: navigator.languages
      })
    : undefined;
  const voiceInUse = standIn?.ShortName ?? settings.voice;
  const voice = isLanguageKnown
    ? pickVoice({
        voices,
        locale: language,
        preferredVoice: voiceInUse
      })
    : voiceInUse;
  const serverVoice = findVoice({
    voices,
    shortName: voice
  })?.ServerId;
  const isVoiceMissing = provider !== VoiceProvider.MICROSOFT && serverVoice === undefined;
  return {
    voice,
    serverVoice,
    voiceError: isVoiceMissing
      ? explainMissingVoice({
          list,
          voice
        })
      : undefined,
    rate: settings.rate
  };
}

// ChatGPT reads in the account's own voice, so another one of its voices is a change to the account. Only the
// listener makes it, in the popup: from a page or an extension the voice they picked stays
function getAllowedVoice({
  requestedVoice,
  pickedVoice,
  source
}: {
  requestedVoice: string | undefined;
  pickedVoice: string;
  source: ReadingSource;
}) {
  const isAccountVoice = requestedVoice !== undefined && getVoiceProvider(requestedVoice) === VoiceProvider.OPENAI;
  const isAskedByOthers = source !== ReadingSource.POPUP;
  return isAccountVoice && isAskedByOthers ? pickedVoice : (requestedVoice ?? pickedVoice);
}

export async function speak({ request, source }: { request: SpeakRequest; source: ReadingSource }) {
  const text = request.text.trim();
  if (!text) {
    return IDLE_STATE;
  }

  newestRequest += 1;
  const thisRequest = newestRequest;
  readingLocale = request.locale;

  const savedSettings = await readSettings();
  const [voiceAndRate] = await Promise.all([
    chooseVoiceAndRate({
      text,
      locale: request.locale,
      settings: {
        voice: getAllowedVoice({
          requestedVoice: request.voice,
          pickedVoice: savedSettings.voice,
          source
        }),
        rate: request.rate ?? savedSettings.rate,
        isMatchingLanguage: request.isMatchingLanguage ?? savedSettings.isMatchingLanguage
      },
      source
    }),
    ensureOffscreen()
  ]);
  const isSuperseded = thisRequest !== newestRequest;
  if (isSuperseded) {
    return control(Command.GET_STATE);
  }

  return speechMessenger.sendMessage(SpeechMessage.PLAYER_SPEAK, {
    ...voiceAndRate,
    text,
    source
  });
}

// Nothing to control while the player is closed, and waking it just to answer would start it silent
export async function control(command: ControlCommand) {
  if (command === Command.STOP) {
    newestRequest += 1;
  }

  const isPlayerOpen = await hasOffscreen();
  return isPlayerOpen ? speechMessenger.sendMessage(SpeechMessage.PLAYER_CONTROL, command) : IDLE_STATE;
}

// A voice or a speed picked while something is reading belongs to that reading too, not only to the
// next one - the player carries it on from the word it has reached
export async function applySettingsToReading() {
  newestChange += 1;
  const thisChange = newestChange;
  const currentRequest = newestRequest;
  const { status, text, source } = await control(Command.GET_STATE);
  if (!isReadingStatus(status)) {
    return;
  }

  const settings = await readSettings();
  const voiceAndRate = await chooseVoiceAndRate({
    text,
    locale: readingLocale,
    settings,
    source
  });
  const isSuperseded = thisChange !== newestChange || currentRequest !== newestRequest;
  if (isSuperseded) {
    return;
  }

  await speechMessenger.sendMessage(SpeechMessage.PLAYER_RESPEAK, voiceAndRate);
}

import type { ControlCommand, SpeakRequest } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { Command, IDLE_STATE, isReadingStatus, type ReadingSource } from "@/lib/player/player-vocabulary";
import { readSettings, type Settings } from "@/lib/settings";
import { detectLanguage, findVoice, pickVoice } from "@/lib/voices/language";
import { getVoiceProvider } from "@/lib/voices/voice-provider";
import { loadProviderVoices } from "@/lib/voices/voices";

import { ensureOffscreen, hasOffscreen } from "./offscreen-document";

// What the current reading asked for, so a voice picked halfway through is chosen the way it was
// chosen the first time. Forgotten with the worker, which costs only the locale a page declared - the
// text's own writing system still speaks for itself
let readingLocale: string | undefined;
// Getting ready takes a moment - settings, the voice list, opening the player - and only the newest
// request may speak after it, a stop included
let newestRequest = 0;

// Without the voice list there is nothing to switch to, so the picked voice reads
async function chooseVoiceAndRate({
  text,
  locale,
  settings
}: {
  text: string;
  locale: string | undefined;
  settings: Settings;
}) {
  const language = (settings.isMatchingLanguage ? detectLanguage(text) : null) ?? locale;
  const isLanguageKnown = language !== undefined;
  const voices = await loadProviderVoices(getVoiceProvider(settings.voice)).catch(() => []);
  const voice = isLanguageKnown
    ? pickVoice({
        voices,
        locale: language,
        preferredVoice: settings.voice
      })
    : settings.voice;
  return {
    voice,
    serverVoice: findVoice({
      voices,
      shortName: voice
    })?.ServerId,
    rate: settings.rate
  };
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
        voice: request.voice ?? savedSettings.voice,
        rate: request.rate ?? savedSettings.rate,
        isMatchingLanguage: request.isMatchingLanguage ?? savedSettings.isMatchingLanguage
      }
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
  const { status, text } = await control(Command.GET_STATE);
  if (!isReadingStatus(status)) {
    return;
  }

  const settings = await readSettings();
  const voiceAndRate = await chooseVoiceAndRate({
    text,
    locale: readingLocale,
    settings
  });
  await speechMessenger.sendMessage(SpeechMessage.PLAYER_RESPEAK, voiceAndRate);
}

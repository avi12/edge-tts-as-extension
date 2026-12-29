import { controlCommandSchema, speakRequestSchema } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { speakingStateSchema } from "@/lib/player/player-state";
import { Command, IDLE_STATE, ReadingSource } from "@/lib/player/player-vocabulary";
import { readSettings, saveSettings, watchSettings } from "@/lib/settings";
import { voiceNameSchema } from "@/lib/speech-fields";
import { findVoice } from "@/lib/voices/language";
import { getVoiceProvider } from "@/lib/voices/voice-provider";
import { loadProviderVoices, loadVoices } from "@/lib/voices/voices";
import { z } from "@/lib/zod";

import { installHeaderRule, watchClaudeCookies } from "./header-rule";
import { applySettingsToReading, control, speak } from "./reading";
import { relayStateToFrame, rememberFrame } from "./reading-frame";

// Another extension asks in the shape the README documents, not in the messenger's envelope
const externalRequestSchema = z.discriminatedUnion("type", [
  speakRequestSchema.extend({ type: z.literal(Command.SPEAK) }),
  z.object({ type: controlCommandSchema })
]);

export default defineBackground(async () => {
  // A narrated page reaches these two through the bridge content script, so what it asks for is page data
  speechMessenger.onMessage(SpeechMessage.SPEAK, ({ data, sender }) => {
    rememberFrame(sender);
    const parsed = speakRequestSchema.safeParse(data);
    if (!parsed.success) {
      return IDLE_STATE;
    }

    return speak({
      request: parsed.data,
      // Only a page's request comes from a tab - the popup has none of its own
      source: sender.tab === undefined ? ReadingSource.POPUP : ReadingSource.PAGE
    });
  });
  speechMessenger.onMessage(SpeechMessage.CONTROL, ({ data, sender }) => {
    rememberFrame(sender);
    const parsed = controlCommandSchema.safeParse(data);
    return parsed.success ? control(parsed.data) : IDLE_STATE;
  });
  speechMessenger.onMessage(SpeechMessage.PLAYER_STATE, ({ data }) =>
    relayStateToFrame(speakingStateSchema.parse(data))
  );
  speechMessenger.onMessage(SpeechMessage.LIST_VOICES, async () => (await loadVoices()).voices);
  speechMessenger.onMessage(SpeechMessage.GET_VOICE, async () => (await readSettings()).voice);
  speechMessenger.onMessage(SpeechMessage.SET_VOICE, async ({ data }) => {
    const voice = voiceNameSchema.parse(data);
    const isKnownVoice = Boolean(
      findVoice({
        voices: await loadProviderVoices(getVoiceProvider(voice)),
        shortName: voice
      })
    );
    if (isKnownVoice) {
      await saveSettings({
        ...(await readSettings()),
        voice
      });
    }
  });

  browser.runtime.onMessageExternal.addListener((message, _sender, sendResponse) => {
    const parsed = externalRequestSchema.safeParse(message);
    if (!parsed.success) {
      return false;
    }

    const { type } = parsed.data;
    const answer =
      type === Command.SPEAK
        ? speak({
            request: parsed.data,
            source: ReadingSource.EXTENSION
          })
        : control(type);
    // Chrome keeps sendResponse alive only for a listener that returned true synchronously, so the
    // answer rides the promise instead of an await here - "return a literal true (not just a truthy
    // value) ... will keep the message channel open to the other end until sendResponse is called"
    // https://developer.chrome.com/docs/extensions/develop/concepts/messaging
    answer.then(sendResponse, () => sendResponse(IDLE_STATE));
    return true;
  });

  watchClaudeCookies();

  // Watched here rather than in the popup, because an external caller's reading answers to the same
  // stored voice, and because the popup is gone by the time a long reading is still going
  watchSettings(applySettingsToReading);

  // Every listener above is registered before this first await, or an event that woke the service
  // worker would arrive before it is listening - handlers must be "registered synchronously on initial
  // script execution, which enables Chrome to dispatch events to the service worker as soon as it starts"
  // https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/events
  await installHeaderRule();
});

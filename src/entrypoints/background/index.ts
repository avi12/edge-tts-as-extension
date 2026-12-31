import { bridgeSpeakRequestSchema, controlCommandSchema, speakRequestSchema } from "@/lib/player/message-schemas";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { speakingStateSchema } from "@/lib/player/player-state";
import { Command, IDLE_STATE, ReadingSource } from "@/lib/player/player-vocabulary";
import { readSettings, watchSettings } from "@/lib/settings";
import { voiceNameSchema } from "@/lib/speech-fields";
import { VoiceProvider } from "@/lib/voices/voice-provider";
import { z } from "@/lib/zod";

import { installHeaderRule, watchClaudeCookies } from "./header-rule";
import { isPageVoice, listPageVoices } from "./page-voices";
import { applySettingsToReading, changeReadingVoice, control, speak } from "./reading";
import { isReadingFrame, relayStateToFrame, rememberFrame } from "./reading-frame";
import { openSignIn, watchSignInTab } from "./sign-in-tab";

// Another extension asks in the shape the README documents, not in the messenger's envelope
const externalRequestSchema = z.discriminatedUnion("type", [
  speakRequestSchema.extend({ type: z.literal(Command.SPEAK) }),
  z.object({ type: controlCommandSchema })
]);

export default defineBackground(async () => {
  // A narrated page reaches these two through the bridge content script, so what it asks for is page data
  speechMessenger.onMessage(SpeechMessage.SPEAK, ({ data, sender }) => {
    rememberFrame(sender);
    const parsed = bridgeSpeakRequestSchema.safeParse(data);
    if (!parsed.success) {
      return IDLE_STATE;
    }

    const isOwnPage = sender.url?.startsWith(browser.runtime.getURL("/")) ?? false;
    return speak({
      request: parsed.data,
      pickedVoice: parsed.data.pickedVoice,
      // A page's request comes with the page's own address, which a missing tab would not tell: a page framed in a
      // side panel has none either
      source: isOwnPage ? ReadingSource.POPUP : ReadingSource.PAGE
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
  speechMessenger.onMessage(SpeechMessage.LIST_VOICES, listPageVoices);
  speechMessenger.onMessage(SpeechMessage.GET_VOICE, async () => (await readSettings()).voice);
  speechMessenger.onMessage(SpeechMessage.SET_VOICE, async ({ data, sender }) => {
    const voice = voiceNameSchema.parse(data);
    const isKnownVoice = await isPageVoice(voice);
    const isReadingChanged = isKnownVoice && isReadingFrame(sender);
    if (isReadingChanged) {
      await changeReadingVoice(voice);
    }

    return isKnownVoice;
  });

  speechMessenger.onMessage(SpeechMessage.OPEN_SIGN_IN, ({ data }) => openSignIn(z.enum(VoiceProvider).parse(data)));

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
  watchSignInTab();

  // Watched here rather than in the popup, because an external caller's reading answers to the same
  // stored voice, and because the popup is gone by the time a long reading is still going
  watchSettings(applySettingsToReading);

  // Every listener above is registered before this first await, or an event that woke the service
  // worker would arrive before it is listening - handlers must be "registered synchronously on initial
  // script execution, which enables Chrome to dispatch events to the service worker as soon as it starts"
  // https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/events
  await installHeaderRule();
});

import { storage } from "wxt/utils/storage";

import { NARRATED_SITES } from "@/lib/narration/narrated-sites";
import { NarrationMessage, narrationMessenger } from "@/lib/narration/narration-bridge";
import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import type { Settings } from "@/lib/settings";
import { StorageKey } from "@/lib/storage-key";
import { isVoiceChanged } from "@/lib/voices/voice-change";

const VOICE_LIST_KEYS = [
  StorageKey.VOICES,
  StorageKey.GOOGLE_VOICES,
  StorageKey.CLAUDE_VOICES,
  StorageKey.CHATGPT_VOICES
];

// Every runtime asks for the voices and the picked one again when it hears this, the ones in pages published long ago
// included. A page without a runtime never answers, so nothing can wait for it
function announce() {
  void narrationMessenger.sendMessage(NarrationMessage.EXTENSION_READY);
}

// Every site a narrated page lives on - the list is in lib/narration/narrated-sites.ts. This script carries a
// page's requests to the background and the player's state back, and validates neither: the
// background zod-checks what a page asks for, which keeps zod out of every artifact frame
//
// allFrames because a published artifact renders in a child frame, and the key "defaults to false,
// meaning that only the top frame is matched"
// https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts#frames
export default defineContentScript({
  matches: NARRATED_SITES,
  allFrames: true,
  main() {
    // The listener's pick in this page, over the popup's until that one changes
    let pickedVoice: string | undefined;
    let popupChanges = 0;

    narrationMessenger.onMessage(NarrationMessage.IS_EXTENSION_READY, () => true);
    narrationMessenger.onMessage(NarrationMessage.SPEAK, async ({ data }) => {
      await speechMessenger.sendMessage(SpeechMessage.SPEAK, {
        ...data,
        pickedVoice
      });
    });
    narrationMessenger.onMessage(NarrationMessage.CONTROL, async ({ data }) => {
      await speechMessenger.sendMessage(SpeechMessage.CONTROL, data);
    });
    narrationMessenger.onMessage(NarrationMessage.LIST_VOICES, () =>
      speechMessenger.sendMessage(SpeechMessage.LIST_VOICES)
    );
    narrationMessenger.onMessage(
      NarrationMessage.GET_VOICE,
      async () => pickedVoice ?? speechMessenger.sendMessage(SpeechMessage.GET_VOICE)
    );
    // One of ChatGPT's voices changes the listener's account, so only their own click picks: a page's script can send
    // this too, but "transient activation" cannot be faked
    // https://developer.mozilla.org/en-US/docs/Web/API/UserActivation/isActive
    narrationMessenger.onMessage(NarrationMessage.SET_VOICE, async ({ data }) => {
      if (!navigator.userActivation.isActive) {
        return;
      }

      const changesBefore = popupChanges;
      const isAccepted = await speechMessenger.sendMessage(SpeechMessage.SET_VOICE, data);
      const isNewest = changesBefore === popupChanges;
      if (isAccepted && isNewest) {
        pickedVoice = data;
      }
    });
    // The page answers only while its runtime listens, and a page without one never answers at all -
    // waiting here would stall the background behind a frame that can never reply
    speechMessenger.onMessage(SpeechMessage.PLAYER_STATE, ({ data }) => {
      void narrationMessenger.sendMessage(NarrationMessage.PLAYER_STATE, data);
    });

    // The background learns where to send the player's state from the request itself, so there is
    // nothing to register here
    storage.watch<Partial<Settings>>(StorageKey.SETTINGS, (settings, oldSettings) => {
      const isPopupVoiceChanged = isVoiceChanged({
        settings,
        oldSettings
      });
      if (isPopupVoiceChanged) {
        popupChanges += 1;
        pickedVoice = undefined;
        announce();
      }
    });
    for (const key of VOICE_LIST_KEYS) {
      storage.watch(key, announce);
    }

    announce();
  }
});

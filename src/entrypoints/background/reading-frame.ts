import type { SendMessageOptions } from "@webext-core/messaging";
import type { Browser } from "wxt/browser";

import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import type { SpeakingState } from "@/lib/player/player-state";
import { z } from "@/lib/zod";
import { createGuard } from "@/lib/zod-guard";

// The popup and other extensions have no tab of their own, and hear the player over the runtime anyway
const isFrameSender = createGuard(
  z.object({
    tab: z.object({ id: z.int() }),
    frameId: z.int().nonnegative()
  })
);

// Only one reading plays at a time, so the player's state goes to the frame that asked for it last.
// It is re-learnt from every request, because a service worker that idles out forgets it: Chrome
// terminates one "after 30 seconds of inactivity", and "any global variables you set will be lost"
// https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle#idle-shutdown
let readingFrame: SendMessageOptions | null = null;

export function rememberFrame(sender: Browser.runtime.MessageSender) {
  if (!isFrameSender(sender)) {
    return;
  }

  readingFrame = {
    tabId: sender.tab.id,
    frameId: sender.frameId
  };
}

// A worker that forgot the frame takes the asker for it: a page only changes a reading it shows
export function isReadingFrame({ tab, frameId }: Browser.runtime.MessageSender) {
  return readingFrame === null || (readingFrame.tabId === tab?.id && readingFrame.frameId === frameId);
}

export async function relayStateToFrame(state: SpeakingState) {
  if (readingFrame === null) {
    return;
  }

  await speechMessenger.sendMessage(SpeechMessage.PLAYER_STATE, state, readingFrame);
}

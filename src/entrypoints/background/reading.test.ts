import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

import { SpeechMessage, speechMessenger } from "@/lib/player/messages";
import { Command, IDLE_STATE, ReadingSource } from "@/lib/player/player-vocabulary";

import { ensureOffscreen } from "./offscreen-document";
import { control, speak } from "./reading";

vi.mock("./offscreen-document", () => ({
  ensureOffscreen: vi.fn(),
  hasOffscreen: async () => true
}));

function speakText(text: string) {
  return speak({
    request: {
      text
    },
    source: ReadingSource.PAGE
  });
}

describe("a reading that is still being prepared", () => {
  let playerOpening = Promise.withResolvers<void>();
  let spokenTexts: string[] = [];

  beforeEach(() => {
    fakeBrowser.reset();
    playerOpening = Promise.withResolvers();
    vi.mocked(ensureOffscreen).mockReturnValue(playerOpening.promise);
    spokenTexts = [];
    speechMessenger.removeAllListeners();
    speechMessenger.onMessage(SpeechMessage.PLAYER_CONTROL, () => IDLE_STATE);
    speechMessenger.onMessage(SpeechMessage.PLAYER_SPEAK, ({ data }) => {
      spokenTexts.push(data.text);
      return IDLE_STATE;
    });
  });

  it("is spoken once the player is open", async () => {
    const reading = speakText("Hello");
    playerOpening.resolve();
    await reading;
    expect(spokenTexts).toEqual(["Hello"]);
  });

  it("is dropped by a stop", async () => {
    const reading = speakText("Hello");
    await control(Command.STOP);
    playerOpening.resolve();
    await reading;
    expect(spokenTexts).toEqual([]);
  });

  it("is dropped by a newer reading", async () => {
    const readings = [speakText("Old"), speakText("New")];
    playerOpening.resolve();
    await Promise.all(readings);
    expect(spokenTexts).toEqual(["New"]);
  });
});

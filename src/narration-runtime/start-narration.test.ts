import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import type * as narrationBridge from "@/lib/narration/narration-bridge";
import { NarrationMessage } from "@/lib/narration/narration-bridge";
import type { NarrationClip } from "@/lib/narration/narration-clip";
import type { HostRecording } from "@/lib/narration/narration-host";
import type { SpeakingState } from "@/lib/player/player-state";
import { PlayerStatus } from "@/lib/player/player-vocabulary";
import { createTourPanel } from "@/narration-runtime/ui/shadow-hosts";
import { PanelAction } from "@/narration-runtime/ui/ui-vocabulary";

import { createNarratedCards } from "./narrated-card";
import { startNarration } from "./start-narration";

const EMBEDDED_VOICE = "en-US-AriaNeural";
const PICKED_VOICE = "en-US-EmmaMultilingualNeural";
const LAST_WORD_START = 6;
const AUDIO_REPORT_MS = 20;
const RECORDING: HostRecording = {
  audio: "data:audio/mpeg;base64,recorded",
  duration: 2,
  words: [
    [0, 0, 5],
    [1, LAST_WORD_START, 4]
  ]
};

const bridge = vi.hoisted(() => ({
  handlers: new Map<string, () => void>(),
  sent: new Array<string>(),
  // What the extension answers. Anything else is never answered, as on a page without it
  answers: new Map<string, () => unknown>()
}));

vi.mock("@/lib/narration/narration-bridge", async importOriginal => ({
  ...(await importOriginal<typeof narrationBridge>()),
  narrationMessenger: {
    onMessage: (key: string, handler: () => void) => bridge.handlers.set(key, handler),
    async sendMessage(key: string) {
      bridge.sent.push(key);
      const answer = bridge.answers.get(key);
      return answer ? answer() : new Promise(() => {});
    }
  }
}));
vi.mock("@/narration-runtime/ui/shadow-hosts", () => ({ createTourPanel: vi.fn() }));
vi.mock("./narrated-card", () => ({
  createNarratedCards: vi.fn(({ clips }: { clips: NarrationClip[] }) =>
    clips.map((clip, iCard) => ({
      iCard,
      clip,
      overlay: {
        setStatus() {}
      }
    }))
  ),
  markCues() {},
  presentCard() {},
  releaseCard() {}
}));

// Reports a pause and a seek a moment after they happen, and forgets what it had left to report once it
// loads something else, as a browser's audio element does
class FakeAudio extends EventTarget {
  #loads = 0;
  #isPaused = true;
  #source = "";
  #seconds = 0;

  #fireSoon(event: string) {
    const load = this.#loads;
    setTimeout(() => {
      if (load === this.#loads) {
        this.dispatchEvent(new Event(event));
      }
    });
  }

  get src() {
    return this.#source;
  }

  set src(source) {
    this.#source = source;
    this.#loads += 1;
    this.#isPaused = true;
  }

  get currentTime() {
    return this.#seconds;
  }

  set currentTime(seconds) {
    this.#seconds = seconds;
    this.#fireSoon("seeked");
  }

  async play() {
    this.#isPaused = false;
    this.#fireSoon("playing");
  }

  pause() {
    if (!this.#isPaused) {
      this.#isPaused = true;
      this.#fireSoon("pause");
    }
  }
}

function announceExtension() {
  bridge.handlers.get(NarrationMessage.EXTENSION_READY)?.();
}

// Every event the fake audio still has to fire comes before this settles
async function letAudioReport() {
  await new Promise(resolve => setTimeout(resolve, AUDIO_REPORT_MS));
}

function createClip({ text, ...overrides }: Partial<NarrationClip> & Pick<NarrationClip, "text">) {
  const clip: NarrationClip = {
    audio: `data:audio/mpeg;base64,${text}`,
    voice: EMBEDDED_VOICE,
    locale: "en-US",
    pinnedVoice: null,
    declaredLanguage: null,
    duration: 2,
    text,
    words: RECORDING.words,
    cues: [],
    ...overrides
  };
  return clip;
}

function createVoice(shortName: string) {
  return {
    ShortName: shortName,
    FriendlyName: shortName,
    Locale: "en-US",
    LocaleName: "English (United States)",
    Gender: VoiceGender.FEMALE
  };
}

async function openPage(clips = [createClip({ text: "First card" }), createClip({ text: "Other card" })]) {
  const states: (SpeakingState | null)[] = [];
  let shownVoices: Voice[] = [];
  vi.mocked(createTourPanel).mockReturnValue({
    render({ state, voices }: { state: SpeakingState | null; voices: Voice[] }) {
      states.push(state);
      shownVoices = voices;
    }
  });
  startNarration({ clips });
  const controls = vi.mocked(createTourPanel).mock.lastCall?.[0];
  const cards = vi.mocked(createNarratedCards).mock.lastCall?.[0];
  if (!controls || !cards) {
    throw new Error("The page made no panel or no cards");
  }

  function getState() {
    return states.at(-1) ?? null;
  }

  function getStatuses() {
    return states.map(state => state?.status);
  }

  // Long enough for a host to list its voices
  await letAudioReport();
  // Not awaited where they are used: each settles once its recording is made, which these tests hold back
  const actions: Promise<void>[] = [];
  return {
    press: (action: PanelAction) => actions.push(controls.onAction(action)),
    playCard: (iCard: number) => actions.push(cards.onPlay(iCard)),
    pickVoice: (voice: string) => actions.push(controls.onVoice(voice)),
    seek: controls.onSeek,
    getState,
    getStatuses,
    getVoices: () => shownVoices,
    waitForStatus: (status: PlayerStatus) => vi.waitFor(() => expect(getState()?.status).toBe(status))
  };
}

beforeEach(() => {
  bridge.sent.length = 0;
  bridge.answers.clear();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a page that records in the listener's voice", () => {
  let recordings: PromiseWithResolvers<HostRecording>[] = [];

  beforeEach(() => {
    recordings = [];
    vi.stubGlobal("narrationHost", {
      listVoices: async () => [createVoice(EMBEDDED_VOICE), createVoice(PICKED_VOICE)],
      getVoice: async () => EMBEDDED_VOICE,
      async setVoice() {},
      record() {
        const recording = Promise.withResolvers<HostRecording>();
        recordings.push(recording);
        return recording.promise;
      }
    });
  });

  async function readLastWord() {
    const page = await openPage();
    page.press(PanelAction.TOUR);
    await page.waitForStatus(PlayerStatus.PLAYING);
    await page.seek(LAST_WORD_START);
    await vi.waitFor(() => expect(page.getState()?.word?.start).toBe(LAST_WORD_START));
    return page;
  }

  it("starts the next card before its first word, not on the last card's", async () => {
    const page = await readLastWord();
    page.pickVoice(PICKED_VOICE);
    await vi.waitFor(() => expect(recordings).toHaveLength(1));
    page.press(PanelAction.NEXT);
    await vi.waitFor(() => expect(recordings).toHaveLength(2));
    expect(page.getState()).toMatchObject({
      text: "Other card",
      word: null
    });
  });

  it("stays on loading while the new voice is recorded, then carries on from the same word", async () => {
    const page = await readLastWord();
    const pickedAt = page.getStatuses().length;
    page.pickVoice(PICKED_VOICE);
    await vi.waitFor(() => expect(recordings).toHaveLength(1));
    await letAudioReport();
    expect(new Set(page.getStatuses().slice(pickedAt))).toEqual(new Set([PlayerStatus.PLAYING, PlayerStatus.LOADING]));
    expect(page.getState()?.status).toBe(PlayerStatus.LOADING);

    recordings[0]?.resolve(RECORDING);
    await page.waitForStatus(PlayerStatus.PLAYING);
    expect(page.getState()).toMatchObject({
      voice: PICKED_VOICE,
      word: {
        start: LAST_WORD_START
      }
    });
  });

  it("stays paused through several picks", async () => {
    const page = await readLastWord();
    page.press(PanelAction.PAUSE);
    await page.waitForStatus(PlayerStatus.PAUSED);
    page.pickVoice(PICKED_VOICE);
    await vi.waitFor(() => expect(recordings).toHaveLength(1));
    page.pickVoice(EMBEDDED_VOICE);
    await letAudioReport();
    expect(page.getState()).toMatchObject({
      status: PlayerStatus.PAUSED,
      voice: EMBEDDED_VOICE,
      word: {
        start: LAST_WORD_START
      }
    });
  });
});

describe("a page with the extension installed", () => {
  it("offers its voices when it arrives after the page", async () => {
    const page = await openPage();
    expect(page.getVoices()).toEqual([]);
    bridge.answers.set(NarrationMessage.LIST_VOICES, () => [createVoice(EMBEDDED_VOICE)]);
    bridge.answers.set(NarrationMessage.GET_VOICE, () => EMBEDDED_VOICE);
    announceExtension();
    await letAudioReport();
    expect(page.getVoices()).toEqual([createVoice(EMBEDDED_VOICE)]);
  });

  it("stays silent when stopped right after a play", async () => {
    const page = await openPage();
    announceExtension();
    page.press(PanelAction.TOUR);
    page.press(PanelAction.STOP);
    await letAudioReport();
    expect(bridge.sent).not.toContain(NarrationMessage.SPEAK);
    expect(page.getState()).toBeNull();
  });
});

describe("a page whose extension was updated under it", () => {
  beforeEach(() => {
    bridge.answers.set(NarrationMessage.SPEAK, () => {
      throw new Error("Extension context invalidated.");
    });
  });

  it("plays the card's own recording", async () => {
    const page = await openPage();
    announceExtension();
    page.press(PanelAction.TOUR);
    await page.waitForStatus(PlayerStatus.PLAYING);
    expect(page.getState()?.voice).toBe(EMBEDDED_VOICE);
  });

  it("says what to do about a card with no recording", async () => {
    const page = await openPage([
      createClip({
        text: "First card",
        audio: ""
      })
    ]);
    announceExtension();
    page.press(PanelAction.TOUR);
    await page.waitForStatus(PlayerStatus.ERROR);
    expect(page.getState()?.error).toContain("reload the page");
  });
});

describe("a page without the extension", () => {
  it("says why a card with no recording can't speak, and still plays the next one", async () => {
    const page = await openPage([
      createClip({
        text: "First card",
        audio: ""
      }),
      createClip({ text: "Other card" })
    ]);
    page.press(PanelAction.TOUR);
    await page.waitForStatus(PlayerStatus.ERROR);
    expect(page.getState()?.error).toContain("extension");

    page.playCard(1);
    await page.waitForStatus(PlayerStatus.PLAYING);
    expect(page.getState()?.text).toBe("Other card");
  });
});

import type { SpeakingState } from "./player-state";

// Zod-free, so the narration runtime embedded in pages speaks the player's vocabulary too

// The strings are ours, but they are also the external API the README publishes for other extensions
// (chrome.runtime.sendMessage with { type: "speak" | "pause" | "resume" | "stop" | "get-state" }),
// so renaming one breaks a caller we do not ship
export enum Command {
  SPEAK = "speak",
  STOP = "stop",
  PAUSE = "pause",
  RESUME = "resume",
  GET_STATE = "get-state"
}

// Our own vocabulary for what a reading is doing, not the media element's readyState or network state:
// only the offscreen player sees those, and Loading covers waiting for the first bytes off the socket
export enum PlayerStatus {
  IDLE = "idle",
  LOADING = "loading",
  PLAYING = "playing",
  PAUSED = "paused",
  FINISHED = "finished",
  ERROR = "error"
}

// Who asked for the reading, so a listener only ever sees their own: the popup keeps showing the text
// you typed while a page reads, and the background knows whose reading a settings change belongs to
export enum ReadingSource {
  POPUP = "popup",
  PAGE = "page",
  EXTENSION = "extension"
}

// Ours: the three statuses that mean a reading is in flight, so the popup and the narration runtime
// treat them alike instead of each listing them
const READING_STATUSES: ReadonlySet<PlayerStatus> = new Set([
  PlayerStatus.LOADING,
  PlayerStatus.PLAYING,
  PlayerStatus.PAUSED
]);

export function isReadingStatus(status: PlayerStatus) {
  return READING_STATUSES.has(status);
}

// Ours: the state a player starts in and returns to, and the answer every caller gets when there is
// nothing to say - so no reader has to handle a missing state
export const IDLE_STATE: SpeakingState = {
  status: PlayerStatus.IDLE,
  text: "",
  word: null,
  error: null,
  voice: null,
  source: null
};

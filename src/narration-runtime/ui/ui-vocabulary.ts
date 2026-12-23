// Ours: the names the components, the style sheets and shadow-hosts.ts know each other by. Svelte markup spells an
// attribute's name out, so a data attribute here is also written as is in the component that carries it
export enum UiAttribute {
  // page.css places and themes both hosts by this one
  HOST = "data-narration-host",
  STATUS = "data-status",
  // Private to the panel's shadow tree - not part of the contract pages author against
  WORD_START = "data-start",
  SPOKEN_WORD = "data-spoken"
}

// What the tour panel's buttons ask for
export enum PanelAction {
  TOUR = "tour",
  PREVIOUS = "previous",
  BACK = "back",
  PAUSE = "pause",
  RESUME = "resume",
  NEXT = "next",
  STOP = "stop"
}

export enum ElementId {
  PLAY_HINT = "hint-play",
  VOICE_TIP = "voice-tip",
  VOICE_LIST = "voice-list"
}

// Ours, drawn by hand on the 24 unit grid icon sets use, which is the view box Icon.svelte gives them
export enum IconPath {
  SPEAKER = "M4 9h4l5-4v14l-5-4H4zM16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12",
  PLAY = "M8 5v14l11-7z",
  PAUSE = "M7 5h4v14H7zM13 5h4v14h-4z"
}

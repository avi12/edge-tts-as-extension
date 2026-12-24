// The contract between narrated artifact pages, the narrate CLI and the embedded runtime -
// documented for page authors in README.md ("Narrated artifacts")

import type { WordBoundary } from "@/lib/edge-tts/protocol";
import { sanitizeText } from "@/lib/edge-tts/ssml";
import { detectLanguage } from "@/lib/voices/language";

import type { CueTiming, WordTiming } from "./narration-clip";
import { createWordLocator, findWordTime } from "./words";

export enum NarrationAttribute {
  SCRIPT = "data-narrate",
  TITLE = "data-narrate-title",
  VOICE = "data-narrate-voice",
  NARRATING = "data-narrating",
  CUED = "data-cued",
  CUE = "data-cue",
  CUE_REACHED = "data-cue-reached"
}

export const LANGUAGE_ATTRIBUTE = "lang";

// A card declares a language only where it says so itself: the writing system of its script, or a lang
// attribute that is not simply the page's own. A card that declares nothing is read by the voice the
// listener picked, whatever language that voice speaks
export function getDeclaredLanguage({
  text,
  cardLanguage,
  rootLanguage
}: {
  text: string;
  cardLanguage: string | null;
  rootLanguage: string | null;
}) {
  const isPageLanguage = cardLanguage === rootLanguage;
  return detectLanguage(text) ?? (isPageLanguage ? null : cardLanguage);
}

// Both names are the contract's own, promised to page authors in README.md
export const NARRATION_DATA_ID = "narration-data";
export const NARRATION_CUE_EVENT = "narration:cue";

// The contract's marker syntax: [[name]] right before the words that introduce a part, names limited to
// letters, digits, underscore and hyphen
const CUE_MARKER = /\[\[([\w-]+)\]\]/g;
// A script is written for the eye in an attribute, so every run of whitespace speaks as one space - and a
// cue's position has to count what is spoken, not what was typed
const WHITESPACE_RUN = /\s+/g;
const SPACE = " ";

interface Cue {
  name: string;
  start: number;
}

function appendSpokenPart({ spoken, part }: { spoken: string; part: string }) {
  const normalized = part.replace(WHITESPACE_RUN, SPACE);
  const isRedundantSpace = normalized.startsWith(SPACE) && (spoken === "" || spoken.endsWith(SPACE));
  return spoken + (isRedundantSpace ? normalized.slice(1) : normalized);
}

export function parseNarrationScript(script: string) {
  const cues: Cue[] = [];
  let spoken = "";
  let iPartStart = 0;
  for (const match of script.matchAll(CUE_MARKER)) {
    spoken = appendSpokenPart({
      spoken,
      part: script.slice(iPartStart, match.index)
    });
    cues.push({
      name: match[1] ?? "",
      start: spoken.length
    });
    iPartStart = match.index + match[0].length;
  }

  spoken = appendSpokenPart({
    spoken,
    part: script.slice(iPartStart)
  });
  return {
    text: spoken.trimEnd(),
    cues
  };
}

// Boundary times reach here as 100-nanosecond ticks turned into seconds, with far more digits than the
// embedded JSON needs - rounding to the millisecond is ours, and still finer than any spoken word
const TIMING_PRECISION = 1000;

function roundTime(seconds: number) {
  return Math.round(seconds * TIMING_PRECISION) / TIMING_PRECISION;
}

// For a service that sends no word marks: each word is placed by how far into the text it starts, as if
// every letter took the same time. Close enough for a cue to fire in its place, never for highlighting
export function estimateWordBoundaries({ text, duration }: { text: string; duration: number }) {
  return [...text.matchAll(/\S+/g)].map(({ 0: word, index }) => ({
    text: word,
    time: (duration * index) / text.length
  }));
}

export function timeNarration({
  text,
  cues,
  boundaries,
  duration
}: {
  text: string;
  cues: Cue[];
  boundaries: WordBoundary[];
  duration: number;
}) {
  // Boundaries spell words as they were sent, with straightened quotes - same length, so indexes carry over
  const locateWord = createWordLocator({ text: sanitizeText(text) });
  const words: WordTiming[] = [];
  for (const boundary of boundaries) {
    const iWord = locateWord(boundary.text);
    if (iWord !== null) {
      words.push([roundTime(boundary.time), iWord, boundary.text.length]);
    }
  }

  const cueTimes: CueTiming[] = [];
  for (const cue of cues) {
    const time = findWordTime({
      words,
      start: cue.start
    });
    cueTimes.push([cue.name, time ?? roundTime(duration), cue.start]);
  }

  return {
    words,
    cues: cueTimes
  };
}

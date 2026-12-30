// How long a character takes to say, next to a letter of an alphabet. Ours, by ear and by measurement
const CHARACTER_WEIGHTS = [
  [/\p{Nd}/u, 4],
  [/\p{Script=Han}/u, 3],
  [/[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}]/u, 2],
  [/\p{M}/u, 0]
] as const;
const LETTER_WEIGHT = 1;
// Even a short word takes a while
const WORD_WEIGHT = 1;
// Read letter by letter
const ABBREVIATION = /^\p{Lu}{2,5}$/u;
const ABBREVIATION_LETTER_WEIGHT = 3;

const SENTENCE_END = /[.!?…\n。！？।؟]/u;
const CLAUSE_END = /[,;:()"“”،؛、，；：]|\s\p{Pd}\s|[\u2013\u2014]/u;

export enum BreakKind {
  SENTENCE = "sentence",
  CLAUSE = "clause"
}

interface SpokenWord {
  start: number;
  length: number;
  // What the words before it weigh together
  weightBefore: number;
}

// A place between two words where a voice is likely to pause
export interface TextBreak {
  kind: BreakKind;
  weightBefore: number;
}

function weighWord(word: string) {
  if (ABBREVIATION.test(word)) {
    return WORD_WEIGHT + word.length * ABBREVIATION_LETTER_WEIGHT;
  }

  let weight = WORD_WEIGHT;
  for (const character of word) {
    weight += CHARACTER_WEIGHTS.find(([pattern]) => pattern.test(character))?.[1] ?? LETTER_WEIGHT;
  }
  return weight;
}

function getBreakKind(between: string) {
  if (SENTENCE_END.test(between)) {
    return BreakKind.SENTENCE;
  }

  return CLAUSE_END.test(between) ? BreakKind.CLAUSE : null;
}

export function readSpokenText(text: string) {
  const words: SpokenWord[] = [];
  const breaks: TextBreak[] = [];
  let weight = 0;
  let iPreviousEnd = 0;
  // Finds the words of a language that writes no spaces too
  for (const { segment, index, isWordLike } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) {
    if (!isWordLike) {
      continue;
    }

    const kind = words.length > 0 ? getBreakKind(text.slice(iPreviousEnd, index)) : null;
    if (kind) {
      breaks.push({
        kind,
        weightBefore: weight
      });
    }

    words.push({
      start: index,
      length: segment.length,
      weightBefore: weight
    });
    weight += weighWord(segment);
    iPreviousEnd = index + segment.length;
  }

  return {
    words,
    breaks,
    weight
  };
}

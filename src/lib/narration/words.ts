import type { WordTiming } from "./narration-clip";

// Word boundaries name the spoken word but not where it sits in the text, so each is found
// after the previous one
export function createWordLocator({ text, iStart = 0 }: { text: string; iStart?: number }) {
  let iCursor = iStart;
  return (word: string) => {
    const iWord = text.indexOf(word, iCursor);
    if (iWord < 0) {
      return null;
    }

    iCursor = iWord + word.length;
    return iWord;
  };
}

// A text position, a cue's for one, is heard with the first word at or after it
export function findWordTime({ words, start }: { words: WordTiming[]; start: number }) {
  return words.find(([, wordStart]) => wordStart >= start)?.[0];
}

export function findSpokenWord({ words, seconds }: { words: WordTiming[]; seconds: number }) {
  const spokenWord = words.findLast(([time]) => time <= seconds);
  if (!spokenWord) {
    return null;
  }

  const [, start, length] = spokenWord;
  return {
    start,
    length
  };
}

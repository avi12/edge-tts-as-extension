interface TextRange {
  start: number;
  end: number;
}

const wordSegmenter = new Intl.Segmenter(undefined, {
  granularity: "word"
});

// What stands around a word and is never said itself, unlike "&" or "%"
const SILENT_PATTERN = /^[\s\p{Quotation_Mark}\p{Terminal_Punctuation}\p{Ps}\p{Pe}]+$/u;

function listWords(text: string) {
  const words: TextRange[] = [];
  for (const { segment, index, isWordLike } of wordSegmenter.segment(text)) {
    if (isWordLike) {
      words.push({
        start: index,
        end: index + segment.length
      });
    }
  }
  return words;
}

// Google's marks are not always on the word being said (research/gemini.md). This gives the range that is, or null
// when nothing new is said
export function createSpokenWordFinder(text: string) {
  const words = listWords(text);
  let iSpokenEnd = 0;

  function findRange({ start, end }: TextRange) {
    const markedWords = words.filter(word => word.start >= iSpokenEnd && word.start < end && start < word.end);
    const [firstWord] = markedWords;
    const lastWord = markedWords.at(-1);
    // After a backtick each mark is one character late. One that starts right on a word is not: Chinese words are
    // marked character by character
    const isLate = markedWords.some(word => word.start < start || (start < word.start && end < word.end));
    if (isLate && firstWord && lastWord) {
      return {
        start: firstWord.start,
        end: lastWord.end
      };
    }

    const isEndMissing = end <= start;
    if (isEndMissing) {
      return words.find(word => word.start === start);
    }

    const isSpoken = !SILENT_PATTERN.test(text.slice(start, end));
    if (isSpoken) {
      return {
        start,
        end
      };
    }

    // The quote that opens a sentence is marked instead of its first word
    const isAfterWord = words.some(word => word.end === start);
    return isAfterWord ? undefined : words.find(word => word.start === end);
  }

  return (mark: TextRange) => {
    const range = findRange(mark);
    if (!range || range.start < iSpokenEnd) {
      return null;
    }

    iSpokenEnd = range.end;
    return range;
  };
}

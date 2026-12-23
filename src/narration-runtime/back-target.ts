// Ours: narration scripts are plain spoken prose, so a full stop, bang or question mark plus whitespace
// is as much sentence splitting as the back button needs
const SENTENCE_START = /(?:^|[.!?]\s+)(?=\S)/g;
// Back from the first few characters of a sentence goes to the previous one, like a music player's back
// button - the count is tuned by hand
const BACK_GRACE_CHARACTERS = 12;

export function findBackTarget({ text, spokenStart }: { text: string; spokenStart: number }) {
  const sentenceStarts = Array.from(text.matchAll(SENTENCE_START), match => match.index + match[0].length);
  return sentenceStarts.findLast(start => start <= spokenStart - BACK_GRACE_CHARACTERS) ?? 0;
}

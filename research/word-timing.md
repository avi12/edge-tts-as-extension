# Highlighting without word timings

Microsoft and Google say when each word is spoken. Claude and ChatGPT only send sound, so for them the extension
estimates it from that sound alone, with no call to anybody (`src/lib/word-timing/`):

1. The audio received so far is decoded, and its pauses found: 0.12 seconds or more far below the loud parts
2. The pauses are matched to the punctuation, in order, by the cheapest way through both. A stretch of speech that is
   too long or short for its text costs, and so does a sentence end without a pause or a long pause without one
3. Between two matches, the words are spread by how long they take to say: by letters, a digit or a Chinese character
   counting for several

It runs again each time there is 30% more audio, or as soon as playback comes within 2 seconds of the end of what was
timed, and once more when a request's audio is complete. Until then the pace of the voice is unknown, so several are
tried, and the cheapest is kept.

## How close it comes (2026-12-29)

Measured once on seven recordings of Microsoft's voices, which come with the real times: about a minute each in
English, half in the others. The seconds between a word's real start and the estimated one:

| Voice | Median | 9 in 10 within | Worst | By letter count alone, median |
| --- | --- | --- | --- | --- |
| Aria (en-US) | 0.07 | 0.21 | 0.36 | 0.33 |
| Ava (en-US) | 0.07 | 0.21 | 0.37 | 0.53 |
| Andrew (en-US) | 0.08 | 0.23 | 0.47 | 0.63 |
| Ryan (en-GB) | 0.07 | 0.19 | 0.52 | 0.37 |
| Hila (he-IL) | 0.09 | 0.17 | 0.26 | 0.34 |
| Denise (fr-FR) | 0.04 | 0.14 | 0.24 | 0.55 |
| Xiaoxiao (zh-CN) | 0.06 | 0.23 | 0.31 | 0.10 |

With a third of the audio it is as close. With the first few seconds alone it was up to 1.5 seconds off, which the
next estimate puts right.

Claude's and ChatGPT's own voices have no real times to compare with, and were not measured here.

## Measured by Code Walkthrough (2026-12-29)

Reported by the ide-code-walkthrough session, which uses the same method and constants, not run here:

- Six other Microsoft recordings, about 30 seconds each: median 0.09 to 0.13 seconds, 9 in 10 within 0.19 to 0.29. By
  letter count alone the median was 0.27 to 0.64
- Four recordings of Claude and two of ChatGPT: each of the 30 sentence ends was matched to a real pause
- Google's own times are no measure to tune by: one voice's put a sentence start at 13.61 seconds, where the sound is
  silent from 13.42 to 14.14

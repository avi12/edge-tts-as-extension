// Word timings for a service that sends none: the pauses heard in its audio are matched to the punctuation of the text,
// and the words between two of them are spread by how long they take to say. How close that comes is in
// research/word-timing.md

import type { WordTiming } from "@/lib/narration/narration-clip";

import type { SpeechTimeline } from "./speech-timeline";
import { BreakKind, readSpokenText, type TextBreak } from "./spoken-text";

// How far a stretch of speech strays from the length its text suggests: the variance, in seconds, for each second
const LENGTH_VARIANCE = 0.03;
// What it costs to believe that a voice ran through a break, or paused where the text has none
const MISSED_BREAK_COSTS = {
  [BreakKind.SENTENCE]: 5,
  [BreakKind.CLAUSE]: 0.7
};
const STRAY_PAUSE_COST_PER_SECOND = 10;
const MAX_STRAY_PAUSE_COST = 6;
// How many breaks and pauses in a row may go unmatched
const MAX_SKIPPED = 8;

// Seconds for a letter. Until all the audio is there its own speed is unknown, so the likely ones are tried
const TYPICAL_PACE = 0.06;
// How far, as a logarithm, a pace strays from the typical one
const PACE_VARIANCE = 0.05;
const PACE_FACTORS = [0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8];

// A place in the text and the moment in the speech where it is said
interface Anchor {
  weight: number;
  spoken: number;
}

interface Match extends Anchor {
  cost: number;
  previous: Match | null;
}

function getPaceCost(pace: number) {
  return Math.log(pace / TYPICAL_PACE) ** 2 / (2 * PACE_VARIANCE);
}

function sum(numbers: number[]) {
  let total = 0;
  for (const number of numbers) {
    total += number;
  }
  return total;
}

function getLengthCost({ from, to, pace }: { from: Anchor; to: Anchor; pace: number }) {
  const expected = (to.weight - from.weight) * pace;
  const difference = to.spoken - from.spoken - expected;
  return difference ** 2 / (2 * LENGTH_VARIANCE * Math.max(expected, LENGTH_VARIANCE));
}

// The cheapest way through the breaks and the pauses, both in order
function matchPauses({
  breaks,
  timeline: { pauses, spokenSeconds },
  weight,
  pace,
  isComplete
}: {
  breaks: TextBreak[];
  timeline: SpeechTimeline;
  weight: number;
  pace: number;
  isComplete: boolean;
}) {
  const breakCosts = breaks.map(({ kind }) => MISSED_BREAK_COSTS[kind]);
  const pauseCosts = pauses.map(({ duration }) =>
    Math.min(duration * STRAY_PAUSE_COST_PER_SECOND, MAX_STRAY_PAUSE_COST)
  );
  const start: Match = {
    weight: 0,
    spoken: 0,
    cost: 0,
    previous: null
  };
  // By break, then by pause, each counted from 1: 0 is the start
  const matches: (Match | undefined)[][] = [[start]];

  function findCheapest({ iBreak, iPause, anchor }: { iBreak: number; iPause: number; anchor: Anchor }) {
    let cheapest: Match | undefined;
    for (let i = iBreak - 1; i >= Math.max(iBreak - 1 - MAX_SKIPPED, 0); i -= 1) {
      const missedCost = sum(breakCosts.slice(i, iBreak - 1));
      for (let j = iPause - 1; j >= Math.max(iPause - 1 - MAX_SKIPPED, 0); j -= 1) {
        const previous = matches[i]?.[j];
        if (!previous) {
          continue;
        }

        const lengthCost = getLengthCost({
          from: previous,
          to: anchor,
          pace
        });
        const cost = previous.cost + missedCost + sum(pauseCosts.slice(j, iPause - 1)) + lengthCost;
        if (!cheapest || cost < cheapest.cost) {
          cheapest = {
            ...anchor,
            cost,
            previous
          };
        }
      }
    }
    return cheapest;
  }

  for (const [i, { weightBefore }] of breaks.entries()) {
    matches.push([
      undefined,
      ...pauses.map(({ spokenBefore }, j) =>
        findCheapest({
          iBreak: i + 1,
          iPause: j + 1,
          anchor: {
            weight: weightBefore,
            spoken: spokenBefore
          }
        })
      )
    ]);
  }

  if (isComplete) {
    return findCheapest({
      iBreak: breaks.length + 1,
      iPause: pauses.length + 1,
      anchor: {
        weight,
        spoken: spokenSeconds
      }
    });
  }

  // The text goes on past the audio, so the way may end at any break: what is heard after it is only a start
  let cheapest: Match | undefined;
  for (const [i, row] of matches.entries()) {
    for (const [j, match] of row.entries()) {
      if (!match) {
        continue;
      }

      const heardWeight = match.weight + (spokenSeconds - match.spoken) / pace;
      const missedCost = sum(
        breakCosts.filter((_, iBreak) => iBreak >= i && (breaks[iBreak]?.weightBefore ?? 0) < heardWeight)
      );
      const cost = match.cost + missedCost + sum(pauseCosts.slice(j));
      if (!cheapest || cost < cheapest.cost) {
        cheapest = {
          ...match,
          cost
        };
      }
    }
  }
  return cheapest;
}

function listAnchors(last: Match | undefined) {
  const anchors: Anchor[] = [];
  for (let match = last ?? null; match; match = match.previous) {
    anchors.unshift(match);
  }
  return anchors;
}

// Times are in the audio, positions in the text. With part of the audio, the words past it are timed by its pace
export function estimateWordTimings({
  text,
  timeline,
  isComplete
}: {
  text: string;
  timeline: SpeechTimeline;
  isComplete: boolean;
}) {
  const { words, breaks, weight } = readSpokenText(text);
  const paces = isComplete ? [timeline.spokenSeconds / weight] : PACE_FACTORS.map(factor => factor * TYPICAL_PACE);
  const [best] = paces
    .map(pace => ({
      pace,
      match: matchPauses({
        breaks,
        timeline,
        weight,
        pace,
        isComplete
      })
    }))
    .map(({ pace, match }) => ({
      pace,
      match,
      cost: (match?.cost ?? Infinity) + getPaceCost(pace)
    }))
    .toSorted((first, second) => first.cost - second.cost);
  const pace = best?.pace ?? TYPICAL_PACE;
  const anchors = listAnchors(best?.match);

  return words.map(({ start, length, weightBefore }) => {
    const from = anchors.findLast(anchor => anchor.weight <= weightBefore) ?? {
      weight: 0,
      spoken: 0
    };
    const to = anchors.find(anchor => anchor.weight > weightBefore);
    const secondsPerWeight = to ? (to.spoken - from.spoken) / (to.weight - from.weight) : pace;
    const time = timeline.getTime(from.spoken + (weightBefore - from.weight) * secondsPerWeight);
    return [time, start, length] satisfies WordTiming;
  });
}

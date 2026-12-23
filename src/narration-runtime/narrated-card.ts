import { NARRATION_CUE_EVENT, NarrationAttribute } from "@/lib/narration/narration";
import type { NarrationClip } from "@/lib/narration/narration-clip";
import type { SpeakingState } from "@/lib/player/player-state";
import { PlayerStatus } from "@/lib/player/player-vocabulary";
import { createCardOverlay } from "@/narration-runtime/ui/shadow-hosts";

// Ours: the headings a card is likely to carry, plus the skin's own card header class
const HEADING_SELECTOR = "h1, h2, h3, h4, .card-head";
// Narration walks a card from the top, and tall cards on phones cannot fit beside the panel anyway -
// "start" is also scrollIntoView's own default, named here because the choice is deliberate
// https://developer.mozilla.org/docs/Web/API/Element/scrollIntoView
const SCROLL_BLOCK = "start";
// The OS-level reduce-motion setting, which decides whether the jump to a card animates
// https://developer.mozilla.org/docs/Web/CSS/@media/prefers-reduced-motion
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
// data-cued is a space-separated list of names, as the narration contract promises page authors (README.md)
const CUE_SEPARATOR = " ";

export interface NarratedCard {
  iCard: number;
  elCard: HTMLElement;
  clip: NarrationClip;
  title: string;
  overlay: ReturnType<typeof createCardOverlay>;
}

export function findCardElements() {
  return [...document.querySelectorAll<HTMLElement>(`[${NarrationAttribute.SCRIPT}]`)];
}

function getCardTitle({ elCard, iCard }: { elCard: HTMLElement; iCard: number }) {
  const explicitTitle = elCard.getAttribute(NarrationAttribute.TITLE);
  const headingText = elCard.querySelector(HEADING_SELECTOR)?.textContent?.trim();
  return explicitTitle ?? headingText ?? `Part ${iCard + 1}`;
}

export function createNarratedCards({
  clips,
  onPlay
}: {
  clips: NarrationClip[];
  onPlay: (iCard: number) => Promise<void>;
}) {
  const elCards = findCardElements();
  if (elCards.length !== clips.length) {
    console.warn(`Narration: ${elCards.length} narrated cards but ${clips.length} clips - re-run the narrate CLI`);
  }

  const cards: NarratedCard[] = [];
  for (const [iCard, clip] of clips.entries()) {
    const elCard = elCards[iCard];
    if (!elCard) {
      break;
    }

    cards.push({
      iCard,
      elCard,
      clip,
      title: getCardTitle({
        elCard,
        iCard
      }),
      overlay: createCardOverlay({
        elCard,
        onPlay: () => onPlay(iCard)
      })
    });
  }

  return cards;
}

export function presentCard({ elCard }: NarratedCard) {
  elCard.setAttribute(NarrationAttribute.NARRATING, "");
  elCard.setAttribute(NarrationAttribute.CUED, "");
  elCard.scrollIntoView({
    block: SCROLL_BLOCK,
    behavior: matchMedia(REDUCED_MOTION_QUERY).matches ? "instant" : "smooth"
  });
}

export function releaseCard({ elCard, overlay }: NarratedCard) {
  elCard.removeAttribute(NarrationAttribute.NARRATING);
  elCard.removeAttribute(NarrationAttribute.CUED);
  for (const elCue of elCard.querySelectorAll(`[${NarrationAttribute.CUE_REACHED}]`)) {
    elCue.removeAttribute(NarrationAttribute.CUE_REACHED);
  }

  overlay.setStatus(PlayerStatus.IDLE);
}

// A cue is reached once the voice is on (or past) the word it sits before - by text position, which a
// recorded clip and a live voice both report
function getReachedCueNames({ clip, state }: { clip: NarrationClip; state: SpeakingState }) {
  const isFinished = state.status === PlayerStatus.FINISHED;
  const spokenStart = state.word?.start ?? -1;
  const reachedCues = clip.cues.filter(([, , start]) => isFinished || start <= spokenStart);
  return new Set(reachedCues.map(([name]) => name));
}

export function markCues({ card: { elCard, clip }, state }: { card: NarratedCard; state: SpeakingState }) {
  const cuedAttribute = elCard.getAttribute(NarrationAttribute.CUED) ?? "";
  const reachedCueNames = getReachedCueNames({
    clip,
    state
  });
  const reachedAttribute = [...reachedCueNames].join(CUE_SEPARATOR);
  const isAlreadyMarked = reachedAttribute === cuedAttribute;
  if (isAlreadyMarked) {
    return;
  }

  elCard.setAttribute(NarrationAttribute.CUED, reachedAttribute);
  for (const elCue of elCard.querySelectorAll(`[${NarrationAttribute.CUE}]`)) {
    elCue.toggleAttribute(
      NarrationAttribute.CUE_REACHED,
      reachedCueNames.has(elCue.getAttribute(NarrationAttribute.CUE) ?? "")
    );
  }

  const previouslyCued = new Set(cuedAttribute.split(CUE_SEPARATOR));
  for (const cue of reachedCueNames.difference(previouslyCued)) {
    elCard.dispatchEvent(
      new CustomEvent(NARRATION_CUE_EVENT, {
        bubbles: true,
        detail: {
          cue
        }
      })
    );
  }
}

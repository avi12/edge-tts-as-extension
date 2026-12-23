import { NARRATED_SITES } from "@/lib/narration/narrated-sites";
import {
  getDeclaredLanguage,
  LANGUAGE_ATTRIBUTE,
  NARRATION_DATA_ID,
  NarrationAttribute,
  parseNarrationScript
} from "@/lib/narration/narration";
import type { NarrationClip } from "@/lib/narration/narration-clip";
import { findCardElements } from "@/narration-runtime/narrated-card";
import { startNarration } from "@/narration-runtime/start-narration";

// A page the narrate CLI never saw has no recording - the spoken text, its language and each cue's text
// position are all a live voice needs
function readPageClips() {
  const rootLanguage = document.documentElement.getAttribute(LANGUAGE_ATTRIBUTE);
  const clips: NarrationClip[] = [];
  for (const elCard of findCardElements()) {
    const { text, cues } = parseNarrationScript(elCard.getAttribute(NarrationAttribute.SCRIPT) ?? "");
    const declaredLanguage = getDeclaredLanguage({
      text,
      cardLanguage: elCard.closest(`[${LANGUAGE_ATTRIBUTE}]`)?.getAttribute(LANGUAGE_ATTRIBUTE) ?? null,
      rootLanguage
    });
    clips.push({
      audio: "",
      voice: "",
      locale: declaredLanguage ?? "",
      pinnedVoice: elCard.getAttribute(NarrationAttribute.VOICE),
      declaredLanguage,
      duration: 0,
      text,
      words: [],
      cues: cues.map(cue => [cue.name, 0, cue.start])
    });
  }

  return clips;
}

// False while there is nothing to narrate yet
function startWhenNarrated() {
  const isPreRendered = document.getElementById(NARRATION_DATA_ID) !== null;
  if (isPreRendered) {
    return true;
  }

  const clips = readPageClips();
  const isAnyCardNarrated = clips.length > 0;
  if (isAnyCardNarrated) {
    startNarration({ clips });
  }

  return isAnyCardNarrated;
}

// Pages written with data-narrate scripts but never run through the narrate CLI - an artifact a chat just
// wrote - speak live through the extension. A pre-rendered page brings its own runtime, so it is left alone
//
// world MAIN because "the script will share the execution environment with the host page's JavaScript",
// which is what running the narration runtime against the page's own DOM and globals needs; the default
// is ISOLATED. allFrames for the same reason as the bridge: artifacts render in a child frame
// https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts#world-timings
// https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts#frames
export default defineContentScript({
  matches: NARRATED_SITES,
  allFrames: true,
  world: "MAIN",
  main() {
    if (startWhenNarrated()) {
      return;
    }

    // Artifact frames can render their content after the document loads
    const observer = new MutationObserver(() => {
      if (startWhenNarrated()) {
        observer.disconnect();
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }
});

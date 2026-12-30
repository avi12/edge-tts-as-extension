import { DEFAULT_VOICE } from "@/lib/edge-tts/constants";
import type { Voice } from "@/lib/edge-tts/voice-list";
import { getDeclaredLanguage, parseNarrationScript } from "@/lib/narration/narration";
import { detectLanguage, findVoice, pickVoice } from "@/lib/voices/language";
import { getVoiceProvider, VoiceProvider } from "@/lib/voices/voice-provider";

import type { Card } from "./read-cards";

export function isClaudeVoice(shortName: string) {
  return getVoiceProvider(shortName) === VoiceProvider.ANTHROPIC;
}

export function requireVoice({ voices, shortName }: { voices: Voice[]; shortName: string }) {
  const voice = findVoice({
    voices,
    shortName
  });
  const isClaudeSignedOut =
    !voice && isClaudeVoice(shortName) && !voices.some(({ ShortName }) => isClaudeVoice(ShortName));
  if (isClaudeSignedOut) {
    throw new Error('Claude\'s voices need a session - run "bun run sign-in claude" first');
  }

  if (!voice) {
    throw new Error(`Unknown voice "${shortName}" - use a ShortName like ${DEFAULT_VOICE}`);
  }

  return voice;
}

// A pinned voice wins; otherwise a non-Latin script names the language, then the nearest lang attribute
// does. What the card asked for travels with the clip, so a live voice can answer the same way
export function chooseVoice({ card, voices, defaultVoice }: { card: Card; voices: Voice[]; defaultVoice: string }) {
  const { script, pinnedVoice, cardLanguage, rootLanguage } = card;
  if (pinnedVoice) {
    return {
      voice: requireVoice({
        voices,
        shortName: pinnedVoice
      }),
      pinnedVoice,
      declaredLanguage: null
    };
  }

  const { text } = parseNarrationScript(script);
  // The recording follows the page's own language too; only what a card says for itself travels on
  const recordedLanguage = detectLanguage(text) ?? cardLanguage;
  return {
    voice: requireVoice({
      voices,
      shortName: recordedLanguage
        ? pickVoice({
            voices,
            locale: recordedLanguage,
            preferredVoice: defaultVoice
          })
        : defaultVoice
    }),
    pinnedVoice: null,
    declaredLanguage: getDeclaredLanguage({
      text,
      cardLanguage,
      rootLanguage
    })
  };
}

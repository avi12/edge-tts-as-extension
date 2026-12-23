import type { PlayerSpeakRequest } from "@/lib/player/message-schemas";

import { LOCALE_SEPARATOR } from "./constants";

// Mirrors Edge's ssml.js: strip control characters, straighten typographic quotes, escape XML,
// wrap in <speak><voice><prosody>

// The five predefined entities of XML 1.0 section 4.6, which is all the escaping an SSML body needs
// https://www.w3.org/TR/xml/#sec-predefined-ent
const XML_ENTITIES = new Map([
  ["<", "&lt;"],
  [">", "&gt;"],
  ["&", "&amp;"],
  ['"', "&quot;"],
  ["'", "&apos;"]
]);
const XML_CHARACTERS = new Map<string, string>(Array.from(XML_ENTITIES, ([character, entity]) => [entity, character]));
const XML_SPECIAL_CHARACTER = /[<>&"']/g;
const XML_ENTITY = /&\w+;/g;

// Edge's own ssml.js replaces each of these with the ASCII quote it stands for. Its list is a
// judgement call rather than a closed set
const TYPOGRAPHIC_SINGLE_QUOTE = /[‘’‛‚′]/g;
const TYPOGRAPHIC_DOUBLE_QUOTE = /[“”„‟″]/g;

// Control characters other than tab/newline/carriage return break the service - Edge's ssml.js draws
// the same line, everything below tab plus everything between carriage return and space
enum ControlCode {
  FIRST = 0,
  LAST_BELOW_TAB = 8,
  FIRST_ABOVE_CARRIAGE_RETURN = 14,
  LAST = 31
}

const NON_WHITESPACE_CONTROL = new RegExp(
  `[${String.fromCharCode(ControlCode.FIRST)}-${String.fromCharCode(ControlCode.LAST_BELOW_TAB)}` +
    `${String.fromCharCode(ControlCode.FIRST_ABOVE_CARRIAGE_RETURN)}-${String.fromCharCode(ControlCode.LAST)}]`,
  "g"
);

// The namespace W3C defines for SSML, written as Edge's ssml.js writes it, beside its version='1.0'
// https://www.w3.org/TR/speech-synthesis11/
const SSML_NAMESPACE = "http://www.w3.org/2001/10/synthesis";
const VOICE_LOCALE_PARTS = 2;

// rate and volume travel as the documented relative percentage, pitch as a relative number of Hz -
// Edge's ssml.js converts its multipliers into the same two forms
// https://learn.microsoft.com/azure/ai-services/speech-service/speech-synthesis-markup-voice#adjust-prosody
const PERCENT = 100;

// The neutral point, as Edge's ssml.js has it: rate and volume default to 1 and go out as +0%. Its
// pitch defaults to 1 too and it sends pitch minus 1 as Hz, which is +0Hz. Only the rate is ever
// changed here
export const DEFAULT_RATE = 1;
enum NeutralProsody {
  PITCH = "+0Hz",
  VOLUME = "+0%"
}

// "The rate changes should be within 0.5 to 2 times the original audio" - the documented prosody
// range, which the service enforces by clamping (research/README.md measures it)
// https://learn.microsoft.com/azure/ai-services/speech-service/speech-synthesis-markup-voice#adjust-prosody
export enum RateRange {
  MIN = 0.5,
  MAX = 2
}

export function sanitizeText(text: string) {
  return text
    .replace(NON_WHITESPACE_CONTROL, " ")
    .replace(TYPOGRAPHIC_SINGLE_QUOTE, "'")
    .replace(TYPOGRAPHIC_DOUBLE_QUOTE, '"');
}

function escapeXml(text: string) {
  return text.replace(XML_SPECIAL_CHARACTER, character => XML_ENTITIES.get(character) ?? character);
}

// Word boundaries echo the spoken text as it was escaped in the SSML
export function unescapeXml(text: string) {
  return text.replace(XML_ENTITY, entity => XML_CHARACTERS.get(entity) ?? entity);
}

function formatRelativePercent(multiplier: number) {
  const change = (multiplier - 1) * PERCENT;
  const isReduction = change < 0;
  return `${isReduction ? "" : "+"}${Math.round(change)}%`;
}

// A voice's short name starts with its locale, e.g. "en-US-AriaNeural"
function getVoiceLocale(voice: string) {
  return voice.split(LOCALE_SEPARATOR).slice(0, VOICE_LOCALE_PARTS).join(LOCALE_SEPARATOR);
}

export function buildSsml({ text, voice, rate }: Omit<PlayerSpeakRequest, "source">) {
  return (
    `<speak version='1.0' xmlns='${SSML_NAMESPACE}' xml:lang='${getVoiceLocale(voice)}'>` +
    `<voice name='${voice}'>` +
    `<prosody pitch='${NeutralProsody.PITCH}' rate='${formatRelativePercent(rate)}' volume='${NeutralProsody.VOLUME}'>` +
    escapeXml(sanitizeText(text)) +
    `</prosody></voice></speak>`
  );
}

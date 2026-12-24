import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import { ANY_LANGUAGE } from "@/lib/voices/language";
import { CLAUDE_VOICE_PREFIX } from "@/lib/voices/voice-provider";

// The five voices claude.ai's own settings offer, by the id its socket takes. The service takes any id
// without complaint and falls back to a default, so the list is the page's, not the service's. A voice has
// no language or gender of its own: the language comes from the text (research/claude.md)
const SERVER_VOICE_IDS = ["buttery", "airy", "mellow", "glassy", "rounded"] as const;

function toName(serverId: string) {
  return `${serverId[0]?.toUpperCase()}${serverId.slice(1)}`;
}

function toShortName(serverId: string) {
  return `${CLAUDE_VOICE_PREFIX}${toName(serverId)}`;
}

const SERVER_IDS = new Map<string, string>(SERVER_VOICE_IDS.map(serverId => [toShortName(serverId), serverId]));

export const CLAUDE_VOICES = SERVER_VOICE_IDS.map<Voice>(serverId => ({
  ShortName: toShortName(serverId),
  FriendlyName: `Claude ${toName(serverId)}`,
  Gender: VoiceGender.UNKNOWN,
  Locale: ANY_LANGUAGE,
  LocaleName: "Any language"
}));

export function getClaudeServerVoice(shortName: string) {
  return SERVER_IDS.get(shortName);
}

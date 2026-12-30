import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import { localeSchema, voiceNameSchema } from "@/lib/speech-fields";
import { hasSessionCookie } from "@/lib/voices/session-cookie";
import { CLAUDE_VOICE_PREFIX } from "@/lib/voices/voice-provider";
import { z } from "@/lib/zod";

import { CLAUDE_ORIGIN, SESSION_COOKIE } from "./constants";
import { fetchWithCookies, findChatOrganization } from "./session";

// The voices sit in a feature flag of the page's start-up answer: this is the djb2 hash of its name,
// mobile_deedee_config (research/claude.md)
const VOICES_FEATURE = "3144359428";
const START_PARAMETERS = new URLSearchParams({
  statsig_hashing_algorithm: "djb2",
  growthbook_format: "sdk",
  include_system_prompts: "false"
});

const GENDERS = {
  female: VoiceGender.FEMALE,
  male: VoiceGender.MALE
};
const genderSchema = z
  .enum(["female", "male"])
  .transform(gender => GENDERS[gender])
  .catch(VoiceGender.UNKNOWN);

const languageSchema = z.object({
  code: localeSchema,
  display_name: z.string(),
  voices: z.array(
    z.object({
      id: voiceNameSchema,
      display_name: z.string().min(1),
      gender: genderSchema
    })
  )
});
const configSchema = z.object({ speech_input: z.object({ supported_languages: z.array(languageSchema) }) });

// Only the path to the voices: the answer holds the account's data too, and parsing drops it
const startReplySchema = z.object({
  org_growthbook: z.object({
    features: z.object({
      [VOICES_FEATURE]: z.object({
        defaultValue: configSchema,
        rules: z.array(z.object({ force: configSchema.optional() })).default([])
      })
    })
  })
});

// The first letter is upper-cased because released versions stored "claude-Buttery" for the id "buttery"
function toShortName(serverId: string) {
  return `${CLAUDE_VOICE_PREFIX}${serverId.charAt(0).toUpperCase()}${serverId.slice(1)}`;
}

// The regional Englishes repeat the voices of English, so a voice belongs to the first language that lists it
export function parseClaudeVoices(reply: object) {
  const { defaultValue, rules } = startReplySchema.parse(reply).org_growthbook.features[VOICES_FEATURE];
  const config = rules.find(rule => rule.force)?.force ?? defaultValue;
  const voices = new Map<string, Voice>();
  for (const language of config.speech_input.supported_languages) {
    for (const { id, display_name: name, gender } of language.voices) {
      if (voices.has(id)) {
        continue;
      }

      voices.set(id, {
        ShortName: toShortName(id),
        ServerId: id,
        FriendlyName: `Claude ${name}`,
        Locale: language.code,
        LocaleName: language.display_name,
        Gender: gender
      });
    }
  }

  return [...voices.values()];
}

// Null when nobody is signed in. The request is the browser's own, or one a page of claude.ai makes for narrate
export async function readClaudeAccount(request = fetchWithCookies) {
  const organization = await findChatOrganization(request);
  if (!organization) {
    return null;
  }

  const response = await request(
    `${CLAUDE_ORIGIN}/edge-api/bootstrap/${organization.uuid}/app_start?${START_PARAMETERS}`
  );
  if (!response.ok) {
    throw new Error(`Couldn't get Claude's voices (${response.status})`);
  }

  return {
    organizationId: organization.uuid,
    voices: parseClaudeVoices(await response.json())
  };
}

// The cookie tells without a request that nobody is signed in
export async function fetchClaudeVoices() {
  const isSessionHeld = await hasSessionCookie({
    url: CLAUDE_ORIGIN,
    name: SESSION_COOKIE
  });
  const account = isSessionHeld ? await readClaudeAccount() : null;
  return account?.voices ?? null;
}

import { localeSchema, voiceNameSchema } from "@/lib/speech-fields";
import { z } from "@/lib/zod";

import { TRUSTED_CLIENT_TOKEN, VOICES_URL } from "./constants";

// The voice list spells its token parameter in lower case, unlike the synthesis socket. Azure's own
// voices/list takes the key as the Ocp-Apim-Subscription-Key request header; this Read Aloud url takes
// it in the query string instead, which is voiceListRequester.js's doing and documented nowhere
// https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech#authentication
const TRUSTED_CLIENT_TOKEN_PARAMETER = "trustedclienttoken";

// SynthesisVoiceGender, as Microsoft's Speech SDK documents it. Only Female and Male appear in today's
// over 300 voices, but the vocabulary is the service's to extend, so a gender outside it reads as Unknown
// rather than costing the whole list
// https://learn.microsoft.com/javascript/api/microsoft-cognitiveservices-speech-sdk/synthesisvoicegender
export enum VoiceGender {
  UNKNOWN = "Unknown",
  FEMALE = "Female",
  MALE = "Male",
  NEUTRAL = "Neutral"
}

// The fields are the service's own: ShortName, Locale, LocaleName and Gender are all in the sample
// response documented under "Get a list of voices". FriendlyName is not: it is this list's own, and
// Edge's voiceModel.js requires it, building a name out of LocalName and LocaleName only for the
// Azure-shaped list that lacks it
// https://learn.microsoft.com/azure/ai-services/speech-service/rest-text-to-speech#get-a-list-of-voices
const voiceSchema = z.object({
  ShortName: voiceNameSchema,
  // Ours: what the service itself calls the voice, where that is not its ShortName
  ServerId: voiceNameSchema.optional(),
  FriendlyName: z.string(),
  Locale: localeSchema,
  LocaleName: z.string(),
  Gender: z.enum(VoiceGender).catch(VoiceGender.UNKNOWN)
});

export type Voice = z.infer<typeof voiceSchema>;

export const voicesSchema = z.array(voiceSchema);

export async function fetchVoices() {
  const parameters = new URLSearchParams({ [TRUSTED_CLIENT_TOKEN_PARAMETER]: TRUSTED_CLIENT_TOKEN });
  const response = await fetch(`${VOICES_URL}?${parameters}`);
  if (!response.ok) {
    throw new Error(`Couldn't get the voice list (${response.status})`);
  }

  return voicesSchema.parse(await response.json());
}

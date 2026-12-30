import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import { voiceNameSchema } from "@/lib/speech-fields";
import { ANY_LANGUAGE } from "@/lib/voices/language";
import { hasSessionCookie } from "@/lib/voices/session-cookie";
import { CHATGPT_VOICE_PREFIX } from "@/lib/voices/voice-provider";
import { z } from "@/lib/zod";

import { CHATGPT_ORIGIN, CHATGPT_SESSION_COOKIE, ChatGptPath } from "./constants";
import { type ChatGptSession, readSession, requestChatGpt, SignedOutError } from "./session";

const DESCRIPTION_SEPARATOR = " · ";

const voiceSettingsSchema = z.object({
  // The account's own voice, the one every text is read in
  selected: voiceNameSchema.nullish(),
  voices: z.array(
    z.object({
      voice: voiceNameSchema,
      name: z.string().min(1),
      description: z.string().nullish(),
      accent: z.string().nullish()
    })
  )
});

function parseVoiceSettings(reply: string) {
  return voiceSettingsSchema.parse(JSON.parse(reply));
}

async function fetchVoiceSettings({ session, signal }: { session: ChatGptSession; signal?: AbortSignal }) {
  const response = await requestChatGpt({
    path: ChatGptPath.VOICES,
    session,
    signal
  });
  return response.text();
}

export async function fetchSelectedVoice(options: { session: ChatGptSession; signal?: AbortSignal }) {
  return parseVoiceSettings(await fetchVoiceSettings(options)).selected;
}

// The account's own voice leads, so choosing ChatGPT lands on it and changes nothing
export function parseChatGptVoices(reply: string) {
  const { selected, voices } = parseVoiceSettings(reply);
  const orderedVoices = [
    ...voices.filter(({ voice }) => voice === selected),
    ...voices.filter(({ voice }) => voice !== selected)
  ];
  return orderedVoices.map<Voice>(({ voice, name, description, accent }) => {
    const Description = [description, accent].filter(Boolean).join(DESCRIPTION_SEPARATOR);
    return {
      ShortName: `${CHATGPT_VOICE_PREFIX}${name}`,
      ServerId: voice,
      FriendlyName: `ChatGPT ${name}`,
      Locale: ANY_LANGUAGE,
      LocaleName: "Any language",
      // The server states none
      Gender: VoiceGender.UNKNOWN,
      ...(Description && {
        Description
      })
    };
  });
}

// Null when nobody is signed in, which the cookie mostly tells without a request
export async function fetchChatGptVoices() {
  const isSessionHeld = await hasSessionCookie({
    url: CHATGPT_ORIGIN,
    name: CHATGPT_SESSION_COOKIE
  });
  if (!isSessionHeld) {
    return null;
  }

  try {
    return parseChatGptVoices(await fetchVoiceSettings({ session: await readSession() }));
  } catch (error) {
    if (error instanceof SignedOutError) {
      return null;
    }

    throw error;
  }
}

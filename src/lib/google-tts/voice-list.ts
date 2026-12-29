import { type Voice, VoiceGender } from "@/lib/edge-tts/voice-list";
import { voiceNameSchema } from "@/lib/speech-fields";
import { ANY_LANGUAGE } from "@/lib/voices/language";
import { GOOGLE_VOICE_PREFIX } from "@/lib/voices/voice-provider";
import { z } from "@/lib/zod";

import { GEMINI_ORIGIN, PageValue, readPageValue } from "./gemini-page";

// GetAvailableVoices, by the id Gemini's page calls it (research/gemini.md)
const LIST_CALL = "ehqUIc";
const CALLS_URL = `${GEMINI_ORIGIN}/_/BardChatUi/data/batchexecute?rpcids=${LIST_CALL}`;
const ANSWER_ROW = "wrb.fr";
const SESSION_COOKIE = "__Secure-1PSID";

// The list depends on the language asked for: English has voices of its own, and every other language, or none,
// gets the same second list. The names are ours, and each comes back at the end of its answer
enum ListName {
  ENGLISH = "english",
  EVERY_LANGUAGE = "every-language"
}
const LIST_ARGUMENTS = {
  [ListName.ENGLISH]: ["en"],
  [ListName.EVERY_LANGUAGE]: []
};

const GENDERS = {
  female: VoiceGender.FEMALE,
  male: VoiceGender.MALE,
  neutral: VoiceGender.NEUTRAL
};
const genderSchema = z
  .enum(["female", "male", "neutral"])
  .transform(gender => GENDERS[gender])
  .catch(VoiceGender.UNKNOWN);

// Id, language, name, description, sample lines, gender. Google adds to the end
const serverVoiceSchema = z
  .tuple([voiceNameSchema, z.json(), z.string().min(1), z.json(), z.json(), genderSchema])
  .rest(z.json());
const answerSchema = z.tuple([z.array(serverVoiceSchema)]).rest(z.json());
const answerRowSchema = z.tuple([
  z.literal(ANSWER_ROW),
  z.literal(LIST_CALL),
  z.string(),
  z.json(),
  z.json(),
  z.json(),
  z.enum(ListName)
]);
const replySchema = z.array(z.json());

function readLists(reply: string) {
  // A line that keeps the reply from running as a script comes before the JSON
  const rows = replySchema.parse(JSON.parse(reply.slice(reply.indexOf("["))));
  const answers = rows.flatMap(row => {
    const parsed = answerRowSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  return new Map(answers.map(([, , answer, , , , listName]) => [listName, answerSchema.parse(JSON.parse(answer))[0]]));
}

// The server marks no voice as English only. It shows in the voice being missing from the other list
export function parseGoogleVoices(reply: string) {
  const lists = readLists(reply);
  const english = lists.get(ListName.ENGLISH);
  const everyLanguage = lists.get(ListName.EVERY_LANGUAGE);
  if (!english || !everyLanguage) {
    throw new Error("Gemini didn't send its voices");
  }

  const everyLanguageIds = new Set(everyLanguage.map(([id]) => id));
  const voices = new Map([...everyLanguage, ...english].map(voice => [voice[0], voice]));
  return [...voices.values()].map<Voice>(([id, , name, , , Gender]) => ({
    ShortName: `${GOOGLE_VOICE_PREFIX}${name}`,
    ServerId: id,
    FriendlyName: `Google ${name}`,
    Gender,
    ...(everyLanguageIds.has(id)
      ? {
          Locale: ANY_LANGUAGE,
          LocaleName: "Any language"
        }
      : {
          Locale: "en",
          LocaleName: "English"
        })
  }));
}

// With host permission for Gemini, the requests carry the browser's own session, and nothing of it is kept. Null
// when nobody is signed in, which the cookie tells without a request
export async function fetchGoogleVoices() {
  const sessionCookie = await browser.cookies.get({
    url: GEMINI_ORIGIN,
    name: SESSION_COOKIE
  });
  const requestToken = sessionCookie && (await readPageValue(PageValue.REQUEST_TOKEN));
  if (!requestToken) {
    return null;
  }

  const calls = Object.values(ListName).map(listName => [
    LIST_CALL,
    JSON.stringify(LIST_ARGUMENTS[listName]),
    null,
    listName
  ]);
  const response = await fetch(CALLS_URL, {
    method: "POST",
    credentials: "include",
    body: new URLSearchParams({
      "f.req": JSON.stringify([calls]),
      at: requestToken
    })
  });
  if (!response.ok) {
    throw new Error(`Couldn't get Google's voices (${response.status})`);
  }

  return parseGoogleVoices(await response.text());
}

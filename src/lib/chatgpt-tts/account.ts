import { accountFieldSchema } from "@/lib/voices/account-field";
import { z } from "@/lib/zod";

import { ChatGptPath } from "./constants";
import { type ChatGptSession, readSession, requestChatGpt, SignedOutError } from "./session";

// The full name, which the session may shorten
const profileSchema = z.object({
  name: accountFieldSchema,
  picture: z
    .url({ protocol: /^https$/ })
    .optional()
    .catch(undefined)
});

// The session has a name too, so whatever goes wrong here leaves only the picture out
async function readProfile({ session, signal }: { session: ChatGptSession; signal: AbortSignal }) {
  try {
    const response = await requestChatGpt({
      path: ChatGptPath.PROFILE,
      session,
      signal
    });
    return profileSchema.parse(await response.json());
  } catch {
    return null;
  }
}

// Null when signed out
export async function readChatGptAccount(signal: AbortSignal) {
  try {
    const session = await readSession(signal);
    const profile = await readProfile({
      session,
      signal
    });
    return {
      name: profile?.name ?? session.user?.name ?? session.user?.email,
      picture: profile?.picture
    };
  } catch (error) {
    if (error instanceof SignedOutError) {
      return null;
    }

    throw error;
  }
}

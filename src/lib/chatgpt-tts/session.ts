import { accountFieldSchema } from "@/lib/voices/account-field";
import { z } from "@/lib/zod";

import { CHATGPT_ORIGIN, ChatGptPath } from "./constants";

// Set by Cloudflare on an answer that is its own check rather than the site's
// https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/
const CHECK_HEADER = "cf-mitigated";

enum HttpStatus {
  UNAUTHORIZED = 401,
  TOO_MANY_REQUESTS = 429
}

// A signed-out browser gets an empty object. What a Bearer token may hold is RFC 6750's: any other would make
// fetch throw an error that quotes it
const sessionSchema = z.object({
  accessToken: z.string().regex(/^[\w.~+/-]+=*$/),
  account: z.object({ id: z.string().min(1) }),
  // Only shown, so a reading goes on without it
  user: z
    .object({
      name: accountFieldSchema,
      email: accountFieldSchema
    })
    .optional()
    .catch(undefined)
});
const signedOutSchema = z.object({ accessToken: z.undefined().optional() });

export type ChatGptSession = z.infer<typeof sessionSchema>;

export class SignedOutError extends Error {
  constructor() {
    super("Sign in at chatgpt.com to use ChatGPT's voices");
  }
}

// With host permission for chatgpt.com the browser's own cookies are the login. No error quotes an answer, which
// could hold the token
export async function requestChatGpt({
  path,
  session,
  headers,
  ...init
}: Pick<RequestInit, "method" | "body" | "signal"> & {
  path: string;
  session?: ChatGptSession;
  headers?: Record<string, string>;
}) {
  const response = await fetch(`${CHATGPT_ORIGIN}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...headers,
      ...(session && {
        Authorization: `Bearer ${session.accessToken}`
      })
    }
  });
  if (response.headers.has(CHECK_HEADER)) {
    throw new Error("ChatGPT wants to check your browser, open chatgpt.com and try again");
  }

  if (response.status === HttpStatus.UNAUTHORIZED) {
    throw new SignedOutError();
  }

  if (response.status === HttpStatus.TOO_MANY_REQUESTS) {
    throw new Error("You've reached ChatGPT's limit for now, try again later");
  }

  if (!response.ok) {
    throw new Error(`ChatGPT refused the request (${response.status})`);
  }

  return response;
}

function parseSession(body: string) {
  try {
    return z.json().parse(JSON.parse(body));
  } catch {
    // The parser's own error quotes the text around the mistake
    throw new Error("ChatGPT's session couldn't be read");
  }
}

// Asked for each time and handed to the caller, so the token is never kept
export async function readSession(signal?: AbortSignal) {
  const response = await requestChatGpt({
    path: ChatGptPath.SESSION,
    signal
  });
  const answer = parseSession(await response.text());
  const isSignedOut = signedOutSchema.safeParse(answer).success;
  if (isSignedOut) {
    throw new SignedOutError();
  }

  const parsed = sessionSchema.safeParse(answer);
  if (!parsed.success) {
    throw new Error("ChatGPT's session couldn't be read");
  }

  return parsed.data;
}

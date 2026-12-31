import { z } from "@/lib/zod";

import { CHAT_CAPABILITY, ORGANIZATIONS_URL } from "./constants";

// Set by Cloudflare on an answer that is its own check rather than the site's
// https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/
const CHECK_HEADER = "cf-mitigated";
export const SIGNED_OUT_STATUSES = new Set([401, 403]);

// Only what is read. The account's other fields change as Anthropic's settings do
const organizationsSchema = z.array(
  z.object({
    uuid: z.uuid(),
    capabilities: z.array(z.string())
  })
);

export class SignedOutError extends Error {
  constructor() {
    super("Sign in at claude.ai to use Claude's voices");
  }
}

// The browser's own session is the login: with host permission for claude.ai the extension's request
// carries the cookies, and nothing of them is kept here
export async function fetchWithCookies(url: string) {
  return fetch(url, { credentials: "include" });
}

// Null when there is no session, or no plan that chats
export async function findChatOrganization(request = fetchWithCookies) {
  const response = await request(ORGANIZATIONS_URL);
  if (response.headers.has(CHECK_HEADER)) {
    throw new Error("Claude wants to check your browser, open claude.ai and try again");
  }

  if (SIGNED_OUT_STATUSES.has(response.status)) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Claude refused the request (${response.status})`);
  }

  const parsed = organizationsSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error("Claude's account couldn't be read");
  }

  return parsed.data.find(organization => organization.capabilities.includes(CHAT_CAPABILITY)) ?? null;
}

export async function getOrganizationId(signal?: AbortSignal) {
  const organization = await findChatOrganization(url =>
    fetch(url, {
      credentials: "include",
      signal
    })
  );
  if (!organization) {
    throw new SignedOutError();
  }

  return organization.uuid;
}

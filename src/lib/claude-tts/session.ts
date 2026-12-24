import { z } from "@/lib/zod";

import { type ClaudeSession, toSessionHeaders } from "./claude-session";
import { CHAT_CAPABILITY, ORGANIZATIONS_URL } from "./constants";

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
// carries the cookies, and nothing of them is kept here. Outside a browser the session comes as an argument. Null when there is no session, or no plan that
// chats
async function findChatOrganization(session?: ClaudeSession) {
  const response = await fetch(
    ORGANIZATIONS_URL,
    session ? { headers: toSessionHeaders(session) } : { credentials: "include" }
  );
  if (!response.ok) {
    return null;
  }

  const parsed = organizationsSchema.safeParse(await response.json());
  if (!parsed.success) {
    return null;
  }

  return parsed.data.find(organization => organization.capabilities.includes(CHAT_CAPABILITY)) ?? null;
}

export async function getOrganizationId(session?: ClaudeSession) {
  const organization = await findChatOrganization(session);
  if (!organization) {
    throw new SignedOutError();
  }

  return organization.uuid;
}

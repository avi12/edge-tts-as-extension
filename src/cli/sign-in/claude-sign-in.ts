import { setTimeout as sleep } from "node:timers/promises";

import { type ClaudeSession, claudeSessionSchema } from "@/lib/claude-tts/claude-session";
import { CLAUDE_HOST, CLAUDE_ORIGIN } from "@/lib/claude-tts/constants";
import { getOrganizationId } from "@/lib/claude-tts/session";
import { z } from "@/lib/zod";

import { openSignInBrowser } from "./browser";
import { saveClaudeSession } from "./claude-session-store";

const SIGN_IN_URL = `${CLAUDE_ORIGIN}/login`;
const POLL_MS = 2000;
const GIVE_UP_MS = 10 * 60_000;

const cookiesSchema = z.object({
  cookies: z.array(
    z.object({
      name: z.string(),
      value: z.string(),
      domain: z.string()
    })
  )
});
const versionSchema = z.object({ userAgent: z.string() });

async function isSignedIn(session: ClaudeSession) {
  return getOrganizationId(session).then(
    () => true,
    () => false
  );
}

// Opens a window on claude.ai's own sign-in and waits until the cookies it holds are a session that works.
// Only then are they sealed to this Windows account (protected-file.ts) - never printed
export async function signInToClaude() {
  const browser = await openSignInBrowser(SIGN_IN_URL);
  console.log("Sign in to claude.ai in the window that opened - this closes by itself when it works");
  const { userAgent } = versionSchema.parse(await browser.send({ method: "Browser.getVersion" }));
  const deadline = Date.now() + GIVE_UP_MS;
  try {
    while (Date.now() < deadline) {
      await sleep(POLL_MS);
      const { cookies } = cookiesSchema.parse(await browser.send({ method: "Storage.getCookies" }));
      const cookie = cookies
        .filter(({ domain }) => domain.endsWith(CLAUDE_HOST))
        .map(({ name, value }) => `${name}=${value}`)
        .join("; ");
      const session = claudeSessionSchema.safeParse({
        cookie,
        userAgent
      });
      if (session.success && (await isSignedIn(session.data))) {
        await saveClaudeSession(session.data);
        console.log("Signed in to Claude. The session is kept sealed to this Windows account");
        return;
      }
    }

    throw new Error("Gave up waiting for a sign-in to claude.ai");
  } finally {
    await browser.close();
  }
}

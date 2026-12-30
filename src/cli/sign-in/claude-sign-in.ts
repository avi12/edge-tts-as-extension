import { CLAUDE_ORIGIN, ORGANIZATIONS_URL } from "@/lib/claude-tts/constants";
import { SignedOutError } from "@/lib/claude-tts/session";
import { readClaudeAccount } from "@/lib/claude-tts/voice-list";

import { hasSignInProfile, ProfileInUseError, readSignedInPage, waitForSignInWindow } from "./browser";
import { saveClaudeSession } from "./claude-session-store";

const SIGN_IN_URL = `${CLAUDE_ORIGIN}/login`;
const GIVE_UP_MS = 10 * 60_000;
// Cloudflare's word that it checked the browser. It is not about this program, so it stays there
const BROWSER_CHECK_COOKIES = new Set(["cf_clearance", "__cf_bm"]);

// Everything narrate needs later: the voices come only to a browser, so they are read before it closes
async function keepSignIn() {
  return readSignedInPage({
    origin: CLAUDE_ORIGIN,
    async read({ readCookies, request }) {
      const account = await readClaudeAccount(request);
      if (!account) {
        return null;
      }

      const cookies = await readCookies();
      await saveClaudeSession({
        ...account,
        cookie: cookies
          .filter(({ name }) => !BROWSER_CHECK_COOKIES.has(name))
          .map(({ name, value }) => `${name}=${value}`)
          .join("; ")
      });
      return account.voices.length;
    }
  });
}

// The only time a browser opens. One that is still signed in is read again with no window to see
export async function signInToClaude() {
  const isKeptTried = hasSignInProfile();
  // Whatever kept it from being read, the window is the way to put it right
  let voiceCount = isKeptTried
    ? await keepSignIn().catch((error: Error) => {
        if (error instanceof ProfileInUseError) {
          throw error;
        }

        return null;
      })
    : null;
  if (voiceCount === null) {
    console.log("Sign in to claude.ai in the window that opened. It closes by itself, or close it when you're in");
    await waitForSignInWindow({
      url: SIGN_IN_URL,
      checkUrl: ORGANIZATIONS_URL,
      timeoutMs: GIVE_UP_MS
    });
    voiceCount = await keepSignIn();
  }

  if (voiceCount === null) {
    throw new SignedOutError();
  }

  console.log(`Signed in to Claude, with ${voiceCount} voices. The session is kept sealed to this Windows account`);
}

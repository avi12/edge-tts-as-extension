import { existsSync } from "node:fs";
import path from "node:path";

import { type ClaudeSession, claudeSessionSchema } from "@/lib/claude-tts/claude-session";

import { readProtectedFile, writeProtectedFile } from "./protected-file";
import { SIGN_IN_FOLDER } from "./sign-in-folder";

const SESSION_FILE = path.join(SIGN_IN_FOLDER, "claude-session.dpapi");

let cachedSession: ClaudeSession | undefined;

export async function saveClaudeSession(session: ClaudeSession) {
  await writeProtectedFile({
    file: SESSION_FILE,
    text: JSON.stringify(claudeSessionSchema.parse(session))
  });
  cachedSession = session;
}

// Undefined until the user has signed in. What cannot be read back (another account, a damaged file) counts
// as not signed in, because signing in again is the fix either way
export async function loadClaudeSession() {
  if (cachedSession) {
    return cachedSession;
  }

  if (!existsSync(SESSION_FILE)) {
    return undefined;
  }

  const kept = await readProtectedFile(SESSION_FILE)
    .then(text => JSON.parse(text))
    .catch(() => null);
  const parsed = claudeSessionSchema.safeParse(kept);
  cachedSession = parsed.success ? parsed.data : undefined;
  return cachedSession;
}

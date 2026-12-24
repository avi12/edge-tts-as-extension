import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

import { type ClaudeSession, claudeSessionSchema } from "@/lib/claude-tts/claude-session";
import { z } from "@/lib/zod";

import { readProtectedFile, writeProtectedFile } from "./protected-file";

const SESSION_FILE = path.join(homedir(), ".reverse-engineer-edge-tts", "claude-session.dpapi");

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

  const parsed = z
    .string()
    .transform(text => JSON.parse(text))
    .pipe(claudeSessionSchema)
    .safeParse(await readProtectedFile(SESSION_FILE).catch(() => ""));
  cachedSession = parsed.success ? parsed.data : undefined;
  return cachedSession;
}

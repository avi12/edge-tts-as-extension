// Signs in to the service whose voices narrate needs a session for. Claude's Read aloud works only for a
// signed-in account, so narrate has no session of its own to use. ChatGPT is not here: it reads out a reply
// it already holds by id, and cannot speak a page's text (research/claude.md)

import { parseArgs } from "node:util";

import { runCli } from "./run-cli";
import { signInToClaude } from "./sign-in/claude-sign-in";

const USAGE = "Usage: bun run sign-in claude";

await runCli(async () => {
  const {
    positionals: [service]
  } = parseArgs({ allowPositionals: true });
  if (service !== "claude") {
    throw new Error(USAGE);
  }

  await signInToClaude();
});

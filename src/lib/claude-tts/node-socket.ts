import type { ClaudeSession } from "./claude-session";
import { CLAUDE_ORIGIN } from "./constants";
import { toSpeechSocket } from "./speech-socket";

// Node and Bun only: outside a browser nothing sends the session, so its headers go on the handshake
// the way the extension's rules put them there. Never imported by the extension
// https://github.com/nodejs/undici/blob/main/docs/docs/api/WebSocket.md
export function openClaudeNodeSocket({ cookie }: Pick<ClaudeSession, "cookie">) {
  return (url: string) =>
    toSpeechSocket(
      new WebSocket(url, {
        // @ts-expect-error undici accepts a headers option
        headers: {
          Origin: CLAUDE_ORIGIN,
          Cookie: cookie
        }
      })
    );
}

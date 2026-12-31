import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "wxt";

import { CHATGPT_HOST } from "./src/lib/chatgpt-tts/constants";
import { CLAUDE_HOST } from "./src/lib/claude-tts/constants";
import { fetchApiKey } from "./src/lib/google-tts/api-key";
import { GEMINI_HOST } from "./src/lib/google-tts/gemini-page";

// WXT asks for the Vite config once per bundle, and one read serves them all
let googleApiKey: Promise<string> | undefined;

// WXT defaults to entrypoints at the repo root and public/ beside them; keeping everything under src/
// is our layout choice, and publicDir has to be repointed to follow it
// https://wxt.dev/guide/essentials/project-structure.html
export default defineConfig({
  srcDir: "src",
  publicDir: "src/public",
  async vite({ mode }) {
    googleApiKey ??= fetchApiKey();
    return {
      plugins: [svelte({ configFile: false })],
      define: {
        "import.meta.env.GOOGLE_API_KEY": JSON.stringify(await googleApiKey)
      },
      // Without "browser" Svelte resolves to its server build, and without the mode it ships its development checks
      resolve: {
        conditions: ["browser", mode]
      }
    };
  },
  manifest: {
    // An account's picture is on another server, which has no CORS headers. This loads it without that server's cookies
    // https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/Cross-Origin-Embedder-Policy
    cross_origin_embedder_policy: {
      value: "credentialless"
    },
    // Our store listing copy
    name: "Edge Read Aloud",
    description: "Read any text aloud with the online voices of Microsoft Edge, Google Gemini, Claude and ChatGPT",
    // The panel on a narrated page takes its colors from light-dark(), which arrived in Chrome 123, so an older
    // one would show it without any. Hints on the buttons need a newer one still, and are only missing below it
    // https://developer.mozilla.org/docs/Web/CSS/color_value/light-dark#browser_compatibility
    minimum_chrome_version: "123",
    // One permission per thing the extension actually does: rewrite the handshake's headers, read claude.ai's cookies to
    // send with its socket and see whether Gemini is signed in, keep an audio element alive outside the service worker, remember settings. The WithHostAccess variant
    // shows no install-time warning, but "you must request host permissions before you can perform any
    // action on a host" - which is what the list below grants
    // https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest#permissions
    permissions: ["cookies", "declarativeNetRequestWithHostAccess", "offscreen", "storage"],
    // Microsoft's two hosts, from research/README.md. Google's speech needs no permission: it lets
    // any origin in. Its voice list does, to be asked for with the browser's own Gemini session (research/gemini.md). The voice list stayed on bing, while
    // Edge 155 moved synthesis onto the CETO gateway. A match pattern's scheme is matched literally, and
    // Chrome's own doc lists only http, https and file - so the wss entry is ours, spelled out next to
    // the https one for the same host rather than assumed to be covered by it
    // https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns
    // Claude and ChatGPT need the login: with host permission the extension's requests to them carry the
    // browser's own cookies (research/claude.md, research/chatgpt.md)
    host_permissions: [
      "https://speech.platform.bing.com/*",
      "https://api.msedgeservices.com/*",
      "wss://api.msedgeservices.com/*",
      `https://${GEMINI_HOST}/*`,
      `https://${CHATGPT_HOST}/*`,
      `https://${CLAUDE_HOST}/*`,
      `wss://${CLAUDE_HOST}/*`
    ]
  }
});

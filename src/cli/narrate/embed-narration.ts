import { NARRATION_DATA_ID } from "@/lib/narration/narration";
import type { NarrationData } from "@/lib/narration/narration-clip";

// Ours: markers that are invisible in the page and let a re-run replace exactly what the last run
// wrote, which is what makes narrating twice idempotent
enum BlockMarker {
  START = "<!-- narration:start -->",
  END = "<!-- narration:end -->"
}

const EXISTING_BLOCK = new RegExp(`\\n?${BlockMarker.START}[\\s\\S]*?${BlockMarker.END}`);

// A script element whose type is not a JavaScript one is a data block: the browser parses it as text
// and hands it over instead of running it. Both escapes are the spec's restriction on what may sit
// inside a script element, where a literal "</script" or "<!--" would close it early
// https://html.spec.whatwg.org/multipage/scripting.html#data-block
// https://html.spec.whatwg.org/multipage/scripting.html#restrictions-for-contents-of-script-elements
export function embedNarration({ html, data, runtime }: { html: string; data: NarrationData; runtime: string }) {
  const block = [
    BlockMarker.START,
    `<script type="application/json" id="${NARRATION_DATA_ID}">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`,
    `<script>${runtime.replaceAll("</script", "<\\/script")}</script>`,
    BlockMarker.END
  ].join("\n");
  return `${html.replace(EXISTING_BLOCK, "").trimEnd()}\n${block}\n`;
}

import { spawnSync } from "node:child_process";
import path from "node:path";

import { expect, it } from "vitest";

const READER = path.join(import.meta.dirname, "read-cards.ts");
const READ_STDIN = `
  const { readCards } = await import(${JSON.stringify(READER)});
  console.log(JSON.stringify(readCards(await Bun.stdin.text())));
`;

// Vitest runs on Node, and the reader parses with Bun's HTMLRewriter
function readInBun(html: string) {
  return spawnSync("bun", ["-e", READ_STDIN], {
    input: html,
    encoding: "utf8"
  });
}

it("reads each card with its voice, language and cues", () => {
  const { stdout } = readInBun(
    `<!DOCTYPE html><html lang="en"><body>
    <section data-narrate="Tom &amp; &quot;Jerry&quot; &mdash; {x} [[a]] AT&T" data-cue="self">
      <p data-cue="a">one<p data-cue="b">two<br><svg><g data-cue="c"/><title>t</title><foreignObject data-cue="d" lang="de">d</foreignObject></svg>
      <template><i data-cue="hidden"></i></template>
    </section>
    <div lang="fr"><img lang="de"><article data-narrate="Bonjour" data-narrate-voice="fr-FR-HenriNeural"></article></div>
    <ARTICLE data-narrate="After"></ARTICLE>
    <template><section data-narrate="hidden"></section></template>
    <script>"<section data-narrate='in a script'>"</script>`
  );
  const pageCard = {
    pinnedVoice: null,
    cardLanguage: "en",
    rootLanguage: "en",
    cueNames: []
  };
  expect(JSON.parse(stdout)).toEqual([
    {
      ...pageCard,
      script: 'Tom & "Jerry" \u2014 {x} [[a]] AT&T',
      cueNames: ["a", "b", "c", "d"]
    },
    {
      ...pageCard,
      script: "Bonjour",
      pinnedVoice: "fr-FR-HenriNeural",
      cardLanguage: "fr"
    },
    {
      ...pageCard,
      script: "After"
    }
  ]);
});

it("takes the page's language from its html element only", () => {
  const { stdout } = readInBun(`<section lang="fr" data-narrate="Bonjour"></section>`);
  expect(JSON.parse(stdout)).toMatchObject([
    {
      cardLanguage: "fr",
      rootLanguage: null
    }
  ]);
});

it("names the element whose end tag is missing", () => {
  const { stderr, status } = readInBun(`<ul><li data-narrate="One">a<li>b</ul><p>c`);
  expect(stderr).toContain("A <li> is never closed");
  expect(status).not.toBe(0);
});

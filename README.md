# Edge TTS as an Extension

[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

Microsoft Edge's Read Aloud voices, usable outside Edge: a Chrome extension (built with
[WXT](https://wxt.dev)) that reads any text aloud in over 300 neural voices, and a `narrate` CLI that bakes that
narration into a standalone HTML page. The extension also speaks in the voices of Google Gemini, Claude and ChatGPT. How the Edge feature works, and how it was recovered from Edge
itself, is written up in [research/README.md](research/README.md) - every constant in the code says which
document or which Edge file it came from.

## Install

Grab the [latest release](https://github.com/avi12/edge-tts-as-extension/releases/latest):

- **`.crx`** - drag it onto `chrome://extensions` with developer mode on
- **`.zip`** - unzip it, then `chrome://extensions` -> *Load unpacked* -> pick the folder

It needs Chrome 123 or later.

Nothing to sign up for and no key to paste: the extension talks to the same endpoint Edge's own Read Aloud
talks to, with the client token Edge ships. For a Google voice it talks to the server Gemini's page talks to, with
the key that page ships. A text goes to Google only when a Google voice is picked, or when the page or extension the
text comes from asks for one by name.

## Narrated artifacts

Narration is designed into a page at authoring time and pre-rendered, so it plays in any browser with no
extension. Give each card a spoken script, with `[[cue]]` markers right before the words that introduce a part:

```html
<section data-narrate="The popup sends a request [[wire]] across the wire to the speech service">
  <svg>... <path data-cue="wire" /> ...</svg>
</section>
<style>
  [data-narrating] [data-cue]:not([data-cue-reached]) { opacity: 0.2 }
  [data-cue-reached] { animation: enter 0.6s both }
</style>
```

```sh
bun run narrate page.src.html --out page.html   # embeds mp3 audio, word and cue timings and the runtime
bun run narrate page.html --voice en-GB-HollieNeural --rate 1.1   # in place; re-running replaces its own block
bun run narrate page.html --export clips    # also writes NN-slug.mp3 + timings JSON per card, for Manim
```

The embedded runtime (`src/narration-runtime/`, about 111 KB with its Svelte UI) adds a play button to each
narrated card and a tour panel with live subtitles. While a card plays it sets `data-narrating` on it, and the
moment a cue's word is spoken it adds the cue to the card's `data-cued` list and sets `data-cue-reached` on
every matching `data-cue` element, so the page's own CSS animates in step with the voice - two generic rules
cover every cue. Both follow seeks and clear when the clip ends. It also fires a bubbling `narration:cue` event.

The panel sits in the bottom right corner of the window. While a card plays the page reserves that strip, and the
runtime scrolls the card to the top of the window, so the panel does not cover the card it is talking about - even
when that card is the last one on the page. A card taller than the rest of the window is the one case it still
overlaps, so keep a card's key parts out of that corner.

Each card is voiced in its own language: a non-Latin script decides it (Hebrew text gets a Hebrew voice),
otherwise the nearest `lang` attribute does (`lang="fr"` gets a French voice), and a card with neither keeps
`--voice`. A switched voice matches `--voice`'s gender where it can, and `data-narrate-voice="en-GB-OliverNeural"`
pins one card's voice outright. Subtitles take the voice's language and direction, so Hebrew reads right to left.

With the extension installed, narrated pages speak live in the voice picked in its popup instead of the
recorded one: a small bridge content script (on the sites listed in `src/lib/narration/narrated-sites.ts`, Claude's
artifact frames and `localhost` among them) hands each card to the extension's player, and cues and subtitles
follow the live words. The picked voice reads every card that asked for nothing, whatever language that voice
speaks - so a French voice reads an English page in French. Only a card that asked for something of its own
overrides it: a card written in another writing system, or sitting under a `lang` attribute that
differs from the page's own, is read by a voice that speaks that language, and `data-narrate-voice` is read by exactly the voice it names. Without the
extension, or if live speech fails, the recorded audio plays.

A page never run through the CLI - say, an artifact a Claude chat just wrote with `data-narrate` scripts and
`data-cue` parts - still speaks when the extension is installed: its `narration-live` content script finds the
scripts and starts the runtime itself, live only. Such a page has no recording, so without the extension it
stays a silent (complete) page.

An app that embeds narrated pages can let the listener pick any voice, the way the popup does. Run
`bun run build:host <dir>`: it writes `narration-runtime.js` (the runtime, to embed in place of the one in a page's
block) and `narration-service.mjs` (a Node module whose `listVoices()` and `recordVoice({ text, voice })` reach
the speech service). Before the runtime starts, the page sets `globalThis.narrationHost` to
`{ listVoices, getVoice, setVoice, record }` (`src/lib/narration/narration-host.ts`), each a promise its app answers with
the service. The panel's voice label then becomes a picker. Each card is recorded in the pick the first time it
plays, the next card of a tour is recorded ahead of time, and a switch mid-card carries on from the word it
was on. A pinned card, or a card the picked voice can't read (a Hebrew card with an English voice), keeps its
recording, and a failed recording falls back to it. `getVoice` and `setVoice` are where the app remembers the
pick.

Cue names are letters, digits, `_` and `-`, scoped to their card. The CLI fails on an empty script and warns
when a marker has no `data-cue` element or the reverse. `bun run narrate` resolves relative paths from the repo
root. From any other folder run `bun <repo>/src/cli/narrate.ts page.html`, which resolves them from where you
are. Keep the authored page as `page.src.html` and narrate into `page.html`: the embedded audio (about 8 KB per spoken second) makes the output hard to diff.

## The extension

```sh
bun install
bun run build          # → .output/chrome-mv3, load it via chrome://extensions → Load unpacked. Needs the network
bun run dev            # opens a Chrome with the extension and hot swaps every save. Needs Rust, for the dev server
```

- **Popup** - paste text, pick a voice and speed, press *Read aloud*. A drop-down picks the company, *Microsoft*,
  *Google*, *Anthropic* (Claude) or *OpenAI* (ChatGPT), and below it is the voice, for Microsoft and Anthropic with its language. Changing either lands on a fitting voice
  right away - the one you last picked there since the popup opened, if any. Both fields search as you type: a language by
  its English or its own name (`heb`, `עבר`), and a voice by name, company, language, gender or description
  (`google male`), wherever it is. *Match the text's language* swaps in a voice that speaks the text's script (Hebrew
  text gets a Hebrew voice), keeping your voice for text it already speaks. A swap stays with the same company
- **Where the voices come from** - each company's own server, with its own words about each voice. Google has none for
  Polaris, Flare and Glow, so the popup listens to them once to tell their accent. A list is asked
  for when you choose its company, and again once it is a day old. ChatGPT's
  is also checked each time the popup opens, as it tells which voice the account has. The kept ones show right away,
  and the arrow beside the company refetches them. Searching covers every company with a kept list.
  Google, Claude and ChatGPT list theirs to a signed-in account, so be signed in to gemini.google.com, claude.ai or
  chatgpt.com in the same browser. There is no other sign-in, and the tab the popup opens for it closes once
  the voices are in. Google's voices keep reading after you sign out
- **Signed in as** - for Claude and ChatGPT the popup shows whose account reads. The name and the picture's address are
  kept in this browser so it opens with them, and asked for again each time.
  *Switch account* opens the site's own sign-in in a new tab. Claude holds one account at a time, so it signs you out
  first
- **ChatGPT's voices** - ChatGPT reads in the voice set in your account, so reading with another one from the popup sets
  it there too, everywhere you use ChatGPT, and so does reading with one you clicked in a narrated page's panel. Pages
  and other extensions can't do that by themselves: they get the voice you picked
- **In narrated pages** - a page opens with the popup's voice. Its panel offers every company's voices, and one you pick
  there is for that page only, until you pick another in the popup or reload the page
- **Only in the extension** - `narrate` records Microsoft's voices, and Claude's after `bun run sign-in claude`
- **Other extensions** - `chrome.runtime.sendMessage(EXTENSION_ID, { type: 'speak', text, voice?, rate?, isMatchingLanguage? })`;
  also `pause`, `resume`, `stop`, `get-state`. `voice` is a name like `en-US-AriaNeural` or `google-Orbit`

## Layout

| Path | Role |
| --- | --- |
| `src/lib/edge-tts/` | The reimplemented protocol: token, `Sec-MS-GEC`, SSML, frames, streaming client, voice list, chunking |
| `src/lib/claude-tts/` | The same for Claude's Read aloud, which needs you signed in at claude.ai: the socket client, its messages, the voice list, and the WebM wrapper for its Opus audio |
| `src/lib/chatgpt-tts/` | The same for ChatGPT's Read aloud, which needs you signed in at chatgpt.com: its session, voice list and streaming client |
| `src/cli/sign-in/` | `bun run sign-in claude`: a window for claude.ai's sign-in that closes by itself, and the session and voices kept sealed for `narrate` |
| `src/lib/google-tts/` | The same for Gemini's Listen: voice list, protobuf messages, the channel that carries them, streaming client, the spoken word behind each mark |
| `src/lib/narration/narration.ts` | Narration contract, `[[cue]]` parser and timing |
| `src/cli/narrate.ts` | The `narrate` CLI: pre-renders and embeds page narration |
| `src/cli/narrate/` | Its parts: card reader, voice choice, clip export, embedding |
| `src/manim/` | `NarratedScene`, which times a Manim scene to an exported clip |
| `src/narration-runtime/` | The runtime embedded in narrated pages: buttons, tour panel, cue sync |
| `src/lib/narration/narration-host.ts` | The contract for an app that records pages' cards in the listener's voice |
| `src/narration-host/service.ts` | That app's Node half, bundled by `src/cli/build-host.ts` |
| `src/entrypoints/narration-live.content.ts` | Runs that runtime, live only, on pages the CLI never narrated |
| `src/lib/player/messages.ts` | The extension's message bus: one `@webext-core/messaging` protocol map, keyed by an enum |
| `src/lib/player/` | What travels on that bus: commands, statuses, player state and their zod schemas |
| `src/lib/word-timing/` | Estimates when each word is spoken, from the sound alone, for Claude and ChatGPT |
| `src/lib/voices/` | The cached voice lists or why one is missing, whose each voice is, the search and names they are shown by, and which voice speaks a text's language |
| `src/lib/narration/narration-bridge.ts` | The page's message bus: custom events between a narrated page and the bridge |
| `src/entrypoints/background/` | Header-rewrite rule, message routing, offscreen document |
| `src/entrypoints/offscreen/` | Player: streams audio into a `MediaSource`, tracks the spoken word |
| `src/entrypoints/popup/` | Svelte 5 UI with read-along highlighting |

## Tests

```sh
bun run test           # unit tests
LIVE=1 bun run test    # also hits the real services
bun run check          # type check, lint, tests, dead code
```

## Caveat

This uses an undocumented Microsoft endpoint by impersonating Edge. It can break whenever Microsoft
changes the checks, and it may conflict with their terms of use - use it on your own text, at your own
risk. If it stops working, re-run `research/probe.mjs` and compare against the current Edge build with
`research/unpak.mjs`; the research notes say what each check was last measured to be.

The same goes for Google's voices, which come from a private Google server. Its key is not in this repository:
`bun run build` reads the current one from Gemini's public page, so if it ever changes, the extension needs a new
build. `research/gemini.md` and `bun research/gemini-probe.mjs <folder>` are the ones to check there.

## Credits and license

Written by **Avi ([avi12](https://github.com/avi12))**, and licensed under the
[Apache License 2.0](LICENSE) - see [NOTICE](NOTICE) for the attribution that has to travel with any
distribution or derivative.

`research/edge-microsoft-voices/` is the exception: those files are Microsoft's own JavaScript, kept
unmodified as the evidence behind the research, and they are **not** covered by this project's license.
See [that directory's README](research/edge-microsoft-voices/README.md).

This project is not affiliated with, endorsed by, or sponsored by Microsoft.

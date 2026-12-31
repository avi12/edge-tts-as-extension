# What this is
Microsoft Edge's Read Aloud voices outside Edge, in three programs that share `src/lib/`. The extension also has Google Gemini's, Claude's and ChatGPT's:

| Program | Starts at | Runs in |
| --- | --- | --- |
| The extension | `src/entrypoints/` | Chrome (MV3): background, offscreen player, popup, two content scripts |
| The narration runtime | `src/narration-runtime/runtime.ts` | Any browser, inside every narrated page |
| The CLIs | `src/cli/*.ts` | Bun, on the author's machine |

Every file's role is in README.md's Layout table - keep it there, not here.

# Where to change what
| To change | Go to |
| --- | --- |
| What is sent to or read from Microsoft | `src/lib/edge-tts/` (`constants.ts` for versions and URLs, `ssml.ts`, `protocol.ts`), then `LIVE=1 bun run test` |
| What is sent to or read from Google | `src/lib/google-tts/` (`client.ts` for field numbers and limits, `voice-list.ts` for the voices, `gemini-page.ts` for what its page holds), then `LIVE=1 bun run test` |
| What is sent to or read from Claude | `src/lib/claude-tts/` (`constants.ts` for the socket and its parameters, `client.ts`, `session.ts` for the signed-in check, `webm-opus.ts`), then try it in a browser signed in to claude.ai (`research/claude.md`) |
| What is sent to or read from ChatGPT | `src/lib/chatgpt-tts/` (`constants.ts` for the addresses, `session.ts` for the token, `client.ts`, `voice-list.ts`), then try it in a browser signed in to chatgpt.com (`research/chatgpt.md`) |
| Which service speaks a voice | `src/lib/voices/voice-provider.ts` (told by the voice's name), its settings in `SPEECH_SERVICES` in `src/entrypoints/offscreen/stream-speech.ts` |
| A message inside the extension | key and signature in `src/lib/player/messages.ts`, schema in `src/lib/player/message-schemas.ts`, handler in `src/entrypoints/background/index.ts` or `src/entrypoints/offscreen/main.ts` |
| A message between a page and the extension | `src/lib/narration/narration-bridge.ts` - frozen, see Contracts |
| Statuses, commands | `src/lib/player/player-vocabulary.ts` |
| A field that several schemas share (voice, locale, rate, seconds) | `src/lib/speech-fields.ts` |
| Which voice speaks a text | `src/lib/voices/language.ts` (choice), `voice-names.ts` (display and search) |
| How voices are browsed by company and language | `src/lib/voices/voice-browser.ts`, shown by `popup/components/voice/VoicePicker.svelte` and `narration-runtime/ui/TourPanel.svelte` |
| A stored setting | `src/lib/settings.ts`, its key in `src/lib/storage-key.ts` |
| Playback of streamed audio | `src/entrypoints/offscreen/`: `player.ts` (state), `stream-speech.ts` (requests), `audio-buffer.ts` (`MediaSource`) |
| When a word is highlighted for a service that sends no timings | `src/lib/word-timing/`, run by `offscreen/word-estimator.ts` (`research/word-timing.md`) |
| What happens when a card plays | `src/narration-runtime/start-narration.ts` (controller), `narrated-card.ts` (cues), `engines/` (live or recorded sound) |
| How the tour panel or play button looks | `src/narration-runtime/ui/` |
| What `narrate` finds, picks or embeds | `src/cli/narrate/` |
| The session `narrate` needs for Claude's voices | `src/cli/sign-in/` (`bun run sign-in claude`), headers in `src/lib/claude-tts/node-socket.ts` |
| A site narrated pages live on | `src/lib/narration/narrated-sites.ts` |

# Contracts that must not break
Published pages carry an old copy of the runtime forever, and talk to whatever extension is installed. Changing any of these breaks them:
- The page bus: event namespace, `NarrationMessage` values and payload shapes
- The `data-narrat*` and `data-cue*` attributes, the `narration:cue` event, the embedded `#narration-data` JSON
- `globalThis.narrationHost`, for apps that embed narrated pages
- The external API other extensions call (`speak`, `pause`, `resume`, `stop`, `get-state`), storage keys, and the `narrate` flags and output

Also:
- The narration runtime and the bridge content script stay free of zod and other heavy imports: they ship inside every page, so they take types with `import type` only. `runtime-bundle.test.ts` fails if zod gets in. The runtime is about 111 KB, most of it Svelte's client
- Components in `narration-runtime/ui/` carry no `<style>`: Svelte would put it in the document head, which no shadow root reads. Each root adopts the hand-written `ui/styles/*.css` instead
- `src/lib/edge-tts/connection/node-socket.ts` is for Node and Bun only (it sets handshake headers), never imported by the extension
- `research/edge-microsoft-voices/` is vendored Microsoft source and `src/styles/cyberpunk.css` a vendored copy of `~/.claude/artifact-cyberpunk.css` (re-copy it, never edit tokens here) - never lint, refactor or edit either
- A text goes to Google only when the listener picked a Google voice, or the page or extension it comes from named one: `pickVoice` never swaps between providers
- A Claude voice needs the listener signed in at claude.ai: its cookies reach the socket only through a session rule (`background/header-rule.ts`), never stored, logged or sent anywhere else
- No voice is written in the code, not even as a fallback: each list, with its descriptions, is what the company's server sends, cached for a day (`src/lib/voices/voices.ts`). Only where Google has no words for a voice is its accent told by listening to it (`src/lib/google-tts/accent/`)
- ChatGPT reads in the account's own voice, so another one changes the account. Only a voice the listener picked may do that, in the popup or by a real click in a page's panel (`narration-bridge.content.ts` checks it): `reading.ts` drops one a page or an extension asks for by itself
- A voice picked in a page stays in that page's bridge, never in the settings, and the popup's next voice replaces it. The bridge tells pages by announcing itself again, which old runtimes understand too
- ChatGPT's access token goes only into the `Authorization` header of the request it was read for, never stored, logged or quoted in an error
- Google's key is never committed. `wxt.config.ts` reads it from Gemini's public page at build time, as `import.meta.env.GOOGLE_API_KEY`
- `keys/chrome.pem` signs releases and decides the extension's id. It is gitignored, and `bun run release` refuses to run without it

# Stack
- Bun is the package manager and runs the CLIs. `narrate` needs it: it reads pages with Bun's built-in `HTMLRewriter`. What `build:host` writes runs on Node
- WXT for the extension, with Svelte 5 (runes) added through `@sveltejs/vite-plugin-svelte` in `wxt.config.ts`. Anything that injects elements is Svelte: the popup and the narration runtime's UI. Everything else stays framework-free
- The popup builds on the tokens and classes of the cyberpunk skin; `popup/style.css` `@import`s it and the fonts, so the cascade order lives in CSS. Never hardcode a color that has a token
- 100% type safety, checked by tsrs (never `tsc`; Bun only strips types). `typescript` is the TypeScript 6 alias that svelte-check and the linter's parser still need. `tsconfig.svelte.json` is what makes tsrs read `.svelte` files
- All messaging goes through `@webext-core/messaging` - never `browser.runtime.sendMessage`, `onMessage` or ports by hand. Two protocol maps, each keyed by an enum: the extension bus and the page bus. The message type is the routing, so the background's and the player's keys stay distinct. The one exception is `browser.runtime.onMessageExternal`, which the library does not cover: other extensions keep the documented plain-object API, zod-validated on arrival
- Dependencies are a supply-chain risk: write a simple one ourselves, use what the platform or Bun already has, and keep the rest on their latest version
- `bun run dev` / `bun run dev:edge` run the shared ext-dev-server (`devserver.toml`): it opens ONE isolated browser and hot swaps every save into it. Never relaunch it to pick a change up, and never close a browser you did not open
- vitest for tests, beside the code they cover. It runs on Node, so a test for Bun-only code starts `bun` itself

# Types and zod
- Whatever crosses a boundary (messages, storage, service replies, embedded page data) has a schema: `fooSchema`, with `export type Foo = z.infer<typeof fooSchema>` right under it, never a hand-written twin. What never leaves its module, or holds functions, stays a TypeScript type
- The receiver parses (`fooSchema.parse(data)` in a message handler). A value used in place rather than as a parsed copy, e.g. a message's `sender`, is narrowed with `createGuard` (`src/lib/zod-guard.ts`)
- Schemas are precise `z.object`s: no `z.unknown`, `z.any` or `z.looseObject`, closed sets are `z.enum(SomeEnum)`, numbers carry their bounds

# Code style
- Use the `browser` namespace
- Use early returns for readability and maintainability
- Use functional programming
- Use async/await whenever possible. Never `void` a promise to drop it: `await` it, making the enclosing callback `async` if that is what it takes, and widening a callback type to `=> Promise<void>` where the awaiting has to happen at the real boundary. Ordering that must stay synchronous is not an excuse to drop a promise, only to move it: an MV3 background registers every listener first and awaits afterwards. Only two kinds of promise may be `void`ed, each with a comment saying which: a message that nothing may ever answer (`defineCustomEventMessaging` has no timeout, so a notification sent to a page with no narration runtime never settles - awaiting one would stall every other frame behind it), and a promise that resolves only when the whole job ends while the caller owes an answer about its start (the player's `speak`)
- Use DRY with separation of concerns, prioritizing readability
- Minimize indentations
- Use `for-of` instead of `.forEach`, and a plain `for` loop instead of `.reduce()`
- Use modern browser and CSS features
- Prefer semantic HTML elements (`button`, `nav`, `ul`/`li`, `section`, `header`, `footer`, `dialog`, `menu`, `output`, etc.) over `div`/`span` with a `role`; only add ARIA (`role`, `aria-*`) when no native element carries the semantics or state, and never add ARIA that merely restates what the element already means
- Avoid `window.` prefixes unless it increases readability
- Avoid `setTimeout` unless absolutely necessary
- Avoid comments unless absolutely necessary - prefer descriptive names; default to zero comments and rename variables/functions until they read like the comment would. Facts recovered by reverse engineering (where a value came from, why the server needs it) are the exception - keep those, short
- Don't use em dashes - use regular hyphens
- If a callback arrow function has a typed param, don't annotate the type explicitly
- In Svelte markup, a content tag never holds a ternary (`{isOn ? "on" : "off"}`) - use an `{#if}`/`{:else}` block, or a `$derived.by` with if/else for a value. A ternary inside an attribute or directive value is fine
- No blank line right after an opening tag or right before a closing one, `<script>` and `<style>` included
- Functions with 2+ params take a single destructured object param (`f({ a, b }: {...})`) so every argument is self-documenting at the call site. Reuse an existing/built-in type when one fits the object shape; only inline the object type when nothing fits - never invent a named type just to convert. EXEMPT (stay positional): key/value-style accessors where the first arg is a key/identifier and the second its value/operation/options, and runtime-positional signatures the caller controls (HOF callbacks `.map`/`.filter`/`.sort`/`.forEach`/`addEventListener`, Promise executors, event handlers with first param `e`, `browser.*` listener callbacks, external-library-dictated signatures)
- Avoid nested try/catch - flatten with early returns or extracted functions
- Validate loose data with zod, not hand-rolled checks: any multi-clause shape/range/format validation (typeof chains, `"x" in obj` guards, `Number.isFinite` + bounds combos, ad-hoc regex format tests on external/storage/message payloads) becomes a module-level zod schema + `safeParse`. Bounds come from the existing `SCREAMING_SNAKE_CASE` constants via `.min()`/`.max()`; reuse an existing schema before authoring one; a schema consumed only for its inferred type stays un-exported. Import `z` from `@/lib/zod` (jitless wrapper - MV3's extension CSP blocks the `new Function` probe zod runs otherwise). NOT zod material: single trivial checks, TS union narrowing of already-typed values, hot-loop arithmetic guards
- `safeParse` results take exactly two forms, chosen by what is consumed. Validity only: collapse immediately - `schema.safeParse(x).success` inline in the condition or into an `is`-prefixed boolean; never store the result object just to read `.success`. `.data`/`.error` consumed: store the result as `parsed` (`parsed<Subject>` when one scope holds several parses) and guard with `parsed.success`
- Inline one-off variables (assigned once, used once) when it stays readable - but NOT when the variable names a magic number/string or documents an otherwise opaque expression
- Extract an `if`/ternary/guard condition into a descriptive `is`-prefixed boolean variable rather than inlining the raw expression into the condition - the named boolean reads as the documentation
- Apply parallel modifications whenever possible
- Always prefer the `@/` path alias over parent-relative (`../`) imports. Same-directory `./foo` stays relative

# Naming conventions
- Variables and functions: `camelCase`, full words (no abbreviations)
- Module-level constants: `SCREAMING_SNAKE_CASE`
- Exception: event handler first parameter is always `e`

## Variable prefixes
- Element: `el` prefix (e.g. `elButton`)
- Index: `i` prefix (e.g. `iItem`), or bare `i` when iterating in a for loop/higher-order function
- Boolean: `is` prefix (e.g. `isLoading`), phrased positively (e.g. `isEnabled`, not `isDisabled` or `isNotEnabled`)

# Hardcoded values
- Strings and numbers that form a set (statuses, commands, message keys, event names, bounds), or that are compared or written in more than one place: an enum
- A single value with no siblings: a descriptive `SCREAMING_SNAKE_CASE` constant
- Not worth either: copy the user reads, a CSS class used once, a literal a library's own types already restrict

# CSS
- Use native CSS nesting - nest child and state selectors under their parent (`&:hover`, a nested `.child`) instead of repeating the parent in flat sibling rules
- Always respect `prefers-reduced-motion` - never ship an ungated transition/animation; add a `@media (prefers-reduced-motion: reduce)` override that removes the motion (smooth scrolling included)
- Never the `transform` shorthand - use the individual `translate`/`rotate`/`scale` properties
- Never hand-write vendor prefixes (`-webkit-` etc.)

# Storage
- Don't automatically persist to storage - rely on fallback values; only store what the user explicitly set (or a cache that saves a network round trip)
- Use WXT's storage API (`storage.defineItem` / `storage.getItem("local:KEY")`), not `browser.storage.local.*`
- Only use the `local:` or `sync:` storage areas - never `session:`

# UI copy
- No full stops at end of messages
- Informal tone

# Checks
`bun run check` runs all of these in order, in about 10 seconds. Run it after each modification:
- `bun run compile` - type-checks `.ts` and `.svelte` (svelte-check on tsrs), warnings included
- `bun run lint` - `avi12-lint`: oxlint, oxfmt, Svelte templates, stylelint and a text check, with rules from `avi12/lint-config` (`.oxlintrc.json`, `.oxfmtrc.json`, `.stylelintrc.json`). `bun run lint:fix` fixes and formats
- `bun run test` - `LIVE=1 bun run test` also hits the real Read Aloud service
- `bun run fallow` - dead code, duplication and complexity in what changed since `HEAD`. Clean up what it flags as newly unused (imports, helpers, exports, whole files) by hand

Rules for them:
- Never silence a rule with a comment. A narrow disable is acceptable only when a rule truly cannot be satisfied
- Never run `fallow fix`, and never `fallow dead-code`, whose full sweep reports the whole repo's inherited findings
- fallow is pinned (`package.json`). Never use `bunx fallow`, which fetches the latest - `bun run fallow` or `bunx --no-install fallow`
- An export used only within its own file loses the `export` keyword; never grow `.fallowrc.json`'s ignore lists. `unused-enum-members` only warns, because enums double as zod value sets

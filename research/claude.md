# How Claude's Read aloud works

Findings from claude.ai on 2026-12-24, read from the page while it spoke a reply, then confirmed by the
extension speaking through it in Edge. The page's speech code loads only when Read aloud is used, so it is
not in the scripts a fresh page loads.

The extension speaks through this service too: `src/lib/claude-tts/` holds the socket client, the messages
and the WebM wrapper.

## Who can use it

Only a signed-in account. A signed-out visit goes straight to `/login`, and a connection without the
session's cookies is refused (`403` from outside a browser, `1006` from an extension page).

`GET /api/account`, with the browser's cookies, has `email_address`, `full_name` and `display_name`, and no picture. The
popup shows a name, or else the address, with its initials.

To switch accounts the site's code opens `/logout` with `returnTo` set to `/login?from=logout&selectAccount=true`, so it
signs out first. The login address alone, with either parameter or both, sent a signed-in browser back to `/new`
(2026-12-30). Signing out through it was not tried.

## The socket

`wss://claude.ai/api/ws/text_to_speech/text_stream`, with these query parameters:

| Parameter | Value |
| --- | --- |
| `output_format` | `opus_48000_32` |
| `voice` | the `id` of a voice in the list below, e.g. `buttery` (the page's default) |
| `tts_speed` | `1.00` |
| `client_platform` | `web_claude_ai` |
| `speech_backend` | `claudeai-speech` |
| `organization_uuid` | the account's organization that chats |
| `language` | optional in the page's code, and without effect: the language is taken from the text |
| `low_priority` | optional, `1` |

The organization comes from `GET /api/organizations`: an array where the one with `chat` in `capabilities`
is the plan that speaks (an account can hold an API one beside it).

## The messages

The page sends two JSON text frames: `{"type":"text_chunk","text":"..."}` then `{"type":"close_stream"}`.
The service answers with binary frames, each one Opus packet, then one text frame,
`{"type":"SpeechComplete","audio_sent_ms":4800}`, and closes with code 1000.

The packets are 20 ms each (first byte `0x78`: CELT fullband, one frame, mono) and 57 to 94 bytes. A
MediaSource cannot play bare Opus, so each packet is wrapped in WebM (`webm-opus.ts`).

There are no word timings, so the extension estimates them (`word-timing.md`). The limit on how much text one
request takes was not measured.

## Probed on 2026-12-24 (from a signed-in tab)

| Asked | Answer |
| --- | --- |
| the five voices, English | each speaks, 100 to 120 packets for one short sentence |
| a voice that does not exist (`nope`) | speaks anyway, in a default: the id is never refused |
| Hebrew, French, German, Russian, Arabic, Japanese, Chinese, with no `language` | all speak: the five English voices read other languages too |
| `language` `he`, `en`, `xx` | no change, `xx` is not refused either |
| `tts_speed` 0.70, 1.00, 1.50 | speak, the audio shortens as the speed grows |
| `tts_speed` 0.50, 2.00, 3.00 | no packet, the socket closes with code 1003 |
| 6300 characters in one `text_chunk` | streams faster than real time, with no limit seen |

The page itself splits text at 800 characters, one `text_chunk` each, sends `{"type":"keep_alive"}` every
4 seconds while it waits, and on close code 4421 before any packet asks again without `speech_backend`.
Its other text frames are `{"type":"SpeechError","error_code":...,"limit":...}` and an
`{"type":"error","error":{...}}` envelope.

## The voices in the code

The socket has no voice list, but the page's start-up answer does (measured on 2026-12-29):

`GET /edge-api/bootstrap/<organization uuid>/app_start?statsig_hashing_algorithm=djb2&growthbook_format=sdk&include_system_prompts=false`

The voices are in `org_growthbook.features["3144359428"]`, a feature flag named by the djb2 hash of
`mobile_deedee_config`. Its value is `defaultValue`, unless one of its `rules` has a `force`. In it,
`speech_input.supported_languages` is an array of `{code, display_name, voices}`, and a voice is
`{id, display_name, gender, preview_url}`:

- 54 languages and about 110 voices. English has five: `buttery`, `airy`, `mellow`, `glassy`, `rounded`
- `en-IN` and `en-GB` repeat the five of `en`, so `voice-list.ts` keeps a voice once, under the first
- Other languages have their own, e.g. `he-a` and `he-b`, `zh-CN-rouhe` (柔和), `am-c` (ለስላሳ)
- `gender` is `female` or `male`, and may be missing. Nothing describes how a voice sounds

The answer holds account data too, so only that path is parsed and nothing else is kept. No voice is named
in the code: signed out, there are no Claude voices. The page keeps the picked voice and the speed in
`localStorage` (`claude-selected-voice`, `claude-voice-speed`).

## What an extension page needs

| | From an extension page |
| --- | --- |
| Cookies | **not sent** on the handshake, even for a host the extension has permission for and a `Lax` cookie |
| `Origin` | `chrome-extension://<id>` until a `declarativeNetRequest` rule sets it to `https://claude.ai` |
| `Cookie` | a rule can set it: the extension reads claude.ai's cookies (`cookies` permission) and keeps them in a session rule |
| Plain `fetch` with `credentials: "include"` | sends the cookies (the organization lookup works) |

`declarativeNetRequestWithHostAccess` only changes a request to a host the extension has permission for,
and the match pattern's scheme is literal: `wss://claude.ai/*` for the socket.

## The narrate CLI

Outside a browser nothing sends the session, and Cloudflare answers the organization lookup and the voice list
with its own check (`cf-mitigated: challenge`) to anything but a browser. The speech socket it lets through with
the session's cookies alone, with no browser `User-Agent` and without `cf_clearance` (measured from Node 26 by the
ide-code-walkthrough project, 2026-12-29). So a browser opens only to sign in:

1. `bun run sign-in claude` opens Edge or Chrome at claude.ai's own sign-in, in an ordinary window that nothing
   drives. An extension of ours, loaded into that window alone, closes it once the organization lookup answers.
   Chrome no longer loads one from the command line, so there the person closes the window
2. The same profile opens once more out of sight, on `/robots.txt`, to read the cookies, the organization and the
   voice list. They are sealed to the Windows account (DPAPI)
3. When `--voice` or a card names a Claude voice, `narrate` uses what was sealed: one socket for each clip, no browser

The profile stays in `~/.reverse-engineer-edge-tts/`, so a sign-in that still holds is read again with no window.
Running the command again also refreshes the voice list. Deleting that folder signs out. A check by Cloudflare is
never answered or worked around: the command says what happened and stops.
ChatGPT has no part in it yet: `narrate` does not speak with its voices.
Claude sends no word marks, so `narrate` spreads the words over the audio by letter count: enough to time
a cue, not to highlight.

## Not confirmed

- Whether the audio was audible was confirmed by ear only on the first reading
- The narrate CLI's sign-in with a real account (each part ran against a stand-in site only)
- How the five voices sound different, by ear
- This is a private Anthropic API: it can change or close at any time, and Anthropic's consumer terms forbid
  scripted access

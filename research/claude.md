# How Claude's Read aloud works

Findings from claude.ai on 2026-12-24, read from the page while it spoke a reply, then confirmed by the
extension speaking through it in Edge. The page's speech code loads only when Read aloud is used, so it is
not in the scripts a fresh page loads.

The extension speaks through this service too: `src/lib/claude-tts/` holds the socket client, the messages
and the WebM wrapper.

## Who can use it

Only a signed-in account. A signed-out visit goes straight to `/login`, and a connection without the
session's cookies is refused (`403` from outside a browser, `1006` from an extension page).

## The socket

`wss://claude.ai/api/ws/text_to_speech/text_stream`, with these query parameters:

| Parameter | Value |
| --- | --- |
| `output_format` | `opus_48000_32` |
| `voice` | one of five: `buttery` (the page's default), `airy`, `mellow`, `glassy`, `rounded` |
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

There are no word timings, so nothing is highlighted while Claude speaks. The limit on how much text one
request takes was not measured.

## Probed on 2026-12-24 (from a signed-in tab)

| Asked | Answer |
| --- | --- |
| the five voices, English | each speaks, 100 to 120 packets for one short sentence |
| a voice that does not exist (`nope`) | speaks anyway, in a default: the id is never refused |
| Hebrew, French, German, Russian, Arabic, Japanese, Chinese, with no `language` | all speak, so a voice has no language of its own |
| `language` `he`, `en`, `xx` | no change, `xx` is not refused either |
| `tts_speed` 0.70, 1.00, 1.50 | speak, the audio shortens as the speed grows |
| `tts_speed` 0.50, 2.00, 3.00 | no packet, the socket closes with code 1003 |
| 6300 characters in one `text_chunk` | streams faster than real time, with no limit seen |

The page itself splits text at 800 characters, one `text_chunk` each, sends `{"type":"keep_alive"}` every
4 seconds while it waits, and on close code 4421 before any packet asks again without `speech_backend`.
Its other text frames are `{"type":"SpeechError","error_code":...,"limit":...}` and an
`{"type":"error","error":{...}}` envelope.

## The voices in the code

The service has no voice list. The page holds its five names, and keeps the picked one and the speed in
`localStorage` (`claude-selected-voice`, `claude-voice-speed`), so `claude-voices.ts` holds them too.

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

Outside a browser nothing sends the session. `bun run sign-in claude` opens Edge or Chrome on a temporary
profile at claude.ai's own sign-in, waits until the cookies it holds pass the organization lookup, seals
them with the User-Agent to the Windows account (DPAPI, `~/.reverse-engineer-edge-tts/`) and deletes the
profile. `narrate` then puts them on the handshake as headers. Cloudflare may refuse an automated-looking
window: that is not worked around, and the sign-in then fails.
ChatGPT has no part in it: it reads out a reply it already holds, by id.
Claude sends no word marks, so `narrate` spreads the words over the audio by letter count: enough to time
a cue, not to highlight.

## Not confirmed

- Whether the audio was audible was confirmed by ear only on the first reading
- Whether the sign-in window gets past Cloudflare in the narrate CLI (written, not run end to end)
- How the five voices sound different, by ear
- This is a private Anthropic API: it can change or close at any time, and Anthropic's consumer terms forbid
  scripted access

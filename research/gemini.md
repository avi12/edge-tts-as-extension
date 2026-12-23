# How Gemini's Listen button works

Findings from the Gemini web app (`boq-gemini-web-uiserver`, build `tlZZnvZ56jI`) on 2026-12-22.
The button now sits in the response's "…" menu.

`gemini-probe.mjs` repeats the request from Node, signed out, and saves the audio. `gemini-channel.mjs`
holds the channel it talks through, and `gemini-protobuf.mjs` the wire format of the messages.

## Where the code lives

Both modules are public and load without an account. Get the URLs from the signed-out page and
swap the module name at the end (`m=…`).

| Module | What it holds |
| --- | --- |
| `vLefie` | the shared speech channel, and the microphone dictation client |
| `UE0P2d` | the text-to-speech request, the audio player, and the button (`tts-control-v2`) |

## What one click does

1. The page reads the user's saved voice (`ReadUserPreferences`, RPC `ESY5D`, preferences 61 and 62).
2. The reply is flattened to plain text. Tables become markdown rows.
3. The player opens a WebChannel and puts the whole request in its first GET.
4. The server streams MP3 frames. The player appends each to a `MediaSource` and starts on the first.
5. An end-of-data message closes the channel. The server does not close it by itself.

## Two switches, four routes

| | Streaming (flag `45428950`, and the browser plays MP3 through `MediaSource`) | Whole file |
| --- | --- | --- |
| Speech server (flag `45771385` on) | `/s3web/prod/streaming/channel` - **the route seen live** | `/$rpc/speech.s3.S3StubbyClientConnectorService/RunBlocking` |
| Gemini's own backend (flag off) | `GetTtsStream`, RPC `JLpPJe` | `GetTts`, RPC `XqA3Ic` |

Both flags default to off in the code, so the server turns them on per account.
The same flag that picks the speech server also picks its `beyond-a2a-narrator` service.

## The channel

`GET <host>/s3web/prod/streaming/channel` with these query parameters:

| Parameter | Value |
| --- | --- |
| `VER`, `CVER`, `RID`, `SID`, `t` | `8`, `22`, a random number, `null`, `1` |
| `X-HTTP-Session-Id` | `gsessionid` |
| `$httpHeaders` | the headers below, as `name:value\r\n` lines |
| `$req` | `count=N&ofs=0&req0___data__=<base64>&req1___data__=…` |

| | Signed in | Signed out |
| --- | --- | --- |
| Host | `speechs3proto2-pa.clients6.google.com` | `speechs3proto2-pa.googleapis.com` |
| `X-Goog-Api-Key` | `VVlN6d` from the page's config | the same |
| `X-Server-Timeout` | `600` | `600` |
| `X-WebChannel-Content-Type` | `application/x-protobuf` | the same |
| Account | cookies, `Authorization`, `X-Goog-AuthUser` | nothing |

The page moves messages past about 4 KB into follow-up POSTs. The server also takes them all in the
URL: 60 sentences in one GET came back as 256 s of audio in 42 s.

## The messages

Protobuf, one message per `reqN`. Field numbers are from the code, names are mine.

| Message | Fields |
| --- | --- |
| Setup | `1` service, `2` logging, `293000` { `2` { `1` locale, `2` = 1 } }, `294000` { `2` = `bard`, `16` = `bard-web` }, `471476236` { `3` locale, `4` voice } |
| Question (narrator only) | `471476236` { `1` = 1 (user), `2` what the user asked } |
| Speech | `27801516` { `1` text, `3` locale, `4` voice, `10` encoding: `8` MP3, `7` Opus in Ogg } |
| End | `3` = true |

Each response is `<length>\n[[id, ["<base64>"]]]`, holding `1` status (`1` done, `2` error), `2` error
code, `3` error text, and `28599812` { `1` audio bytes, `2` end of data }.

The audio is MP3, 24 kHz, mono, 64 kbps.

## Narrator or synthesizer

| | `beyond-a2a-narrator` | `synthesizer` |
| --- | --- | --- |
| Same text twice | different audio each time | identical bytes |
| Frames for the test sentence | 119 to 160 | 32 |
| First audio | 0.3 to 0.8 s | about 0.3 s |
| Takes the user's question | yes | no |

The live page received 123 and 128 frames for that sentence, which matches the narrator. Its first
audio came 0.7 and 1.0 s after the request.

## Voices

`GetAvailableVoices` (RPC `ehqUIc`) lists them. It needs a signed-in page: signed out it answers code 7.
The speech server itself accepts the names signed out, and quietly uses its default for a name it does not know.

| Id | Shown as | Gender | en-US | fr-FR | he-IL |
| --- | --- | --- | --- | --- | --- |
| `E22` (default) | Polaris | female | yes | yes | yes |
| `ursa` | Ursa | female | yes | yes | yes |
| `vega` | Vega | female | yes | yes | yes |
| `capella` | Capella | female | yes | yes | yes |
| `eclipse` | Eclipse | female | yes | yes | yes |
| `orbit` | Orbit | male | yes | yes | yes |
| `dipper` | Dipper | male | yes | yes | yes |
| `pegasus` | Pegasus | male | yes | yes | yes |
| `orion` | Orion | male | yes | yes | yes |
| `lyra` | Lyra | female | - | yes | yes |
| `nova` | Nova | male | - | yes | yes |
| `E20` | Flare | female | yes | - | - |
| `E5` | Glow | male | yes | - | - |

## What the server checks

| Sent | Result |
| --- | --- |
| API key, no `Origin`, no `Referer`, Node's own `User-Agent` | OK |
| API key with the page's headers | OK |

No cookie, token or origin was needed. The key was always sent, so what happens without it is untested.

## Dictation uses the same channel

The microphone button is the reverse direction: the service is `beyond-a2a-recognizer`, and recorded
audio goes up in extension `293101`. This was read from the code, not run.

## Not confirmed

- The other three routes were read from the code, not run
- The live request's own fields were not read. The layout comes from the code, and the server accepts it
- Per-word timings exist in the older route's messages, behind a switch that is off. The speech
  server route can ask for them (`27801516` field `31`), but the page ignores the answer
- This is a private Google API: it can change or close at any time

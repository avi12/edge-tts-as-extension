# How Gemini's Listen button works

Findings from the Gemini web app (`boq-gemini-web-uiserver`, build `tlZZnvZ56jI`) on 2026-12-22.
The button now sits in the response's "…" menu.

The extension speaks through this server too: `src/lib/google-tts/` holds the channel, the messages' wire
format and the client. `gemini-probe.mjs` repeats the page's own request through them, signed out, and saves
the audio.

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
URL, 11 KB of it at least.

The server closes the channel 45 seconds into a request, whatever is left of the text. English got through
about 5,300 characters by then, Chinese through 1,000 to 1,170. The extension sends 500 at a time.

## The messages

Protobuf, one message per `reqN`. Field numbers are from the code, names are mine.

| Message | Fields |
| --- | --- |
| Setup | `1` service, `2` logging, `293000` { `2` { `1` locale, `2` = 1 } }, `294000` { `2` = `bard`, `16` = `bard-web` }, `471476236` { `3` locale, `4` voice } |
| Question (narrator only) | `471476236` { `1` = 1 (user), `2` what the user asked } |
| Speech | `27801516` { `1` text, `3` locale, `4` voice, `10` encoding: `8` MP3, `7` Opus in Ogg, `31` = 1 for word timings } |
| End | `3` = true |

Each response is `<length>\n[[id, ["<base64>"]]]`, holding `1` status (`1` done, `2` error), `2` error
code, `3` error text, and `28599812` { `1` audio bytes, `2` end of data }.

The audio is MP3, 24 kHz, mono, 64 kbps.

### Without a locale

Leave out both locales, and the synthesizer finds the language from the text: for Hebrew, French, Spanish,
German, Italian, Dutch, Turkish, Russian and Japanese it named that language's voice, even when told `en-US`. It does need `294000` then,
or it answers with an error.

### Word timings

Only the synthesizer sends them. Each is a `28599812` { `5` { `2` { `3` position }, `3` kind: `1` where a word
starts, `2` where it ends, `4` seconds, a 64-bit float } }. The position counts Unicode characters, so an
emoji is one.

A pause belongs to the word after it: the first word of a sentence is timed up to 0.6 s before it is heard.
That gap stays the same through a text, so the times do not drift.

Not every mark is on the word being said (`src/lib/google-tts/spoken-word.ts` corrects them):

- A quote that opens a sentence is marked itself, not its word: `"Hello" she said.` gives 0-1 and 6-7. In Hebrew
  a bracket does the same. Inside a sentence, `She said "Hello"` marks Hello
- After a backtick each mark is one character late: 6-9 for the npm in ``Use `npm run` now``. `*` and `#` do not
  cause it
- Some words get no mark, "said" in the first example for one
- Chinese is marked character by character in places
- One Thai sentence repeated for more than 26 seconds is marked twice over, the second time from there on. An
  ordinary Thai text of 36 seconds is not

## Narrator or synthesizer

| | `beyond-a2a-narrator` | `synthesizer` |
| --- | --- | --- |
| Same text twice | different audio each time | identical bytes |
| Frames for the test sentence | 119 to 160 | 32 |
| First audio | 0.3 to 0.8 s | about 0.3 s |
| Takes the user's question | yes | no |
| Word timings | no | yes |
| Speed (`27801516` field `7`, a 32-bit float) | ignored | ignored |

The extension uses the synthesizer, for its word timings. Nobody compared by ear whether a voice sounds the
same in both.

The live page received 123 and 128 frames for that sentence, which matches the narrator. Its first
audio came 0.7 and 1.0 s after the request.

## Voices

`GetAvailableVoices` (RPC `ehqUIc`) lists them. It needs a signed-in page: signed out it answers code 7.
The speech server itself accepts the names signed out, and quietly uses its default for a name it does not know.
The table is Gemini's list. The synthesizer also speaks English as `lyra` and `nova`, but French as `E22`,
`E20` or `E5` came back in the `orbit` voice, and Hebrew in an older one that has no name here.

| Id | Shown as | Gender | Accent in English | en-US | fr-FR | he-IL |
| --- | --- | --- | --- | --- | --- | --- |
| `E22` (default) | Polaris | female | British | yes | yes | yes |
| `ursa` | Ursa | female | American | yes | yes | yes |
| `vega` | Vega | female | American | yes | yes | yes |
| `capella` | Capella | female | British | yes | yes | yes |
| `eclipse` | Eclipse | female | American | yes | yes | yes |
| `orbit` | Orbit | male | American | yes | yes | yes |
| `dipper` | Dipper | male | American | yes | yes | yes |
| `pegasus` | Pegasus | male | American | yes | yes | yes |
| `orion` | Orion | male | American | yes | yes | yes |
| `lyra` | Lyra | female | American | - | yes | yes |
| `nova` | Nova | male | American | - | yes | yes |
| `E20` | Flare | female | American | yes | - | - |
| `E5` | Glow | male | American | yes | - | - |

### Accents

The server does not say what accent a voice has. Without a locale it calls all of them `en-us`, even a name it
does not know. So the accents were measured, on two texts full of R sounds:

- An American R pulls the third formant down onto the second, and a British speaker drops most of those Rs. In
  Polaris and Capella that shows in under 3% of the frames, in the others in 16 to 30%. Orbit is the exception
  with 5 to 7%. A few of Microsoft's American voices score that low too, so this test alone does not settle it
- Compared by sound (MFCCs aligned with DTW) with 54 recordings whose locale is known (24 Microsoft voices, and the ten
  any-language voices asked for `en-GB`, `en-AU` and `en-IN`), Polaris and Capella come out
  nearest to `en-GB` and the other eleven, Orbit too, to `en-US`. The same test got 52 and 51 of those 54 right.
  Its mistakes were between `en-GB` and `en-AU`, and a child's voice
- Gemini's app used to describe its voices, and Capella was "British Accent" there
  ([9to5Google, August 2024](https://9to5google.com/2024/08/15/gemini-live-rolling-out/)). Polaris came later, and
  by ear it is British too

The three voices Google has no words for are listened to by the popup, once, and their accent kept with the list
(`src/lib/google-tts/accent/`). The method is Edge Plus's: in a sentence full of stressed vowels before an R, how much
is left where the third formant is without one.

Asked for `en-GB`, `en-AU` or `en-IN`, the ten voices that read any language change their accent to it. `E22`, `E20`
and `E5` give way to another voice there.

## What the server checks

| Sent | Result |
| --- | --- |
| API key, no `Origin`, no `Referer`, Node's own `User-Agent` | OK |
| API key with the page's headers | OK |
| API key, `Origin` of an extension | OK, and `Access-Control-Allow-Origin` names that origin |
| No API key, or a wrong one | `200`, then nothing until the server closes the channel after a minute |

No cookie, token or origin was needed. Because any origin is let in, an extension needs no host permission for it.

## Gemini Live's own voice list (2026-12-24)

Reported by the gemini-live-windows session, not read here. The "Select voice" picker of
`gemini.google.com/glic` makes the same `ehqUIc` call each time it opens, with `fetch`. The answer, in the
`wrb.fr` row, is `[[voice, ...], [id, "en", opening line]]`, and a voice is
`[id, "en", name, description, [sample lines], gender, closing line, false, false]`.

- It held 10 voices: Flare, Glow, orbit, eclipse, ursa, orion, vega, capella, dipper, pegasus. Polaris,
  lyra and nova were absent, though Polaris was listed while it was the voice in use
- The voice in use came first, and the order of the others changed between openings
- The Gemini app on a Pixel 10, read off the screen with ids unknown, listed Flare, Koda, Polaris, Glow,
  Equinox, Horizon, Eris, Mist, Ursa, Axis and Vega, with Koda, Equinox, Horizon, Eris, Mist and Axis marked
  "New". So the list differs by surface and changes over time

### The language asked for decides the list (2026-12-29)

Found by the Edge Plus session, and the arguments the extension sends then run here, each in one signed-in account:

| Argument | Voices |
| --- | --- |
| `["en-US",true]` | all 13 of the table |
| `[]`, and by Edge Plus `en-GB`, `he`, `fr`, `de`, `es`, `ja`, `ar`, `hi` | 11: without Flare and Glow |
| `["en"]`, and by Edge Plus `en-US` | 11: without Lyra and Nova |

So `true` behind the language is what brings every voice. One that `[]` leaves out was taken for English only until
2026-12-29. Now all are listed for any language, as Code Walkthrough does: they do read it, though not always in
their own voice (below).

The fourth cell describes the voice, such as "Energetic · Deeper voice" for Orbit. Flare, Glow and Polaris have an
empty text there. The words depend on the language too: Capella is "British Accent · Higher voice" for `en-US`, but by
Edge Plus "Serene · Higher voice" for `en` and `en-GB`. So both are asked for, and their words joined.

The extension asks for both lists in one request (`src/lib/google-tts/voice-list.ts`), a POST to
`/_/BardChatUi/data/batchexecute?rpcids=ehqUIc`:

- `f.req` is `[[["ehqUIc","[\"en\",true]",null,"words"],["ehqUIc","[\"en-US\",true]",null,"accents"]]]`. The last
  text is free, and comes back at the end of its answer's row
- `at` is `SNlM0e` from the HTML of `/app`, which is there for a signed-in account only
- The page's other parameters (`bl`, `f.sid`, `hl`, `rt`) are not needed. Without `rt` the reply is one JSON array
  behind `)]}'`

Gemini lists Polaris for every language, but it is a voice of its own in English only. By Edge Plus's measurement
Polaris, Flare and Glow are one and the same voice in Hebrew, byte for byte, and Orbit's in French.

## Dictation uses the same channel

The microphone button is the reverse direction: the service is `beyond-a2a-recognizer`, and recorded
audio goes up in extension `293101`. This was read from the code, not run.

## Not confirmed

- The other three routes were read from the code, not run
- The live request's own fields were not read. The layout comes from the code, and the server accepts it
- This is a private Google API: it can change or close at any time

# How ChatGPT's Read aloud works

Findings from chatgpt.com on 2026-12-29, measured from a signed-in page, except where a line says otherwise.
The extension speaks through the same service: `src/lib/chatgpt-tts/`.

## Who can use it

Only a signed-in account. From an extension page of a signed-out browser every address below answers `401`
with JSON, not a Cloudflare check, so no `Origin` rule is needed.

`GET /api/auth/session`, with the browser's cookies, answers `{"accessToken":...,"account":{"id":...},...}`,
and `{}` when signed out. The token goes in `Authorization: Bearer` on everything under `/backend-api/`. The
extension asks for it before each request and never keeps it.

The same answer has the account's `user.email` and `user.name`. `GET /backend-api/me` with the token has the full `name` and `picture`, an
address on another server (`cdn.auth0.com` for one account) that sends no CORS headers. The popup shows the
name, or else the address, and the picture.

To switch accounts the site opens `/auth/login?next=%2F%3Faccount_switch%3Dtrue%26account_switch_login%3Dadd_account`.
Signed in, that reached the login form after some seconds of "Switching accounts", in a visible tab only
(2026-12-30). The sign-in after it was not tried.

## The voices

`GET /backend-api/settings/voices` answers with the account's voice and all there are:

```json
{
  "selected": "fathom",
  "voices": [
    {
      "voice": "fathom",
      "name": "Arbor",
      "description": "Easygoing and versatile",
      "accent": "English (United Kingdom)",
      "gain_db": null,
      "preview_url": "...",
      "bloop_color": "..."
    }
  ]
}
```

| `voice` | `name` |
| --- | --- |
| `fathom` | Arbor |
| `vale` | Vale |
| `juniper` | Juniper |
| `maple` | Maple |
| `glimmer` | Sol |
| `orbit` | Spruce |
| `breeze` | Breeze |
| `ember` | Ember |
| `cove` | Cove |

No gender is given.

## The speech

`POST /backend-api/read-aloud/synthesize?format=mp3` with `{"text":"..."}`, at most 4096 characters.

| | |
| --- | --- |
| Answer | `200`, `audio/mpeg`, streamed, starting with an `ID3` tag |
| First bytes | after 0.75 seconds |
| Speed | always normal, so the player speeds the audio up itself |
| Word timings | none, so the extension estimates them (`word-timing.md`) |
| Voice | the account's selected one, whatever voice the request names |

## Picking a voice

Since the request's voice is ignored, the picked one has to become the account's:
`PATCH /backend-api/settings/account_user_setting?feature=voice_name&value=<voice>` with the header
`ChatGPT-Account-ID: <account.id>`. This was read from the site's code by the Edge Plus project, not run by us.

It changes the voice of the listener's ChatGPT everywhere, so the extension sends it only when a picked ChatGPT
voice is about to read and `selected` is another one. If it is refused, nothing is read.

## Not confirmed

- The `PATCH`: never run, neither by us nor by Edge Plus. That includes whether the very next speech request
  already uses the new voice
- Speech from a signed-in extension page: only the signed-out `401` was measured there
- Whether the 4096 limit counts characters or UTF-16 units. The extension counts UTF-16 units, which are never
  fewer
- How often it can be asked before a `429`
- This is a private OpenAI API: it can change or close at any time

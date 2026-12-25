# Live rooms protocol

One Node process (`node server/index.mjs`, `pnpm run server`) serves the built game (`dist/`) and this API from one origin, so there is no CORS. Env: `PORT` (default 8787), `ROOM_TTL` (seconds idle before a room is deleted, default 7200). Tunables (max players, name length, rate limit, windows) are in the `CONFIG` object at the top of `server/rooms.mjs`. State is in memory: a restart loses every room.

**Trust model.** This is a demo. The server validates shape and ranges of what phones report, not the sim: a determined player can post any score. Room state (including every player's id) is readable by anyone who knows the room code. Only `hostToken` is secret.

All bodies are JSON (`content-type: application/json`, max 4 KB). Errors are `{ "error": "<code>" }` with the HTTP status. Rate limit: 60 requests per 10 s per IP (the LAST X-Forwarded-For entry, which the Render proxy appends; earlier entries are client-supplied and ignored) -> 429 `rate_limited`.

## Endpoints

| Method and path | Body | Success | Errors |
|---|---|---|---|
| `GET /healthz` | | `{ok:true, rooms:n}` | |
| `POST /api/rooms` | none | 201 `{code, hostToken, seed}` | 503 `too_many_rooms` |
| `GET /api/rooms/:code` | | 200 room state | 404 `room_not_found` |
| `GET /api/rooms/:code/events` | | SSE stream (below) | 404 |
| `GET /api/rooms/:code/events?playerId=ID` | | SSE stream, marks that player connected while open | 404 `player_not_found` |
| `POST /api/rooms/:code/join` | `{name, playerId?}` | 200 `{playerId, floor, seed, state}` | 404, 409 `room_full`, 409 `already_started` |
| `POST /api/rooms/:code/start` | `{hostToken}` | 200 room state (lobby -> running) | 403 `bad_host_token`, 409 `not_in_lobby`, 409 `no_players` |
| `POST /api/rooms/:code/finish` | `{hostToken}` | 200 room state (running -> finished) | 403, 409 `not_running` |
| `POST /api/rooms/:code/progress` | `{playerId, day, total, tier, ranked, net, stats:{health,morale,education}, ended, features, weekStyle?}` (`features` = 9 finite numbers, the player's style-profile vector; `weekStyle` = style name the phone used for the latest week, or null) | 200 `{ok:true}` | 400 `bad_progress`, 404 `player_not_found`, 409 `not_running` (lobby, or finished by the host) / `already_ended` / `day_went_back` |

| `POST /api/rooms/:code/week` | `{playerId, week}` (week 2..5) | 200 `{week, features}` | 400 `bad_week`, 404 `player_not_found`, 409 `not_running` (lobby, finished by the host, or finished by itself and this player has ended) |

**Room style reading.** The month adapts its random shocks from week 2 to the *room*, never to one player. Before the `nextDay` that begins week w, every phone calls `/week`. The first call for a week freezes the mean of the latest `features` of all players who have reported (players whose vector is all zeros, i.e. no choices yet, are ignored; `features: null` if none remain); every later call returns the same frozen vector. The server never classifies: each phone runs the shipped model on that vector (`classifyFeatures`), so all phones pick the same style. A phone keeps retrying about once a second while the room is live; only a gone room (404) or a room that is closed to it (409) makes it use `balanced`, and it then reports that as `weekStyle` (also in each player of the room state), so a mismatch is visible.

Codes are 4 uppercase letters from `ABCDEFGHJKMNPQRSTUVWXYZ` (no I, L, O). `:code` is case-insensitive. The host reads the QR URL as `<origin>/?room=<code>`.

### Join
- `name` is trimmed, control and format characters stripped, whitespace collapsed, cut to 16 characters; an empty name becomes `Player`; a name already in the room (case-insensitive) becomes `Name 2`, `Name 3`...
- Max 8 players; floors are 1..8 from the bottom, the lowest free number, never reused or changed.
- A known `playerId` (rejoin) returns the same floor, name and last progress and works in any phase. A new player is accepted only in `lobby`.
- `seed` is the same for everyone: server-picked integer in 1..99998 (same range as the game's `randomSeed()`).

### Progress
The phone computes the score with `scoreRun` and reports after every day and at the end. Fields: `day` int 0..99, `total` int within +/-10,000,000, `tier` `'finished'|'rent'`, `ranked` bool (false for Tweak-tuned runs), `net` number (money saved), `stats` each 0..100, `ended` bool. Accepted while the room is `running`, and after it finished by itself (see below); never after `ended:true`, never with a lower `day` than the last report.

## Room state (what every client receives)

```json
{
  "code": "KQRT", "phase": "lobby | running | finished", "seed": 4242,
  "players": [{ "id": "a1b2...", "name": "Amal", "floor": 1, "joinedAt": 1760000000000,
                "day": 3, "total": 500, "tier": "finished | rent", "ranked": true, "net": 1000,
                "stats": { "health": 60, "morale": 55, "education": 50 }, "ended": false, "connected": true }],
  "standings": ["player id", "..."]
}
```

- `players` is in join order. Before the first report a player is `day 0, total 0, tier "finished", ranked true, stats 0, ended false`.
- `standings` lists player ids best first: players who played the whole month (`ended`, not `rent`), then players who have not ended (still playing, or stopped when the host finished), then `rent`; inside each group higher `total`, ties by lower floor; ranked players first, then unranked players (`ranked:false`) by floor. Mirrors `compareScores` in `src/sim/score.ts`; the implementation is `standings()` in `server/rooms.mjs`.
- `connected` is true while the player's SSE stream is open or they joined, sent progress or had a stream close in the last 20 s.
- `phase` becomes `running` on host start, and `finished` in one of two ways:
  - **The host posts `/finish`.** Final: `/progress` and `/week` answer 409 `not_running`.
  - **By itself**, once at least one player has ended and every other player has either ended or been away (no open stream, not seen) for `awayGraceMs` (3 minutes; longer than the 20 s behind `connected`). A backgrounded phone therefore holds the room open for that long. The server checks on every change and on its 5 s sweep, and broadcasts the finish. A player who had not ended can still come back: `/progress` and `/week` keep working for them, `standings` update and are broadcast, and the phase stays `finished`. Week readings already frozen stay frozen.

  The state does not say which of the two happened.
- The host token is never in any state.

## SSE
`GET /api/rooms/:code/events` (optionally `?playerId=`) replies `text/event-stream`. First line `retry: 2000`. Immediately after, and after every change (join, start, progress, finish, a stream opening or closing, a `connected` flag timing out), one event:

```
event: state
data: <the full room state JSON>
```

Comment lines `: ka` every 15 s keep proxies open. `Last-Event-ID` is not used: every event is a full snapshot, so a reconnect (EventSource does it automatically) just gets the current state.

### Opening the stream as a host (no player)
Omit `playerId`: `new EventSource('/api/rooms/KQRT/events')`. A host does not need the token to watch, only to `start` and `finish`. Keep `hostToken` from `POST /api/rooms` in memory or `sessionStorage` and never put it in the QR or the URL.

## AI proxy: family talks back

The browser never holds an AI key. It calls the server, which calls the Anthropic Messages API. Code: `server/ai.mjs` (proxy, system prompt, limits), `server/aiTone.mjs` (scripted tone check and word lists).

Env (all optional, read by the server only): `ANTHROPIC_API_KEY` (unset = AI off; set it in the Render dashboard, `render.yaml` lists it with `sync: false`), `AI_MODEL` (default `claude-sonnet-5-5`), `AI_BASE_URL` (default `https://api.anthropic.com`; the smoke test points it at a fake).

| Method and path | Body | Success | Errors |
|---|---|---|---|
| `GET /api/ai/status` | | 200 `{enabled:boolean}` (true only when a key is set; never reveals key or model) | |
| `POST /api/ai/line` | `{kind, lang, context}` | 200 `{text, source:'ai'}` | 400 `bad_json`/`bad_body`/`bad_kind`/`bad_lang`/`bad_context`/`too_large`, 429 `rate_limited`, 502 `upstream`/`tone`, 503 `ai_disabled`, 504 `timeout` |

`kind`: reaction, evening, ticker, moment, letter. `lang`: ar (Egyptian colloquial), en. `context` keys (others dropped): day, speaker, choiceTitle, choiceLabel, shocks[], events[], money, debt, stats{health,morale,education}, ending, style (saver|borrower|spender|balanced), hard. Strings <= 200 chars, arrays <= 6 items, numbers finite; anything else is 400. Body cap 16 KB.

Every non-200 answer is `{error}` and the client shows its scripted line. The upstream call is aborted after 2.5 s (504). A model line that fails the tone check is 502 `tone`. Rate limit: 240 requests per minute per IP on `/api/ai/line` (a room shares one wifi IP). Global cap on upstream calls: 1500 per rolling hour (env `AI_HOURLY_CAP`), over it 503 `ai_busy`; cache hits do not count. A reply cut off at max_tokens is 502 `truncated` and not cached. `speaker` must be one of hanan, mahmoud, youssef, teta, mariam, kareem, tamer; `ending` must match `[a-z0-9_-]{1,32}` (an ending id). Identical kind + lang + context share one upstream call and return the same text for 10 minutes (in memory), so a room's phones see the same ticker.

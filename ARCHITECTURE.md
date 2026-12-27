# Krikbuzz Live — Architecture

A simple overview of how the app works, its MongoDB data model, and key trade-offs.

## Diagram

```text
  Browser / PWA (React.js + Tailwind + ws client)
          │                         │
          │ HTTP (REST + Bearer)    │ WebSocket (/ws?matchId=<id>&since=<seq>)
          ▼                         ▼
  Node.js + Express.js + ws Server(s)
     │                    │                      │
     │                    │ (if scaling out)     │ (async / non-blocking)
     ▼                    ▼                      ▼
  MongoDB          Redis Pub/Sub            Gemini API
  (users, balls,   (fan-out across          (commentary, Q&A,
   predictions,     multiple Node            moderation,
   chat, events)    instances)               innings summary)
```

## How Real-Time Sync Works

1. Every ball increments an integer `seq` and is saved before broadcast.
2. Connected clients on `/ws?matchId=<id>` receive each ball immediately (`{ type: "ball", seq, ball }`).
3. On reconnect, the client sends its last `seq` (`/ws?matchId=<id>&since=<seq>`). The server queues incoming live events, replays missed balls strictly in ascending `seq` order, then flushes the queued live events.
4. When `REDIS_URL` is set, events are published to `krikbuzz:room:<matchId>` and `krikbuzz:summaries` with an `originId` so multiple Node.js instances broadcast to their own clients without duplicates.

## Data Model (MongoDB)

Database: `krikbuzz_live` (when `MONGODB_URI` is unset, the same shapes run in a temporary in-memory JS store).

- **`users`** — `_id`, `username`, `email`, `passwordHash`, `passwordSalt`, `role` (`fan` | `admin`), `teamCode`, `points`, `streak`, `correctPicks`, `totalPicks`
- **`sessions`** — `_id` (Bearer token), `userId`, `expiresAt` (TTL index)
- **`match_snapshots`** — `_id` (`matchId`), `seq`, `cycle`, `state` (current scoreboard, batters, bowlers, overs, chat preview)
- **`balls`** — `_id`, `matchId`, `seq`, `cycle`, `overLabel`, `outcome`, `runs`, `isWicket`, `isExtra`, `bowler`, `batter`, `headline`, `text`, `aiEnhanced`, `timestamp`
- **`over_predictions`** — `_id`, `matchId`, `cycle`, `userId`, `innings`, `over`, `bucket` (`0-5` | `6-10` | `11+`), `actualRuns`, `pointsDelta`, `status` (unique per fan/cycle/over)
- **`predictions`** — `_id`, `matchId`, `userId`, `targetBallKey`, `pick`, `actual`, `pointsDelta`, `status`
- **`chat_messages`** — `_id`, `matchId`, `seq`, `userId`, `author`, `teamCode`, `text`, `moderated`, `timestamp`
- **`sync_events`** — `_id`, `matchId`, `seq`, `type`, `payload`, `timestamp` (capped ring for replay)

## Trade-Offs

- **MongoDB + in-memory fallback:** Persistent storage lives in MongoDB (`MONGODB_URI`). If `MONGODB_URI` is missing, a simple JS in-memory fallback lets the app run without crashing, though data resets on restart.
- **Native `ws` over Socket.IO:** Smaller protocol overhead and direct control over ordered `since=<seq>` replay buffering.
- **Single simulator owner (`SKIP_SIMULATOR=true` on extra nodes):** Keeps ball `seq` values strictly ordered across scaled Node.js instances without distributed locks.
- **Non-blocking AI calls:** Live deliveries broadcast immediately; AI commentary and innings summaries run in the background so LLM latency or quota limits never slow down the scoreboard.
- **In-memory chat rate limiter:** Fast and simple (`5` messages / `10s`) on one instance; move the counter to Redis when running many instances.
- **Browser-local notifications (no VAPID server):** Easy opt-in wicket alerts with no push-key backend; alerts fire while the app/tab is open.
- **Bearer tokens in React memory:** Safer against `localStorage` XSS, at the cost of signing in again after a full page reload.

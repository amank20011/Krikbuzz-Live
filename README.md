# Krikbuzz Live

A real-time, mobile-first cricket match centre with live ball-by-ball updates, reconnect catch-up, over predictions, leaderboard, moderated fan chat, AI commentary, grounded Q&A ("Ask the match"), wicket alerts, and offline scorecard support.

## Tech Stack
- **Frontend:** React.js, Vite, Tailwind CSS, Web Speech API (voice Q&A), PWA (`vite-plugin-pwa`)
- **Backend:** Node.js, Express.js
- **Database:** MongoDB (`MONGODB_URI`) *(uses a temporary in-memory JS store only when `MONGODB_URI` is not set)*
- **Real-time:** Native WebSockets (`ws`)
- **Scale-out (optional):** Redis Pub/Sub (`REDIS_URL`) across multiple Node.js instances
- **AI:** Gemini (`@google/genai`)

## Setup

```bash
npm install
cp .env.example .env
# Add MONGODB_URI and GEMINI_API_KEY in .env (REDIS_URL is optional)
npm run dev
```

Open `http://localhost:3000`.
- Demo match id **`demo`** runs automatically (one ball every `2.8s`, loops forever).
- Health check: `GET http://localhost:3000/api/health` → `{ "status": "ok", ... }`

### Production

```bash
npm run build
NODE_ENV=production npm start
```

### Scale Out Across 2 Node.js Instances (Redis Pub/Sub)

Start a Redis server, then run two Express/WebSocket instances pointing to the same `REDIS_URL` and `MONGODB_URI`:

```bash
# Terminal 1 (primary simulator node)
PORT=3000 WS_NODE_ID=node-a REDIS_URL=redis://localhost:6379 MONGODB_URI=... npm start

# Terminal 2 (secondary WebSocket node)
PORT=3001 WS_NODE_ID=node-b SKIP_SIMULATOR=true REDIS_URL=redis://localhost:6379 MONGODB_URI=... npm start
```

## Environment Variables (`.env.example`)

- `GEMINI_API_KEY` — Gemini API key for AI commentary, Q&A, chat moderation, and innings summary
- `APP_URL` — Public URL of the app
- `MONGODB_URI` — MongoDB connection string (Atlas or local `mongod`)
- `MONGODB_DB` — Database name (default: `krikbuzz_live`)
- `REDIS_URL` — Optional Redis URL for multi-instance WebSocket fan-out
- `ADMIN_EMAIL` — Email that receives `admin` role on signup
- `ADMIN_API_KEY` — Optional secret accepted via `x-admin-key` header on admin routes

## Test Logins & Roles

No default accounts or passwords are hardcoded.

- **Fan (`role: "fan"`):** Sign up via the UI (**Sign in → Create account**) or `POST /api/auth/signup` with `{ "name", "email", "password" }`, then log in at `POST /api/auth/login`.
- **Admin (`role: "admin"`):** Set `ADMIN_EMAIL` in `.env` and sign up with that email (or pass `x-admin-key: <ADMIN_API_KEY>` on HTTP admin routes such as `POST /api/matches/:id/simulate`).

Auth tokens are Bearer tokens (`Authorization: Bearer <token>`) and are stored in React memory only.

## Main API & WebSocket Endpoints

- `GET /api/health`
- `POST /api/auth/signup`, `POST /api/auth/login`
- `GET /api/matches`, `GET /api/matches/:id/balls?since=<seq>`
- `WS /ws?matchId=<id>&since=<seq>` — replays missed balls in order, then streams live `{ "type": "ball", "seq", ... }`
- `POST /api/matches/:id/predictions` (`{ innings, over, bucket }`: `0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/leaderboard`
- `POST /api/matches/:id/chat` (`429` rate limit, `422` moderation block)
- `POST /api/matches/:id/ask` (`{ question }` → `{ answer }`)
- `GET / POST /api/matches/:id/innings-summary`
- `POST /api/matches/:id/simulate` *(admin only)*

## Feature Status

- **Mandatory (M1–M7):** Done — Auth & roles, live feed with `seq`, WebSocket fan-out + ordered replay catch-up, over predictions + leaderboard, rate-limited & moderated fan chat, AI commentary + grounded "Ask the match", responsive accessible UI.
- **Good to have (G1–G2):** Done — Redis Pub/Sub multi-instance WS hub (`REDIS_URL`), AI innings summary with 3 highlights.
- **Bonus:** Done — Opt-in wicket push notifications, offline scorecard PWA (manifest, service worker, icons, install prompt), voice "Ask the match" (dictation + read-aloud).

## AI Usage Log

All AI calls run on the server using `@google/genai` (`gemini-helium`, `thinking_level: "minimal"`, `store: false`):

1. **Ball commentary** — One line generated from single-delivery data only; runs asynchronously so it never blocks the live feed.
2. **Ask the match** — Answers questions using stored match data only and refuses anything the data cannot answer.
3. **Chat moderation** — Fast regex precheck plus Gemini JSON check; abusive messages return HTTP `422`.
4. **Innings summary** — Generates a recap with 3 factual highlights when an innings ends.
5. **Rate-limit safety** — Tracks Gemini `429` cooldown windows so quota errors never stall live scores.

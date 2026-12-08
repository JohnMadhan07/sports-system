# Sports System

Verified badminton ratings, tournaments and leagues for the Chennai circuit.
The MVP covers ranked **Doubles** and **Mixed Doubles**, with each player shown as a
grade (A–E) plus a number (for example `C · 1612`), computed with Glicko-2.

See [docs/MVP-SPEC.md](docs/MVP-SPEC.md) for scope, [docs/RATING-ENGINE.md](docs/RATING-ENGINE.md) for how ratings work, and [docs/BUILD-PLAN.md](docs/BUILD-PLAN.md)
for the 7-day build plan and progress.

## Stack

| Layer    | Choice                                         |
| -------- | ---------------------------------------------- |
| Postgres | Neon (Singapore region), via `pg`              |
| Express  | Express 5 API under `/api`                     |
| React    | React 19 + Vite + Tailwind CSS, PWA            |
| Node     | Node 22+, TypeScript                           |
| Hosting  | Vercel: static client + Express as a function  |
| Payments | Razorpay (not wired yet)                       |

## Getting started

```bash
cp .env.example .env    # paste the Neon pooled connection string into DATABASE_URL
npm install
npm run dev             # web on http://localhost:5173, API on http://localhost:3001
```

Vite proxies `/api/*` to the Express server in development, so the client always
calls relative `/api/...` URLs.

Other scripts: `npm run build`, `npm run typecheck`, `npm run lint`, `npm test`.

### Database migrations

SQL files in `server/migrations/` are applied in name order and recorded in `schema_migrations`:

```bash
npm run migrate          # uses DATABASE_URL from .env
```

`npm test` runs unit tests; set `TEST_DATABASE_URL` to a migrated throwaway database to also run the API
integration test.

### Login (phone OTP)

No SMS provider is wired yet. With `SMS_PROVIDER` unset the API logs the code and returns it to the
client, which shows it on the sign-in screen as **test mode**. Numbers in `ADMIN_PHONES` become
organisers when they sign in.

## Layout

```
client/              React app (Vite root)
  index.html
  src/               App.tsx (landing), main.tsx (routes), pages/, session.tsx, api.ts, ui.tsx
  public/            manifest.webmanifest, sw.js, icons
shared/              rating display rules + sign-up mapping, used by client and server
server/
  app.ts             Express app and routes
  auth.ts            phone OTP login, sessions, requireAuth/requireAdmin
  players.ts         /api/me (profile, onboarding) and /api/players/:id
  admin.ts           organiser endpoints (rate / unrate event, rebuild ratings)
  rating/            Glicko-2 + doubles score margin (pure) and the DB replay
  sms.ts             OTP delivery (log provider until SMS is chosen)
  migrations/        SQL migrations, applied by migrate.ts
  db.ts              Postgres pool (reads DATABASE_URL)
  dev.ts             local server (app.listen)
api/
  index.ts           Vercel entry: exports the Express app
vercel.json          build settings, /api rewrite, SPA fallback, region sin1
```

## Deployment

Pushes to `main` deploy to production on Vercel. `vercel.json` builds the client
into `client/dist`, routes every `/api/*` request to the Express app (running as a
Vercel Function in Singapore, next to the Neon database), and falls back to
`index.html` for client-side routes. `DATABASE_URL` is set in the Vercel project's
environment variables.

Environment variables (Vercel project settings):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon pooled connection string |
| `OTP_SECRET` | HMAC key for login codes |
| `ADMIN_PHONES` | Comma-separated numbers that become organisers on sign-in |
| `SMS_PROVIDER` | Not set yet: login runs in test mode and shows the code on screen |

`GET /api/health` returns `{ ok: true, db: "connected", migrations: n }` when the API can reach
Postgres. New SQL files in `server/migrations/` must be applied to Neon (`npm run migrate`) before
the code that needs them is deployed.

## Running an event (organiser)

1. `/admin` → create the event (draft) and add categories (Doubles or Mixed, optional grade limit).
2. Open entries. Players enter as pairs from the event page; the cap is shared by all categories.
3. Review entries: mark paid (online payment isn't wired yet), remove, or set seeds.
4. Close entries → **Make group draw** per category → enter scores → **Make Main and Plate** →
   enter knockout scores.
5. Mark completed → **Run ratings**. Profiles, the leaderboard and share cards update.
   **Undo ratings** reverts and replays if a score needs fixing.

## Rating system

See [docs/RATING-ENGINE.md](docs/RATING-ENGINE.md): Glicko-2 per event on the thousands scale,
doubles by team average with each player's own RD, 60/40 score margin, separate Doubles and Mixed
ratings, grades A (1900+) to E (below 1300), replayable from match history.

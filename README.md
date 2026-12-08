# Sports System

Verified badminton ratings, tournaments and leagues for the Chennai circuit.
The MVP covers ranked **Doubles** and **Mixed Doubles**, with each player shown as a
grade (A–E) plus a number (for example `C · 4.37`), computed with Glicko-2.

This repo is a clean **PERN** scaffold: a placeholder landing page, an installable
PWA shell, and an Express API with a Postgres health check. No features yet.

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

Other scripts: `npm run build`, `npm run typecheck`, `npm run lint`.

## Layout

```
client/              React app (Vite root)
  index.html
  src/               App.tsx, main.tsx, styles
  public/            manifest.webmanifest, sw.js, icons
server/
  app.ts             Express app and routes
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

`GET /api/health` returns `{ ok: true, db: "connected" }` when the API can reach
Postgres.

## Rating design (planned)

- Glicko-2, batch-updated per event; team strength is the partners' average,
  each player updated by their own rating deviation.
- Separate Doubles and Mixed ratings, same engine.
- Grade bands: E < 3, D 3–3.99, C 4–4.99, B 5–5.99, A 6+.
- Full game scores are recorded from day one so ratings can be replayed if
  parameters change.

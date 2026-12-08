# Sports System

Verified badminton ratings, tournaments and leagues for the Chennai circuit.
The MVP covers ranked **Doubles** and **Mixed Doubles**, with each player shown as a
grade (A–E) plus a number (for example `C · 4.37`), computed with Glicko-2.

This repo is currently a clean scaffold: a placeholder landing page and an
installable PWA shell. No features yet.

## Stack

| Piece    | Choice                                   | Status      |
| -------- | ---------------------------------------- | ----------- |
| Web app  | Next.js (App Router, TypeScript), PWA    | scaffolded  |
| Styling  | Tailwind CSS                             | scaffolded  |
| Database | Postgres on Neon                         | not yet     |
| Payments | Razorpay                                 | not yet     |
| Hosting  | Vercel                                   | deployed    |

## Getting started

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
npm run lint
```

## Project layout

```
src/app/
  layout.tsx       root layout, metadata, service worker registration
  page.tsx         placeholder landing page
  manifest.ts      web app manifest (PWA)
  sw-register.tsx  registers /sw.js in production
public/
  sw.js            minimal service worker (no offline caching yet)
  icon-*.png       app icons
```

## Rating design (planned)

- Glicko-2, batch-updated per event; team strength is the partners' average,
  each player updated by their own rating deviation.
- Separate Doubles and Mixed ratings, same engine.
- Grade bands: E < 3, D 3–3.99, C 4–4.99, B 5–5.99, A 6+.
- Full game scores are recorded from day one so ratings can be replayed if
  parameters change.

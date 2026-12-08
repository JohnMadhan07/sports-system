# 7-day MVP build plan

Split from [MVP-SPEC.md](MVP-SPEC.md). Match-day admin (courts, live scoring, call-time messages) is cut:
scores are entered by the organiser after the event or copied from a Google Sheet.

| Day | Scope | Status |
| --- | --- | --- |
| 1 | Schema + migrations; phone OTP login (SMS stubbed), sessions; player profiles with the 4 sign-up questions setting a provisional starting rating; client routing, login, onboarding and profile pages | Done |
| 2 | Glicko-2 doubles engine with 60/40 score margin, batched per event, replay from match history; Doubles and Mixed ratings; grade bands; 12-month peak grade; unit tests | Done |
| 3 | Events and categories with grade limits (organiser); pair registration by partner phone; peak-grade eligibility check; auto-close at 24 teams per event | Done |
| 4 | Razorpay order, checkout and webhook (stubbed until keys); organiser entry review, starting-rating overrides, move up or remove a team | Skipped for now (Dec 8). Organiser can already mark a team paid, remove it, or set a seed |
| 5 | Draw generator: seeded groups of 3–4, Main and Plate knockouts, seed overrides; score entry with corrections as new result versions | Done |
| 6 | Close event and run ratings; per-match deltas and Provisional label on profiles; real public leaderboard replacing the landing mock, filterable by grade | Done (plus /events and /leaderboard pages and top-nav links) |
| 7 | Story-size share card; PWA polish; end-to-end run on production with a demo event; cleanup | Done |

## Rules as built

**Registration (Day 3).** A player enters with a partner's mobile number; the partner must already have a
profile. Mixed needs one man and one woman. Each player's highest grade in the last 12 months for the
category's type (Doubles or Mixed) must be at or below the category's limit (per-player rule; the
team-average proposal in the spec is still open). A player can hold one entry per type per event.
Every pending or confirmed team counts toward the event's cap (default 24), and entries stop when it
is reached; a withdrawal frees the place. Free events confirm at once; paid ones wait for payment (Day 4).

**Draw and results (Day 5).** Only confirmed teams are drawn. Order: organiser seeds first, then team
rating (partners' average), then entry time. Groups of 3 or 4 (5 teams: one group of 5), filled by snake
seeding, each a round robin. Group table: wins, game difference, point difference, head-to-head, seed.
Main draw = group winners and runners-up (a winner never meets their own group's runner-up in round 1);
Plate = everyone else; top seeds get byes when the count isn't a power of two. Scores are typed as
"21-15 19-21 21-18" (first number = first team); outcomes are played, retired or walkover. Every save is
a new result version. Knockout winners move on automatically; a result can't be changed once the next
round is played, and group results lock once knockouts are drawn (redo the knockouts to change them).
The draw can be remade until the first result is in.

## Still to do before launch

- Day 4: Razorpay payments (order, checkout, webhook, refunds). Until then the organiser marks teams paid.
- Real SMS for login codes (test mode shows the code on screen, so anyone can sign in as any number).
- Organiser override of a player's starting rating (sign-up mapping is still a first proposal).
- Player photos (needs file storage); the share card uses the name only.
- Brand name, then replace "Sports System" (see client/src/brand.ts).

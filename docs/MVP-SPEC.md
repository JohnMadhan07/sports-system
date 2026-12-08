# MVP Spec: Chennai Ranked Doubles

Dec 8, 2026 · @madhan kumar

> Exported from the Claude Doc [MVP Spec: Chennai Ranked Doubles](https://claude.ai/artifact/QCvmQP2BpY9kHgzuSwqTZP) (revision 25). The original doc is the source of truth; the tech stack section below has been updated to the PERN stack the repo now uses.

## Summary

The MVP is a web app that runs our own doubles tournaments in Chennai and gives every player verified Ranked Doubles and Mixed Doubles ratings, shown as a grade plus a number (for example C · 1612). It must be ready for the first event in early January 2027, with 24 doubles teams, and is planned as a 10-day build.

**Goals for the first ~10 events (Jan to Apr 2027)**

- Run every event cleanly: online registration and payment, a fair seeded draw, and full scores recorded.
- Give every player a rating they can see, trust and share after each event.
- Build seed data and a reputation: roughly 480 entries and 200 to 300 distinct rated players across 10 events.
- Make "I'm a C · 1612" mean something on the Chennai circuit.

**Success signal to watch:** new players per event. If it falls below about 30 after event 5, or MatchMode announces Chennai, move to Phase 2 (certified outside organisers).

## Positioning

We are our own brand with our own ranked rating, fully independent of other platforms, and we sell "the level": a rating built only from verified results.

| Player | What they do | Our stance |
| --- | --- | --- |
| Compete (Chennai) | Ran its own events with Elo; about 139 ranked players; moved to pickleball, quiet since May 2026 | No contact. Recruit its former badminton players directly at events and on WhatsApp. |
| MatchMode (Bengaluru) | Organiser platform with a Glicko rating from verified results; closed beta, not in Chennai | No contact, not used as a tool. Watch for a Chennai launch. |
| Playo | Court booking and casual matchmaking | Work alongside it. Players book on Playo; results count with us. We don't build booking or casual matchmaking. |

**Phasing:** Phase 1 (Jan to Apr 2027) is our own ~10 events only. Phase 2 opens to 2 or 3 trusted "Certified" organisers whose events carry our branding, only if growth stalls.

## Scope

The MVP covers two ratings (Doubles and Mixed Doubles) and only the tools needed to run our own events; everything else waits until players or growth ask for it.

**In the MVP**

- Ranked Doubles and Ranked Mixed Doubles ratings, kept separate, using the same Glicko-2 engine with score margin
- Grade plus number on the profile, and the rating change after each match
- Eligibility by highest grade in the last 12 months
- Sign-up questions that set a provisional starting rating, reviewed by the organiser
- Event registration with Razorpay, capped at 24 teams
- Player profile with phone OTP login
- Draw generator: seeded groups, then Main and Plate knockouts
- Match-day admin (can be cut for a Google Sheet)
- Public leaderboard by category
- Simple shareable player card
- Full game scores recorded for every match

**Deferred**

| Item | When |
| --- | --- |
| Casual rating (self-reported, opponent-confirmed) | After about 200 rated players, or 3 to 4 events |
| Singles rating | When we run those events |
| Weighting results by source | Phase 2, when outside organisers' results come in |
| Organiser tools for other organisers | Phase 2 |
| Leagues | On hold; a draft plan exists for a Feb to Apr season |
| Automatic promotion during an event | Later; the organiser moves players up by hand for now |
| Progress bar to next grade, rank within grade, promotion cards | Month 2, once players are hooked |
| Match history page, event calendar | After 2 to 3 events |

**Not planned:** court booking and casual matchmaking (Playo covers these).

## Rating system

Two separate ranked ratings, Doubles and Mixed Doubles, each computed with Glicko-2 once per event from verified results only, and shown to players as a grade plus a number on Glicko-2's standard thousands scale.

**Engine**

- **Glicko-2, batched per event.** Each tournament is one rating period. Each player has a rating and a rating deviation (RD), which measures how certain the rating is.
- **Doubles.** A team's rating is the average of the two partners. Each player is updated using their own RD, so a new player moves a lot and an established partner barely moves.
- **Score margin.** Each match result is scored as 60% win or loss plus 40% share of points won, stretched so a lopsided match counts fully. The winner always gains. The split is tuned after the first events.
- **Replay from history.** Matches are stored as immutable records. Ratings can be rebuilt by replaying all matches, so parameters can be retuned without losing data.
- **Match rules.** A retirement counts as a loss. Walkovers are not rated.
- **Men's and women's doubles share one Doubles rating. Mixed Doubles has its own rating and grade, and eligibility for a mixed category uses the Mixed grade.**

**What players see**

- The grade as the headline and the number beneath it: **C · 1612**.
- The change after each match, for example +18 or −12.
- A "Provisional" label for a player's first 3 events.

**Grade bands**

| Grade | Rating |
| --- | --- |
| A | 1900 and above |
| B | 1700 to 1899 |
| C | 1500 to 1699 |
| D | 1300 to 1499 |
| E | below 1300 |

The bands are a starting point and will be tuned with real results.

**Rating scale (decided Dec 8)**

Ratings use Glicko-2's native scale, the same maths shown in thousands rather than a decimal. Players start around 1500 and most sit between 1200 and 1900, with 2000+ at the top. An established player moves about 10 to 40 points per event; a provisional player can move 100 to 200.

Grades are the letters A to E, worked out automatically from the rating; no committee sets them.

## Onboarding and eligibility

New players get a provisional starting rating from factual sign-up questions, the organiser reviews every entry, and category entry is decided by the player's highest grade in the last 12 months.

**Sign-up questions**

1. How many years have you played regularly?
2. What is the highest tournament category you have entered?
3. What is your best tournament result?
4. Do you play in a coaching batch or academy?

The answers map to a starting rating with a high RD, so it moves quickly over the first events. The exact mapping is an open question (see below).

**Organiser review**

- The organiser checks the entry list before making the draw and moves anyone placed too low.
- Written rule: anyone who has won or reached the final of a higher category in the last 2 years cannot enter a lower one.

**Eligibility**

- Entry to a category uses the player's **highest grade in the last 12 months**, not their current rating, so losing on purpose doesn't get anyone into a lower category.
- Registration checks eligibility and blocks entry to a category the player is graded too high for.
- On the day, the organiser can move a team up or remove it with a refund if it is clearly far above its category. This rule is published before registration opens.
- In the MVP, promotion during an event is manual, by the organiser.

## Event format

Each event has 24 doubles teams in total, across all its categories, playing seeded groups, then splitting into a Main and a Plate knockout, so every team plays at least 3 to 4 matches and most knockout matches are between teams of a similar level.

1. **Registration** closes automatically at 24 teams for the whole event, shared between Doubles and Mixed Doubles. The organiser then sets the categories from the entries.
2. **Seeding.** Teams are seeded by rating (team average). At the first event everyone is unrated, so the organiser seeds by hand using the sign-up answers.
3. **Groups** of 3 to 4 teams, with the strongest seeds spread across groups.
4. **Knockouts.** Group winners and runners-up go into the Main draw; the rest go into the Plate draw.
5. **Scores.** Every game score is recorded (for example 21–17, 19–21, 21–15), not just the winner.
6. **Ratings** are run once after the event closes, and players see their new grade, number and per-match changes.

With groups of 4, that is 6 groups, 12 teams in the Main draw and 12 in the Plate draw. Match length (best of 3 to 21, or a single game in groups) is not yet set.

## Features

Seven features make up the MVP; match-day admin is the one to cut if time runs short.

| # | Feature | What it does | Priority |
| --- | --- | --- | --- |
| 1 | Event registration | Event page, categories with grade limits, sign-up as a doubles pair, Razorpay payment, eligibility check, auto-close at 24 teams | Must |
| 2 | Player profile | Phone OTP login, name, photo, sign-up questions, grade and number, Provisional label, per-match rating changes | Must |
| 3 | Draw generator | Seeded groups, then Main and Plate knockouts; organiser can override seeds | Must |
| 4 | Match-day admin | Assign matches to courts, enter scores live, send call times by WhatsApp or SMS | Cuttable: use a Google Sheet and enter scores after the event |
| 5 | Rating engine | Glicko-2 doubles with score margin, run per event, replayable from match history | Must |
| 6 | Leaderboard | Public, shareable, filterable by grade | Must |
| 7 | Shareable card | Grade, number, name and photo in Instagram story size, with a link to the profile | Must (simple version) |

**Organiser (admin) actions needed regardless of feature 4:** review entries, adjust starting ratings, set seeds, move a team up or remove it, enter or correct scores, and close an event to run ratings.

## Tech stack and data

The app uses a PERN stack: a React (Vite) client installable as a PWA, an Express API running as a Vercel serverless function, and Neon Postgres, with Razorpay payments and phone OTP login.

| Layer | Choice |
| --- | --- |
| Client | React 19 + Vite + Tailwind, installable as a PWA (`client/`) |
| API | Express 5 on Node, deployed as a Vercel serverless function (`server/`, entry `api/index.ts`) |
| Hosting | Vercel (push to `main` deploys to production) |
| Database | Neon Postgres (Singapore region), accessed with `pg` |
| Payments | Razorpay |
| Login | Phone number with OTP |
| Notifications | WhatsApp or SMS for call times (provider not chosen) |

**Core records**

- **Player:** phone, name, photo, sign-up answers, starting rating.
- **Rating:** per player, the current rating, RD and volatility, plus a history row per event (needed for the 12-month highest grade).
- **Event:** date, venue, fee, categories with grade limits, status.
- **Team:** two players and an event entry, with payment status and seed.
- **Match:** event, stage (group, Main, Plate), the two teams, court, and every game score. Matches are never edited in place; a correction is a new version.

Ratings are always derived from matches, so the engine can replay the whole history after a parameter change.

## Launch plan

The build takes about 10 days, leaving time before the first event in early January 2027; the rating engine and display take about 2 to 3 of those days.

**Before event 1**

- [ ] Build features 1 to 7 (or 1 to 3 and 5 to 7, with a Google Sheet for match day)
- [ ] Book a venue and a date
- [ ] Set the entry fee
- [ ] Publish the rules: category eligibility, the on-the-day move-up or remove rule, and "ratings are provisional for your first 3 events"
- [ ] Fill 24 teams through circuit contacts and WhatsApp groups, including Compete's former badminton players
- [ ] Review the entry list and set seeds before making the draw

**Events 1 to 10 (Jan to Apr 2027)**

- Run ratings after each event and send players their new grade and number.
- Tune the score-margin split and starting ratings using real results.
- Add match history and an event calendar after 2 to 3 events.
- Track new players per event; below about 30 after event 5, start Phase 2.

## Open questions

- [ ] **Grade labels.** Decided: grades use the letters A to E.
- [x] **Rating scale.** Decided (Dec 8): Glicko-2's native thousands scale, starting around 1500 (for example C · 1612), not a decimal.
- [ ] **Starting ratings.** How do the sign-up answers map to a starting number on the thousands scale (around 1500, higher for experienced players), and what starting RD?
- [ ] **Team eligibility rule.** Proposed: a team qualifies if its average is within the category and neither player is more than 100 points above the cap. Not yet agreed.
- [ ] **Reliability %.** Show a confidence value next to the rating in the MVP, or only the Provisional label?
- [ ] **Categories per event.** Decided: events offer Doubles and Mixed Doubles, sharing the 24 places. The split between them, and any grade categories within each, is set by the organiser from the entries received. Each category gets its own groups, Main and Plate.
- [ ] **Match length.** Best of 3 to 21 throughout, or shorter games in the group stage?
- [ ] **Call-time messages.** WhatsApp or SMS, and which provider?
- [ ] **Brand name, venue, date and entry fee** for event 1.

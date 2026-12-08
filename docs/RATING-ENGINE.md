# Rating engine

Code: `server/rating/` (pure maths in `glicko2.ts` and `doubles.ts`, database replay in `rebuild.ts`).
Display rules (grades, Provisional, sign-up starting ratings) live in `shared/rating.ts`.

## How a rating is computed

- **Glicko-2**, on the thousands scale (start 1500). Each player has rating, RD (uncertainty) and volatility.
  System constant τ = 0.5; RD is kept between 30 and 350.
- **One rating period per event.** All of an event's matches are rated together from pre-event ratings,
  so match order inside an event doesn't matter.
- **Doubles.** Expected score uses the team average against the opponents' average; opponents' RD is
  the root-mean-square of the two partners' RDs. Each player is updated with their **own** RD, so a new
  player moves a lot and an established partner barely moves.
- **Score margin.** Score = 60% win/loss + 40% point share, stretched so a share of 65% or more counts
  fully. Then the winner's score is at least E + 0.02 and the loser's at most E − 0.02, so **the winner
  always gains** and the loser always drops.
- **Match rules.** Walkovers are not rated. Retirements are rated with the points played (0.5 share if none).
- **Doubles and Mixed are separate ratings**, using the category's kind.
- **Inactivity.** Before an event, RD grows by one Glicko period for each full month away beyond the first.
- **Per-match deltas.** A player's event change is split across their matches in proportion to each
  match's term in the Glicko-2 sum; the deltas add up exactly to the event change.

Typical sizes: an established player (RD ~60) moves 10–40 per event; a new player (RD 350) can move
100–200.

## Replay from history

Ratings, rating history and per-match deltas are a cache. `rebuildRatings()` resets every player to
their starting rating and replays every event with status `rated`, in event-date order, using the
latest version of each match result. So:

- correcting a score = insert a new result version, then replay;
- retuning a parameter = change `DEFAULT_PARAMS`, deploy, then `POST /api/admin/ratings/rebuild`.

`rating_history.rated_at` is the event date, which is what the 12-month peak grade uses.

## Organiser endpoints

| Endpoint | Does |
| --- | --- |
| `POST /api/admin/events/:id/rate` | Marks a played event `rated` and replays all ratings |
| `POST /api/admin/events/:id/unrate` | Back to `completed` (to fix scores), then replays |
| `POST /api/admin/ratings/rebuild` | Replays everything (after a parameter change) |

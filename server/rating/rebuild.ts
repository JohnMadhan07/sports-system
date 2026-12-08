// Ratings are a cache of the match history: rebuildRatings() replays every rated event in date
// order from each player's starting rating. Retuning parameters or correcting a score is just
// another replay.
import type { PoolClient } from "pg";
import { START_RD, START_VOLATILITY, type RatingKind } from "../../shared/rating.js";
import { HttpError } from "../http.js";
import { DEFAULT_PARAMS, rateDoublesEvent, type DoublesMatch, type GameScore, type RatingParams } from "./doubles.js";
import { inflateRd, type Glicko } from "./glicko2.js";

const KINDS: RatingKind[] = ["doubles", "mixed"];
const DAY = 24 * 3600 * 1000;
const LOCK_KEY = 7_330_001; // advisory lock: one replay at a time

type PlayerState = { g: Glicko; played: number; last: Date | null };

export type RebuildSummary = { events: number; matches: number; players: Record<RatingKind, number> };

export async function rebuildRatings(client: PoolClient, params: RatingParams = DEFAULT_PARAMS): Promise<RebuildSummary> {
  await client.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);

  const events = (
    await client.query<{ id: string; on_date: Date }>(
      `select id, coalesce(starts_on, created_at::date)::timestamptz as on_date
         from events where status = 'rated' order by on_date, created_at`,
    )
  ).rows;

  const matchRows = (
    await client.query<{
      id: string; event_id: string; kind: RatingKind; a1: string; a2: string; b1: string; b2: string;
      games: GameScore[]; outcome: DoublesMatch["outcome"]; winner: 1 | 2 | null;
    }>(
      `select m.id, m.event_id, c.kind, t1.player1_id a1, t1.player2_id a2, t2.player1_id b1, t2.player2_id b2,
              r.games, r.outcome,
              case r.winner_team_id when m.team1_id then 1 when m.team2_id then 2 end as winner
         from matches m
         join categories c on c.id = m.category_id
         join latest_match_results r on r.match_id = m.id
         join teams t1 on t1.id = m.team1_id
         join teams t2 on t2.id = m.team2_id
        where m.event_id = any($1::uuid[])
        order by m.stage, m.round, m.position`,
      [events.map((e) => e.id)],
    )
  ).rows.filter((m) => m.winner !== null);

  // Anyone who played without a rating row gets the default start.
  await client.query(
    `insert into ratings (player_id, kind, rating, rd, volatility, start_rating, start_rd)
     select p, k::rating_kind, 1500, $3, $4, 1500, $3 from unnest($1::uuid[], $2::text[]) as x(p, k)
     on conflict do nothing`,
    [
      matchRows.flatMap((m) => [m.a1, m.a2, m.b1, m.b2]),
      matchRows.flatMap((m) => [m.kind, m.kind, m.kind, m.kind]),
      START_RD,
      START_VOLATILITY,
    ],
  );

  const state = new Map<RatingKind, Map<string, PlayerState>>(KINDS.map((k) => [k, new Map()]));
  const starts = await client.query<{ player_id: string; kind: RatingKind; start_rating: number; start_rd: number }>(
    "select player_id, kind, start_rating, start_rd from ratings",
  );
  for (const s of starts.rows) {
    state.get(s.kind)!.set(s.player_id, { g: { rating: s.start_rating, rd: s.start_rd, vol: START_VOLATILITY }, played: 0, last: null });
  }

  const history: { player: string; kind: RatingKind; event: string; before: Glicko; after: Glicko; at: Date }[] = [];
  const deltas: { match: string; player: string; kind: RatingKind; event: string; delta: number }[] = [];

  for (const ev of events) {
    for (const kind of KINDS) {
      const ms: DoublesMatch[] = matchRows
        .filter((m) => m.event_id === ev.id && m.kind === kind)
        .map((m) => ({ id: m.id, team1: [m.a1, m.a2], team2: [m.b1, m.b2], games: m.games, outcome: m.outcome, winner: m.winner! }));
      if (!ms.length) continue;
      const players = state.get(kind)!;

      // Inactivity: RD grows by one period per full month away, beyond the one the event itself adds.
      const pre = new Map<string, Glicko>();
      for (const [pid, s] of players) {
        const months = s.last ? Math.floor((ev.on_date.getTime() - s.last.getTime()) / (30 * DAY)) : 0;
        pre.set(pid, inflateRd(s.g, Math.max(0, months - 1), params.glicko));
      }

      const result = rateDoublesEvent(pre, ms, params);
      for (const [pid, after] of result.next) {
        const s = players.get(pid)!;
        history.push({ player: pid, kind, event: ev.id, before: s.g, after, at: ev.on_date });
        players.set(pid, { g: after, played: s.played + 1, last: ev.on_date });
      }
      for (const d of result.deltas) deltas.push({ match: d.matchId, player: d.playerId, kind, event: ev.id, delta: d.delta });
    }
  }

  await client.query("delete from rating_match_deltas");
  await client.query("delete from rating_history");
  const final = [...state].flatMap(([kind, players]) => [...players].map(([pid, s]) => ({ pid, kind, s })));
  await client.query(
    `update ratings r set rating = x.rating, rd = x.rd, volatility = x.vol, events_played = x.played, updated_at = now()
       from unnest($1::uuid[], $2::rating_kind[], $3::float8[], $4::float8[], $5::float8[], $6::int[])
         as x(pid, kind, rating, rd, vol, played)
      where r.player_id = x.pid and r.kind = x.kind`,
    [
      final.map((f) => f.pid),
      final.map((f) => f.kind),
      final.map((f) => f.s.g.rating),
      final.map((f) => f.s.g.rd),
      final.map((f) => f.s.g.vol),
      final.map((f) => f.s.played),
    ],
  );
  await client.query(
    `insert into rating_history (player_id, kind, event_id, rating_before, rd_before, rating_after, rd_after, vol_after, rated_at)
     select * from unnest($1::uuid[], $2::rating_kind[], $3::uuid[], $4::float8[], $5::float8[], $6::float8[], $7::float8[], $8::float8[], $9::timestamptz[])`,
    [
      history.map((h) => h.player),
      history.map((h) => h.kind),
      history.map((h) => h.event),
      history.map((h) => h.before.rating),
      history.map((h) => h.before.rd),
      history.map((h) => h.after.rating),
      history.map((h) => h.after.rd),
      history.map((h) => h.after.vol),
      history.map((h) => h.at),
    ],
  );
  await client.query(
    `insert into rating_match_deltas (match_id, player_id, kind, event_id, delta)
     select * from unnest($1::uuid[], $2::uuid[], $3::rating_kind[], $4::uuid[], $5::float8[])`,
    [deltas.map((d) => d.match), deltas.map((d) => d.player), deltas.map((d) => d.kind), deltas.map((d) => d.event), deltas.map((d) => d.delta)],
  );

  return {
    events: events.length,
    matches: matchRows.length,
    players: {
      doubles: new Set(history.filter((h) => h.kind === "doubles").map((h) => h.player)).size,
      mixed: new Set(history.filter((h) => h.kind === "mixed").map((h) => h.player)).size,
    },
  };
}

/** Marks an event rated (or un-rated) and replays all ratings, in one transaction. */
export async function setEventRated(client: PoolClient, eventId: string, rated: boolean): Promise<RebuildSummary> {
  await client.query("select pg_advisory_xact_lock($1)", [LOCK_KEY]);
  const { rows } = await client.query<{ status: string }>("select status from events where id = $1 for update", [eventId]);
  const status = rows[0]?.status;
  if (!status) throw new HttpError(404, "Event not found", "not_found");
  if (rated && !["in_progress", "completed", "rated"].includes(status)) {
    throw new HttpError(409, "Only a played event can be rated", "bad_status");
  }
  if (!rated && status !== "rated") throw new HttpError(409, "This event isn't rated", "bad_status");
  await client.query(
    `update events set status = $2::event_status, rated_at = case when $2::event_status = 'rated' then now() end, updated_at = now() where id = $1`,
    [eventId, rated ? "rated" : "completed"],
  );
  return rebuildRatings(client);
}

import { Router } from "express";
import { z } from "zod";
import { GRADE_BANDS, PROVISIONAL_EVENTS, gradeOf, type RatingKind } from "../shared/rating.js";
import { getPool } from "./db.js";
import { HttpError, parse } from "./http.js";

export const leaderboardRouter = Router();

const querySchema = z.object({
  kind: z.enum(["doubles", "mixed"]).default("doubles"),
  grade: z.enum(["A", "B", "C", "D", "E"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

/** Public leaderboard: players with at least one rated event, by rating. Rank is overall, before any grade filter. */
leaderboardRouter.get("/", async (req, res) => {
  const q = parse(querySchema, req.query);
  let min = -1e9;
  let max = 1e9;
  if (q.grade) {
    const i = GRADE_BANDS.findIndex((b) => b.grade === q.grade);
    min = Number.isFinite(GRADE_BANDS[i]!.min) ? GRADE_BANDS[i]!.min : -1e9;
    max = i > 0 ? GRADE_BANDS[i - 1]!.min : 1e9;
  }
  const { rows } = await getPool().query<{
    id: string; name: string; rating: number; events_played: number; rank: number; matches: number; wins: number; last_change: number | null;
  }>(
    `with ranked as (
       select p.id, p.name, r.rating, r.events_played, rank() over (order by r.rating desc)::int as rank,
              (select count(*)::int from rating_match_deltas d where d.player_id = p.id and d.kind = r.kind) as matches,
              (select h.rating_after - h.rating_before from rating_history h
                where h.player_id = p.id and h.kind = r.kind order by h.rated_at desc limit 1) as last_change,
              (select count(*)::int from rating_match_deltas d
                 join latest_match_results lr on lr.match_id = d.match_id
                 join teams wt on wt.id = lr.winner_team_id
                where d.player_id = p.id and d.kind = r.kind and p.id in (wt.player1_id, wt.player2_id)) as wins
         from ratings r join players p on p.id = r.player_id
        where r.kind = $1 and r.events_played > 0
     )
     select * from ranked where rating >= $2 and rating < $3 order by rank, name limit $4`,
    [q.kind, min, max, q.limit],
  );
  res.json(
    rows.map((r) => ({
      rank: r.rank,
      playerId: r.id,
      name: r.name,
      rating: Math.round(r.rating),
      grade: gradeOf(r.rating),
      lastChange: r.last_change == null ? 0 : Math.round(r.last_change),
      matches: r.matches,
      wins: r.wins,
      eventsPlayed: r.events_played,
      provisional: r.events_played < PROVISIONAL_EVENTS,
    })),
  );
});

type MatchRow = {
  match_id: string; kind: RatingKind; delta: number; event_name: string; slug: string; on_date: string; category: string;
  stage: string; round: number; group_label: string | null; team1_id: string; team2_id: string;
  a1: string; a2: string; b1: string; b2: string; games: [number, number][]; outcome: string; winner_team_id: string;
};

/** A player's rated matches, newest first, from their side of the net. */
export async function playerMatches(playerId: string, limit = 60) {
  const pool = getPool();
  const { rows } = await pool.query<MatchRow>(
    `select d.match_id, d.kind, d.delta, e.name as event_name, e.slug,
            to_char(coalesce(e.starts_on, e.created_at::date), 'YYYY-MM-DD') as on_date, c.name as category,
            m.stage, m.round, m.group_label, m.team1_id, m.team2_id,
            t1.player1_id a1, t1.player2_id a2, t2.player1_id b1, t2.player2_id b2,
            r.games, r.outcome, r.winner_team_id
       from rating_match_deltas d
       join matches m on m.id = d.match_id
       join events e on e.id = m.event_id
       join categories c on c.id = m.category_id
       join latest_match_results r on r.match_id = m.id
       join teams t1 on t1.id = m.team1_id
       join teams t2 on t2.id = m.team2_id
      where d.player_id = $1
      order by on_date desc, e.created_at desc, (m.stage = 'group'), m.stage desc, m.round desc
      limit $2`,
    [playerId, limit],
  );
  const ids = [...new Set(rows.flatMap((r) => [r.a1, r.a2, r.b1, r.b2]))];
  const names = new Map(
    (await pool.query<{ id: string; name: string }>("select id, name from players where id = any($1::uuid[])", [ids])).rows.map((p) => [p.id, p.name]),
  );
  const person = (id: string) => ({ id, name: names.get(id) ?? "?" });
  return rows.map((r) => {
    const onTeam1 = r.a1 === playerId || r.a2 === playerId;
    const mine = onTeam1 ? [r.a1, r.a2] : [r.b1, r.b2];
    const theirs = onTeam1 ? [r.b1, r.b2] : [r.a1, r.a2];
    return {
      matchId: r.match_id,
      kind: r.kind,
      event: { name: r.event_name, slug: r.slug, date: r.on_date },
      category: r.category,
      stage: r.stage,
      round: r.round,
      groupLabel: r.group_label,
      partner: person(mine.find((p) => p !== playerId)!),
      opponents: theirs.map(person),
      games: r.games.map(([a, b]) => (onTeam1 ? [a, b] : [b, a])),
      outcome: r.outcome,
      won: r.winner_team_id === (onTeam1 ? r.team1_id : r.team2_id),
      delta: Math.round(r.delta),
    };
  });
}

export const playerMatchesRoute = Router();
playerMatchesRoute.get("/:id/matches", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const exists = await getPool().query("select 1 from players where id = $1 and onboarded_at is not null", [id]);
  if (!exists.rowCount) throw new HttpError(404, "Player not found", "not_found");
  res.json(await playerMatches(id));
});

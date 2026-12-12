import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { scoringEvents } from "./scorers.js";
import {
  PROVISIONAL_EVENTS,
  SIGNUP_QUESTIONS,
  START_RD,
  START_VOLATILITY,
  gradeOf,
  startingRating,
  type RatingKind,
  type SignupAnswers,
} from "../shared/rating.js";
import { requireAuth } from "./auth.js";
import { getPool } from "./db.js";
import { HttpError, parse } from "./http.js";

type RatingRow = { kind: RatingKind; rating: number; rd: number; events_played: number; peak: number; last_change: number | null };

/** Current ratings plus the 12-month peak (which decides category eligibility). */
async function ratingsFor(playerId: string) {
  const { rows } = await getPool().query<RatingRow>(
    `select r.kind, r.rating, r.rd, r.events_played,
            greatest(r.rating, coalesce((
              select max(h.rating_after) from rating_history h
               where h.player_id = r.player_id and h.kind = r.kind and h.rated_at > now() - interval '12 months'
            ), r.rating)) as peak,
            (select h.rating_after - h.rating_before from rating_history h
              where h.player_id = r.player_id and h.kind = r.kind order by h.rated_at desc limit 1) as last_change
       from ratings r where r.player_id = $1 order by r.kind`,
    [playerId],
  );
  return rows.map((r) => ({
    kind: r.kind,
    rating: Math.round(r.rating),
    rd: Math.round(r.rd),
    grade: gradeOf(r.rating),
    peakGrade: gradeOf(r.peak),
    eventsPlayed: r.events_played,
    provisional: r.events_played < PROVISIONAL_EVENTS,
    lastChange: r.last_change == null ? null : Math.round(r.last_change),
  }));
}

const answerSchema = z.object(
  Object.fromEntries(
    Object.entries(SIGNUP_QUESTIONS).map(([k, q]) => [k, z.enum(q.options.map((o) => o.value) as [string, ...string[]])]),
  ) as { [K in keyof typeof SIGNUP_QUESTIONS]: z.ZodEnum },
);

const profileSchema = z.object({
  name: z.string().trim().min(2, "at least 2 letters").max(80),
  gender: z.enum(["male", "female"]),
});

async function setStartingRatings(client: PoolClient, playerId: string, start: number) {
  // Only a signup-set start that hasn't been rated yet can be changed by the player.
  for (const kind of ["doubles", "mixed"] as const) {
    await client.query(
      `insert into ratings (player_id, kind, rating, rd, volatility, start_rating, start_rd)
       values ($1, $2, $3, $4, $5, $3, $4)
       on conflict (player_id, kind) do update
          set rating = excluded.rating, rd = excluded.rd, start_rating = excluded.start_rating,
              start_rd = excluded.start_rd, updated_at = now()
        where ratings.events_played = 0 and ratings.start_set_by = 'signup'`,
      [playerId, kind, start, START_RD, START_VOLATILITY],
    );
  }
}

export const meRouter = Router();
meRouter.use(requireAuth);

meRouter.get("/", async (req, res) => {
  const { rows } = await getPool().query(
    `select id, phone, name, gender, photo_url, is_admin, onboarding, onboarded_at, created_at from players where id = $1`,
    [req.player!.id],
  );
  const p = rows[0];
  res.json({
    id: p.id,
    phone: p.phone,
    name: p.name,
    gender: p.gender,
    photoUrl: p.photo_url,
    isAdmin: p.is_admin,
    onboarding: p.onboarding,
    onboarded: !!p.onboarded_at,
    ratings: await ratingsFor(p.id),
    /** Events this player keeps the score for (organiser-assigned). */
    scoring: await scoringEvents(p.phone),
  });
});

meRouter.patch("/", async (req, res) => {
  const body = parse(profileSchema.partial(), req.body);
  await getPool().query(
    `update players set name = coalesce($2, name), gender = coalesce($3, gender), updated_at = now() where id = $1`,
    [req.player!.id, body.name ?? null, body.gender ?? null],
  );
  res.json({ ok: true });
});

/** Sign-up: name, gender and the four questions. Sets a provisional starting rating. */
meRouter.put("/onboarding", async (req, res) => {
  const body = parse(profileSchema.extend({ answers: answerSchema }), req.body);
  const start = startingRating(body.answers as SignupAnswers);
  const client = await getPool().connect();
  try {
    await client.query("begin");
    await client.query(
      `update players set name = $2, gender = $3, onboarding = $4, onboarded_at = coalesce(onboarded_at, now()), updated_at = now()
        where id = $1`,
      [req.player!.id, body.name, body.gender, body.answers],
    );
    await setStartingRatings(client, req.player!.id, start);
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
  res.json({ ok: true, ratings: await ratingsFor(req.player!.id) });
});

export const playersRouter = Router();

playersRouter.get("/:id", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const { rows } = await getPool().query(
    `select id, name, gender, photo_url, created_at from players where id = $1 and onboarded_at is not null`,
    [id],
  );
  if (!rows[0]) throw new HttpError(404, "Player not found", "not_found");
  const p = rows[0];
  res.json({ id: p.id, name: p.name, gender: p.gender, photoUrl: p.photo_url, joinedAt: p.created_at, ratings: await ratingsFor(id) });
});

/**
 * Data for the signed-in player's home: their current entries (events not yet finished) and
 * their overall leaderboard position per kind (null until they have a rated event).
 */
meRouter.get("/home", async (req, res) => {
  const pool = getPool();
  const id = req.player!.id;
  const entries = await pool.query<{
    team_id: string; team_status: string; payment_status: string; slug: string; event_name: string; starts_on: string | null;
    venue: string | null; event_status: string; category: string | null; kind: RatingKind | null; partner_id: string; partner_name: string;
  }>(
    `select t.id team_id, t.status team_status, t.payment_status, e.slug, e.name event_name,
            to_char(e.starts_on, 'YYYY-MM-DD') starts_on, e.venue, e.status event_status, c.name category, c.kind,
            pp.id partner_id, pp.name partner_name
       from teams t
       join events e on e.id = t.event_id
       left join categories c on c.id = t.category_id
       join players pp on pp.id = case when t.player1_id = $1 then t.player2_id else t.player1_id end
      where (t.player1_id = $1 or t.player2_id = $1)
        and t.status in ('pending_payment', 'confirmed')
        and e.status in ('open', 'closed', 'in_progress')
      order by e.starts_on nulls last, e.created_at`,
    [id],
  );
  const ranks = await pool.query<{ kind: RatingKind; rank: number; total: number }>(
    `select kind, rank, total from (
       select r.player_id, r.kind, rank() over (partition by r.kind order by r.rating desc)::int as rank,
              count(*) over (partition by r.kind)::int as total
         from ratings r where r.events_played > 0
     ) x where player_id = $1`,
    [id],
  );
  res.json({
    entries: entries.rows.map((r) => ({
      teamId: r.team_id,
      status: r.team_status,
      paymentStatus: r.payment_status,
      event: { slug: r.slug, name: r.event_name, startsOn: r.starts_on, venue: r.venue, status: r.event_status },
      category: r.category,
      kind: r.kind,
      partner: { id: r.partner_id, name: r.partner_name },
    })),
    ranks: Object.fromEntries(ranks.rows.map((r) => [r.kind, { rank: r.rank, of: r.total }])),
  });
});

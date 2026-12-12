import { Router } from "express";
import { z } from "zod";
import { requireAdmin } from "./auth.js";
import { getPool } from "./db.js";
import { drawGroups, drawKnockouts, recordResult, resultSchema } from "./draw/service.js";
import { DEFAULT_SCORING } from "../shared/scoring.js";
import { categoriesOf, eventJson, getEvent, teamsOf, withTx } from "./events.js";
import { HttpError, parse } from "./http.js";
import { liveScoreSchema, liveView, setLiveScore, startMatch, startSchema, stopMatch } from "./live/service.js";
import { PROVISIONAL_EVENTS, gradeOf, slugify, type RatingKind } from "../shared/rating.js";
import { rebuildRatings, setEventRated } from "./rating/rebuild.js";
import { scorerAdminRouter } from "./scorers.js";

export const adminRouter = Router();
adminRouter.use(requireAdmin);
adminRouter.use(scorerAdminRouter);

// ---- Ratings ---------------------------------------------------------------

/** Close the event for rating: marks it rated and replays all ratings. */
adminRouter.post("/events/:id/rate", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  res.json(await withTx((c) => setEventRated(c, id, true)));
});

/** Undo rating for an event (e.g. to fix a score), then replay. */
adminRouter.post("/events/:id/unrate", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  res.json(await withTx((c) => setEventRated(c, id, false)));
});

/** Replay every rated event from scratch (after a parameter change). */
adminRouter.post("/ratings/rebuild", async (_req, res) => {
  res.json(await withTx((c) => rebuildRatings(c)));
});

// ---- Players ---------------------------------------------------------------

type PlayerRow = {
  id: string; phone: string; name: string | null; gender: string | null; is_admin: boolean;
  onboarded_at: Date | null; created_at: Date; entries: number;
  ratings: { kind: RatingKind; rating: number; events_played: number }[] | null;
};

/** Every registered player (signed in at least once), newest first, with ratings and entry counts. */
adminRouter.get("/players", async (_req, res) => {
  const { rows } = await getPool().query<PlayerRow>(
    `select p.id, p.phone, p.name, p.gender, p.is_admin, p.onboarded_at, p.created_at,
            (select count(*)::int from teams t
              where p.id in (t.player1_id, t.player2_id) and t.status not in ('withdrawn', 'removed')) as entries,
            (select json_agg(json_build_object('kind', r.kind, 'rating', r.rating, 'events_played', r.events_played) order by r.kind)
               from ratings r where r.player_id = p.id) as ratings
       from players p
      order by p.created_at desc`,
  );
  res.json(
    rows.map((p) => ({
      id: p.id,
      phone: p.phone,
      name: p.name,
      gender: p.gender,
      isAdmin: p.is_admin,
      onboarded: p.onboarded_at != null,
      joinedAt: p.created_at.toISOString(),
      entries: p.entries,
      ratings: (p.ratings ?? []).map((r) => ({
        kind: r.kind,
        rating: Math.round(r.rating),
        grade: gradeOf(r.rating),
        eventsPlayed: r.events_played,
        provisional: r.events_played < PROVISIONAL_EVENTS,
      })),
    })),
  );
});

// ---- Events and categories -------------------------------------------------

const EVENT_STATUSES = ["draft", "open", "closed", "in_progress", "completed"] as const;

const eventFields = {
  slug: z
    .string()
    .transform(slugify)
    .refine((v) => v.length >= 3, "use at least 3 letters or numbers"),
  name: z.string().trim().min(3).max(100),
  description: z.string().trim().max(2000).nullable(),
  startsOn: z.iso.date().nullable(),
  venue: z.string().trim().max(200).nullable(),
  feeRupees: z.number().int().min(0).max(100_000),
  teamCap: z.number().int().min(2).max(128),
  courts: z.number().int().min(1).max(30),
  startTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use a time like 08:30")
    .nullable(),
};
const createEventSchema = z.object({
  ...eventFields,
  slug: eventFields.slug.optional(),
  description: eventFields.description.optional(),
  startsOn: eventFields.startsOn.optional(),
  venue: eventFields.venue.optional(),
  feeRupees: eventFields.feeRupees.default(0),
  teamCap: eventFields.teamCap.default(24),
  courts: eventFields.courts.default(4),
  startTime: eventFields.startTime.optional(),
});
const updateEventSchema = z.object(eventFields).partial().extend({ status: z.enum(EVENT_STATUSES).optional() });

async function eventOr404(id: string) {
  const e = await getEvent(getPool(), "e.id", id);
  if (!e) throw new HttpError(404, "Event not found", "not_found");
  return eventJson(e);
}

adminRouter.get("/events", async (_req, res) => {
  const { rows } = await getPool().query<{ id: string }>("select id from events order by starts_on desc nulls first, created_at desc");
  const out = [];
  for (const { id } of rows) out.push(await eventOr404(id));
  res.json(out);
});

adminRouter.post("/events", async (req, res) => {
  const b = parse(createEventSchema, req.body);
  // Link name: given, or made from the event name; a number is added if it's taken.
  let base = b.slug ?? slugify(b.name);
  if (base.length < 3) base = base ? `event-${base}` : "event";
  const taken = new Set(
    (await getPool().query<{ slug: string }>("select slug from events where slug like $1", [`${base}%`])).rows.map((r) => r.slug),
  );
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base.slice(0, 56)}-${n}`;
  const { rows } = await getPool()
    .query<{ id: string }>(
      `insert into events (slug, name, description, starts_on, venue, fee_paise, team_cap, courts, start_time)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
      [slug, b.name, b.description ?? null, b.startsOn ?? null, b.venue ?? null, b.feeRupees * 100, b.teamCap, b.courts, b.startTime ?? null],
    )
    .catch((err) => {
      if (err.code === "23505") throw new HttpError(409, "That link name is taken.", "slug_taken");
      throw err;
    });
  res.status(201).json(await eventOr404(rows[0]!.id));
});

adminRouter.get("/events/:id", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const event = await eventOr404(id);
  const teams = await teamsOf(getPool(), id, false);
  // Organisers see phone numbers so they can contact teams.
  const phones = new Map(
    (
      await getPool().query<{ id: string; phone: string }>("select id, phone from players where id = any($1::uuid[])", [
        teams.flatMap((t) => t.players.map((p) => p.id)),
      ])
    ).rows.map((r) => [r.id, r.phone]),
  );
  res.json({
    ...event,
    categories: await categoriesOf(getPool(), id),
    teams: teams.map((t) => ({ ...t, players: t.players.map((p) => ({ ...p, phone: phones.get(p.id) })) })),
  });
});

adminRouter.patch("/events/:id", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const b = parse(updateEventSchema, req.body);
  await withTx(async (c) => {
    const cur = (await c.query<{ status: string }>("select status from events where id = $1 for update", [id])).rows[0];
    if (!cur) throw new HttpError(404, "Event not found", "not_found");
    if (cur.status === "rated" && b.status) throw new HttpError(409, "Un-rate the event before changing its status.", "bad_status");
    if (b.status === "open") {
      const n = (await c.query<{ n: number }>("select count(*)::int n from categories where event_id = $1", [id])).rows[0]!.n;
      if (!n) throw new HttpError(409, "Add at least one category before opening entries.", "no_categories");
    }
    const cols: [string, unknown][] = [];
    if (b.slug !== undefined) cols.push(["slug", b.slug]);
    if (b.name !== undefined) cols.push(["name", b.name]);
    if (b.description !== undefined) cols.push(["description", b.description]);
    if (b.startsOn !== undefined) cols.push(["starts_on", b.startsOn]);
    if (b.venue !== undefined) cols.push(["venue", b.venue]);
    if (b.feeRupees !== undefined) cols.push(["fee_paise", b.feeRupees * 100]);
    if (b.teamCap !== undefined) cols.push(["team_cap", b.teamCap]);
    if (b.courts !== undefined) cols.push(["courts", b.courts]);
    if (b.startTime !== undefined) cols.push(["start_time", b.startTime]);
    if (b.status !== undefined) cols.push(["status", b.status]);
    if (!cols.length) return;
    await c
      .query(
        `update events set ${cols.map(([col], i) => `${col} = $${i + 2}`).join(", ")}, updated_at = now() where id = $1`,
        [id, ...cols.map(([, v]) => v)],
      )
      .catch((err) => {
        if (err.code === "23505") throw new HttpError(409, "That link name is taken.", "slug_taken");
        throw err;
      });
  });
  res.json(await eventOr404(id));
});

const categorySchema = z.object({
  kind: z.enum(["doubles", "mixed"]),
  name: z.string().trim().min(1).max(60),
  maxGrade: z.enum(["A", "B", "C", "D", "E"]).nullable().default(null),
  scoring: z.lazy(() => scoringSchema).optional(),
  // Doubles only: men's, women's, or open (null).
  gender: z.enum(["male", "female"]).nullable().default(null),
});

adminRouter.post("/events/:id/categories", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const b = parse(categorySchema, req.body);
  if (b.kind === "mixed" && b.gender) throw new HttpError(400, "Mixed doubles is always one man and one woman.", "mixed_gender");
  const { rows } = await getPool()
    .query<{ id: string }>("insert into categories (event_id, kind, name, max_grade, gender, scoring) values ($1, $2, $3, $4, $5, $6::jsonb) returning id", [
      id,
      b.kind,
      b.name,
      b.maxGrade,
      b.gender,
      JSON.stringify(b.scoring ?? DEFAULT_SCORING),
    ])
    .catch((err) => {
      if (err.code === "23505") throw new HttpError(409, "A category with that name exists.", "duplicate");
      if (err.code === "23503") throw new HttpError(404, "Event not found", "not_found");
      throw err;
    });
  res.status(201).json({ id: rows[0]!.id });
});

const gameFormatSchema = z.object({
  points: z.union([z.literal(11), z.literal(15), z.literal(21)]),
  deuce: z.boolean(),
  games: z.union([z.literal(1), z.literal(3)]),
});
const scoringSchema = z.object({ group: gameFormatSchema, knockout: gameFormatSchema });

/** Change a doubles category to men's, women's or open, and/or its scoring format. Refused if entered teams wouldn't fit. */
adminRouter.patch("/categories/:id", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const { gender, scoring } = parse(
    z.object({ gender: z.enum(["male", "female"]).nullable().optional(), scoring: scoringSchema.optional() }),
    req.body,
  );
  const cat = (await getPool().query<{ kind: string }>("select kind from categories where id = $1", [id])).rows[0];
  if (!cat) throw new HttpError(404, "Category not found", "not_found");
  if (scoring) await getPool().query("update categories set scoring = $2 where id = $1", [id, JSON.stringify(scoring)]);
  if (gender === undefined) return void res.json({ ok: true });
  if (cat.kind === "mixed" && gender) throw new HttpError(400, "Mixed doubles is always one man and one woman.", "mixed_gender");
  if (gender) {
    const { rowCount } = await getPool().query(
      `select 1 from teams t join players p on p.id in (t.player1_id, t.player2_id)
        where t.category_id = $1 and t.status in ('pending_payment', 'confirmed') and p.gender is distinct from $2::gender limit 1`,
      [id, gender],
    );
    if (rowCount) throw new HttpError(409, `Some entered teams aren't all ${gender === "male" ? "men" : "women"}. Move or remove them first.`, "teams_dont_fit");
  }
  await getPool().query("update categories set gender = $2 where id = $1", [id, gender]);
  res.json({ ok: true });
});

adminRouter.delete("/categories/:id", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const used = await getPool().query("select 1 from teams where category_id = $1 limit 1", [id]);
  if (used.rowCount) throw new HttpError(409, "Teams have entered this category. Move them first.", "in_use");
  await getPool().query("delete from categories where id = $1", [id]);
  res.json({ ok: true });
});

// ---- Entries, draw and results ----------------------------------------------

const teamUpdateSchema = z.object({
  status: z.enum(["pending_payment", "confirmed", "removed"]).optional(),
  paymentStatus: z.enum(["unpaid", "paid", "waived", "refunded"]).optional(),
  seed: z.number().int().min(1).max(128).nullable().optional(),
});

/** Organiser review: confirm (e.g. paid in cash), remove, or set a seed override. */
adminRouter.patch("/teams/:id", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const b = parse(teamUpdateSchema, req.body);
  const { rowCount } = await getPool().query(
    `update teams set status = coalesce($2::team_status, status), payment_status = coalesce($3::payment_status, payment_status),
            seed = case when $4 then $5::int else seed end, updated_at = now()
      where id = $1`,
    [id, b.status ?? null, b.paymentStatus ?? null, b.seed !== undefined, b.seed ?? null],
  );
  if (!rowCount) throw new HttpError(404, "Team not found", "not_found");
  res.json({ ok: true });
});

adminRouter.post("/events/:id/categories/:cid/draw", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const cid = parse(z.uuid(), req.params.cid);
  res.json(await withTx((c) => drawGroups(c, id, cid)));
});

adminRouter.post("/events/:id/categories/:cid/knockouts", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const cid = parse(z.uuid(), req.params.cid);
  res.json(await withTx((c) => drawKnockouts(c, id, cid)));
});

/** Enter or correct a score. Every save is a new version; the latest one counts. */
adminRouter.post("/matches/:id/result", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const b = parse(resultSchema, req.body);
  res.json(await withTx((c) => recordResult(c, id, b, req.player!.id)));
});

// ---- Event day: courts ---------------------------------------------------------

/** Live board for the Courts panel: never cached, drafts included. */
adminRouter.get("/live/:slug", async (req, res) => {
  res.set("cache-control", "no-store");
  res.json(await liveView(getPool(), req.params.slug, true));
});

/** Put a match on a court; it shows as live on the public page. */
adminRouter.post("/matches/:id/start", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const b = parse(startSchema, req.body);
  res.json(await withTx((c) => startMatch(c, id, b.court)));
});

/** Running score while the match is on court. The result endpoint ends it. */
adminRouter.post("/matches/:id/live", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const b = parse(liveScoreSchema, req.body);
  res.json(await withTx((c) => setLiveScore(c, id, b.games)));
});

/** Take a match off court without a result (started by mistake). */
adminRouter.post("/matches/:id/stop", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  res.json(await withTx((c) => stopMatch(c, id)));
});

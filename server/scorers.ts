// Scorers: the organiser names people (by mobile number) who may keep the score for one event.
// A scorer can only update the running score of a match that is already on court and save its
// final score. They can't start matches, take them off court, correct results, or touch anything else.
import { Router } from "express";
import { z } from "zod";
import { requireAuth, type SessionPlayer } from "./auth.js";
import { getPool } from "./db.js";
import { recordResult, resultSchema } from "./draw/service.js";
import { withTx } from "./events.js";
import { HttpError, parse } from "./http.js";
import { liveScoreSchema, liveView, setLiveScore } from "./live/service.js";
import { normalizePhone } from "./phone.js";

// ---- Organiser: manage an event's scorers -------------------------------------

export async function listScorers(eventId: string) {
  const { rows } = await getPool().query<{ phone: string; player_id: string | null; name: string | null; created_at: Date }>(
    `select s.phone, p.id player_id, p.name, s.created_at
       from event_scorers s left join players p on p.phone = s.phone
      where s.event_id = $1 order by s.created_at`,
    [eventId],
  );
  return rows.map((r) => ({ phone: r.phone, playerId: r.player_id, name: r.name, addedAt: r.created_at }));
}

/** Mounted on the admin router (organisers only). */
export const scorerAdminRouter = Router();

scorerAdminRouter.get("/events/:id/scorers", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  res.json(await listScorers(id));
});

scorerAdminRouter.post("/events/:id/scorers", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const b = parse(z.object({ phone: z.string().max(20) }), req.body);
  const phone = normalizePhone(b.phone);
  const ev = await getPool().query("select 1 from events where id = $1", [id]);
  if (!ev.rowCount) throw new HttpError(404, "Event not found", "not_found");
  await getPool().query(
    `insert into event_scorers (event_id, phone, added_by) values ($1, $2, $3) on conflict do nothing`,
    [id, phone, req.player!.id],
  );
  res.status(201).json(await listScorers(id));
});

scorerAdminRouter.delete("/events/:id/scorers/:phone", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const phone = normalizePhone(req.params.phone);
  await getPool().query("delete from event_scorers where event_id = $1 and phone = $2", [id, phone]);
  res.json(await listScorers(id));
});

// ---- Scorer: keep the score ---------------------------------------------------

/** Events this player may score: assigned ones that haven't finished. Organisers use the Courts panel. */
export async function scoringEvents(phone: string) {
  const { rows } = await getPool().query<{ slug: string; name: string; status: string; starts_on: string | null }>(
    `select e.slug, e.name, e.status, to_char(e.starts_on, 'YYYY-MM-DD') starts_on
       from event_scorers s join events e on e.id = s.event_id
      where s.phone = $1 and e.status not in ('completed', 'rated')
      order by e.starts_on nulls last, e.name`,
    [phone],
  );
  return rows.map((r) => ({ slug: r.slug, name: r.name, status: r.status, startsOn: r.starts_on }));
}

async function canScore(player: SessionPlayer, where: "slug" | "match", value: string) {
  if (player.is_admin) return true;
  const sql =
    where === "slug"
      ? `select 1 from event_scorers s join events e on e.id = s.event_id where e.slug = $1 and s.phone = $2`
      : `select 1 from event_scorers s join matches m on m.event_id = s.event_id where m.id = $1 and s.phone = $2`;
  return !!(await getPool().query(sql, [value, player.phone])).rowCount;
}

async function requireScorer(player: SessionPlayer, where: "slug" | "match", value: string) {
  if (!(await canScore(player, where, value))) throw new HttpError(403, "You aren't a scorer for this event.", "forbidden");
}

export const scoreRouter = Router();
scoreRouter.use(requireAuth);

scoreRouter.get("/events", async (req, res) => {
  res.set("cache-control", "no-store");
  res.json(await scoringEvents(req.player!.phone));
});

/** Same board as the organiser's Courts panel, never cached. */
scoreRouter.get("/live/:slug", async (req, res) => {
  res.set("cache-control", "no-store");
  await requireScorer(req.player!, "slug", req.params.slug);
  res.json(await liveView(getPool(), req.params.slug, true));
});

scoreRouter.post("/matches/:id/live", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  await requireScorer(req.player!, "match", id);
  const b = parse(liveScoreSchema, req.body);
  res.json(await withTx((c) => setLiveScore(c, id, b.games)));
});

/** Final score of a match on court. Ends the match. Corrections stay with the organiser. */
scoreRouter.post("/matches/:id/result", async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  await requireScorer(req.player!, "match", id);
  const b = parse(resultSchema, { games: (req.body ?? {}).games, outcome: "completed" });
  res.json(
    await withTx(async (c) => {
      const m = (
        await c.query<{ started_at: Date | null; has_result: boolean }>(
          `select m.started_at, exists(select 1 from match_results r where r.match_id = m.id) has_result
             from matches m where m.id = $1 for update`,
          [id],
        )
      ).rows[0];
      if (!m) throw new HttpError(404, "Match not found", "not_found");
      if (!m.started_at || m.has_result) throw new HttpError(409, "This match isn't on court.", "not_live");
      return recordResult(c, id, b, req.player!.id);
    }),
  );
});

import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { gradeAbove, gradeOf, type Grade, type RatingKind } from "../shared/rating.js";
import { requireAuth } from "./auth.js";
import { getPool } from "./db.js";
import { drawView } from "./draw/service.js";
import { featuredLive, liveView } from "./live/service.js";
import { HttpError, parse } from "./http.js";
import { normalizePhone } from "./phone.js";
import { normalizeScoring } from "../shared/scoring.js";

export type Gender = "male" | "female";

/** Teams holding a place toward the event's cap. */
export const ACTIVE_TEAM = "status in ('pending_payment', 'confirmed')";

export async function withTx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

/** Highest grade in the last 12 months (current rating included) for each player, for one kind. */
export async function peakRatings(db: PoolClient | ReturnType<typeof getPool>, playerIds: string[], kind: RatingKind) {
  const { rows } = await db.query<{ player_id: string; rating: number; peak: number }>(
    `select r.player_id, r.rating,
            greatest(r.rating, coalesce((
              select max(h.rating_after) from rating_history h
               where h.player_id = r.player_id and h.kind = r.kind and h.rated_at > now() - interval '12 months'
            ), r.rating)) as peak
       from ratings r where r.player_id = any($1::uuid[]) and r.kind = $2`,
    [playerIds, kind],
  );
  return new Map(rows.map((r) => [r.player_id, { rating: r.rating, peak: r.peak, peakGrade: gradeOf(r.peak) }]));
}

export type EventRow = {
  id: string; slug: string; name: string; description: string | null; starts_on: string | null; venue: string | null;
  fee_paise: number; team_cap: number; status: string; entries: number; courts: number; start_time: string | null;
};

const EVENT_COLS = `e.id, e.slug, e.name, e.description, to_char(e.starts_on, 'YYYY-MM-DD') as starts_on, e.venue, e.fee_paise,
  e.team_cap, e.status, e.courts, to_char(e.start_time, 'HH24:MI') as start_time, (select count(*)::int from teams t where t.event_id = e.id and t.${ACTIVE_TEAM}) as entries`;

export function eventJson(e: EventRow) {
  return {
    id: e.id,
    slug: e.slug,
    name: e.name,
    description: e.description,
    startsOn: e.starts_on,
    venue: e.venue,
    feeRupees: e.fee_paise / 100,
    teamCap: e.team_cap,
    courts: e.courts,
    startTime: e.start_time,
    status: e.status,
    entries: e.entries,
    spotsLeft: Math.max(0, e.team_cap - e.entries),
    registrationOpen: e.status === "open" && e.entries < e.team_cap,
  };
}

export async function getEvent(db: PoolClient | ReturnType<typeof getPool>, where: string, value: string) {
  const { rows } = await db.query<EventRow>(`select ${EVENT_COLS} from events e where ${where} = $1`, [value]);
  return rows[0];
}

export async function categoriesOf(db: PoolClient | ReturnType<typeof getPool>, eventId: string) {
  const { rows } = await db.query<{ id: string; kind: RatingKind; name: string; max_grade: Grade | null; gender: Gender | null; scoring: unknown; entries: number }>(
    `select c.id, c.kind, c.name, c.max_grade, c.gender, c.scoring,
            (select count(*)::int from teams t where t.category_id = c.id and t.${ACTIVE_TEAM}) as entries
       from categories c where c.event_id = $1 order by c.kind, c.max_grade nulls first, c.name`,
    [eventId],
  );
  return rows.map((c) => ({ id: c.id, kind: c.kind, name: c.name, maxGrade: c.max_grade, gender: c.gender, scoring: normalizeScoring(c.scoring), entries: c.entries }));
}

type TeamRow = {
  id: string; category_id: string | null; status: string; payment_status: string; seed: number | null; created_at: Date;
  p1_id: string; p1_name: string; p2_id: string; p2_name: string; kind: RatingKind | null;
  p1_rating: number | null; p2_rating: number | null;
};

export async function teamsOf(db: PoolClient | ReturnType<typeof getPool>, eventId: string, activeOnly: boolean) {
  const { rows } = await db.query<TeamRow>(
    `select t.id, t.category_id, t.status, t.payment_status, t.seed, t.created_at, c.kind,
            p1.id p1_id, p1.name p1_name, p2.id p2_id, p2.name p2_name, r1.rating p1_rating, r2.rating p2_rating
       from teams t
       join players p1 on p1.id = t.player1_id
       join players p2 on p2.id = t.player2_id
       left join categories c on c.id = t.category_id
       left join ratings r1 on r1.player_id = t.player1_id and r1.kind = c.kind
       left join ratings r2 on r2.player_id = t.player2_id and r2.kind = c.kind
      where t.event_id = $1 ${activeOnly ? `and t.${ACTIVE_TEAM}` : ""}
      order by t.created_at`,
    [eventId],
  );
  return rows.map((t) => {
    const avg = t.p1_rating != null && t.p2_rating != null ? Math.round((t.p1_rating + t.p2_rating) / 2) : null;
    return {
      id: t.id,
      categoryId: t.category_id,
      status: t.status,
      paymentStatus: t.payment_status,
      seed: t.seed,
      enteredAt: t.created_at,
      players: [
        { id: t.p1_id, name: t.p1_name, rating: t.p1_rating == null ? null : Math.round(t.p1_rating) },
        { id: t.p2_id, name: t.p2_name, rating: t.p2_rating == null ? null : Math.round(t.p2_rating) },
      ],
      teamRating: avg,
      teamGrade: avg == null ? null : gradeOf(avg),
    };
  });
}

export const eventsRouter = Router();

/** Browsers always ask again; the CDN answers for 5 s, then serves the old copy while refreshing. */
const SHARED_CACHE = "public, max-age=0, s-maxage=5, stale-while-revalidate=10";

eventsRouter.get("/", async (_req, res) => {
  const { rows } = await getPool().query<EventRow>(
    `select ${EVENT_COLS} from events e where e.status <> 'draft' order by e.starts_on nulls last, e.created_at`,
  );
  const out = [];
  for (const e of rows) out.push({ ...eventJson(e), categories: await categoriesOf(getPool(), e.id) });
  res.json(out);
});

/** The landing page's live score: one match on court right now, if any event is running. */
eventsRouter.get("/live/featured", async (_req, res) => {
  res.set("cache-control", SHARED_CACHE);
  res.json(await featuredLive(getPool()));
});

eventsRouter.get("/:slug", async (req, res) => {
  const e = await getEvent(getPool(), "e.slug", req.params.slug);
  if (!e || (e.status === "draft" && !req.player?.is_admin)) throw new HttpError(404, "Event not found", "not_found");
  const teams = await teamsOf(getPool(), e.id, true);
  const myTeams = req.player ? teams.filter((t) => t.players.some((p) => p.id === req.player!.id)) : [];
  res.json({
    ...eventJson(e),
    categories: await categoriesOf(getPool(), e.id),
    teams: teams.map(({ paymentStatus: _p, ...t }) => t),
    myTeams,
  });
});

eventsRouter.get("/:slug/draw", async (req, res) => {
  const e = await getEvent(getPool(), "e.slug", req.params.slug);
  if (!e || (e.status === "draft" && !req.player?.is_admin)) throw new HttpError(404, "Event not found", "not_found");
  res.json(await drawView(getPool(), e.id));
});

/**
 * Public live board: courts (now and next), group tables and time-ordered fixtures with estimates.
 * Shared by every viewer through Vercel's CDN for a few seconds, so database work stays flat however
 * many phones poll. The same for everyone (drafts never show here); organisers use /admin/live/:slug.
 */
eventsRouter.get("/:slug/live", async (req, res) => {
  const view = await liveView(getPool(), req.params.slug, false);
  res.set("cache-control", SHARED_CACHE);
  res.json(view);
});

const registerSchema = z.object({ categoryId: z.uuid(), partnerPhone: z.string().max(20) });

/**
 * Enter a pair. Rules: event open and under its cap (shared by all categories); both players have
 * profiles; mixed needs a man and a woman; each player's 12-month peak grade (for the category's kind)
 * is within the category's limit; neither player is already entered for that kind in this event.
 */
eventsRouter.post("/:slug/register", requireAuth, async (req, res) => {
  const body = parse(registerSchema, req.body);
  const partnerPhone = normalizePhone(body.partnerPhone);

  const team = await withTx(async (c) => {
    const ev = await c.query<{ id: string; status: string; team_cap: number; fee_paise: number }>(
      "select id, status, team_cap, fee_paise from events where slug = $1 for update",
      [req.params.slug],
    );
    const e = ev.rows[0];
    if (!e || e.status === "draft") throw new HttpError(404, "Event not found", "not_found");
    if (e.status !== "open") throw new HttpError(409, "Entries for this event are closed.", "closed");

    const cat = (
      await c.query<{ id: string; kind: RatingKind; name: string; max_grade: Grade | null; gender: Gender | null }>(
        "select id, kind, name, max_grade, gender from categories where id = $1 and event_id = $2",
        [body.categoryId, e.id],
      )
    ).rows[0];
    if (!cat) throw new HttpError(400, "Pick a category of this event.", "bad_category");

    const players = (
      await c.query<{ id: string; phone: string; name: string | null; gender: string | null; onboarded_at: Date | null }>(
        "select id, phone, name, gender, onboarded_at from players where id = $1 or phone = $2",
        [req.player!.id, partnerPhone],
      )
    ).rows;
    const me = players.find((p) => p.id === req.player!.id)!;
    const partner = players.find((p) => p.phone === partnerPhone && p.id !== me.id);
    if (!me.onboarded_at) throw new HttpError(409, "Finish your profile first.", "not_onboarded");
    if (partnerPhone === me.phone) throw new HttpError(400, "Enter your partner's number, not yours.", "self_partner");
    if (!partner?.onboarded_at) {
      throw new HttpError(409, "Your partner needs to sign up on the site first, with that mobile number.", "partner_not_found");
    }
    if (cat.kind === "mixed" && me.gender === partner.gender) {
      throw new HttpError(409, "Mixed doubles needs one man and one woman.", "mixed_pair");
    }
    if (cat.gender) {
      const out = [me, partner].find((p) => p.gender !== cat.gender);
      if (out) {
        const who = out.id === me.id ? "You" : (partner.name ?? "Your partner");
        throw new HttpError(
          409,
          `${cat.name} is a ${cat.gender === "male" ? "men's" : "women's"} doubles category, so ${who} can't enter it.`,
          "category_gender",
        );
      }
    }
    if (cat.kind === "doubles" && me.gender !== partner.gender) {
      throw new HttpError(409, "Doubles pairs are two men or two women. Enter a mixed category for a man and a woman.", "doubles_pair");
    }

    const dup = await c.query<{ name: string | null }>(
      `select p.name from teams t join categories c on c.id = t.category_id
         join players p on p.id = any(array[t.player1_id, t.player2_id])
        where t.event_id = $1 and c.kind = $2 and t.${ACTIVE_TEAM} and p.id = any($3::uuid[])`,
      [e.id, cat.kind, [me.id, partner.id]],
    );
    if (dup.rows.length) {
      const who = dup.rows[0]!.name ?? "A player";
      throw new HttpError(409, `${who} is already entered in ${cat.kind === "mixed" ? "mixed doubles" : "doubles"} at this event.`, "already_entered");
    }

    if (cat.max_grade) {
      const peaks = await peakRatings(c, [me.id, partner.id], cat.kind);
      for (const p of [me, partner]) {
        const peak = peaks.get(p.id);
        if (peak && gradeAbove(peak.peakGrade, cat.max_grade)) {
          throw new HttpError(
            409,
            `${p.id === me.id ? "Your" : `${partner.name}'s`} highest ${cat.kind === "mixed" ? "mixed" : "doubles"} grade in the last 12 months is ${peak.peakGrade}, above this category's limit of ${cat.max_grade}.`,
            "grade_too_high",
          );
        }
      }
    }

    const count = (await c.query<{ n: number }>(`select count(*)::int n from teams where event_id = $1 and ${ACTIVE_TEAM}`, [e.id])).rows[0]!.n;
    if (count >= e.team_cap) throw new HttpError(409, "This event is full.", "full");

    const free = e.fee_paise === 0;
    const t = await c.query<{ id: string }>(
      `insert into teams (event_id, category_id, player1_id, player2_id, entered_by, status, payment_status)
       values ($1, $2, $3, $4, $3, $5, $6) returning id`,
      [e.id, cat.id, me.id, partner.id, free ? "confirmed" : "pending_payment", free ? "waived" : "unpaid"],
    );
    return { id: t.rows[0]!.id, status: free ? "confirmed" : "pending_payment" };
  });
  res.status(201).json(team);
});

/** A team member withdraws an unpaid entry (paid entries go through the organiser for a refund). */
eventsRouter.post("/:slug/teams/:teamId/withdraw", requireAuth, async (req, res) => {
  const teamId = parse(z.uuid(), req.params.teamId);
  const { rows } = await getPool().query(
    `update teams t set status = 'withdrawn', updated_at = now()
       from events e
      where t.id = $1 and e.id = t.event_id and e.slug = $2 and t.payment_status in ('unpaid', 'waived')
        and t.${ACTIVE_TEAM} and $3 in (t.player1_id, t.player2_id)
        and e.status in ('open', 'closed')
      returning t.id`,
    [teamId, req.params.slug, req.player!.id],
  );
  if (!rows[0]) throw new HttpError(409, "This entry can't be withdrawn here. Contact the organiser.", "cannot_withdraw");
  res.json({ ok: true });
});

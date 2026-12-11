// Live event day: public court board and group timelines, plus the organiser's court controls
// (put a match on court, keep its running score, take it off again). Results still go
// through recordResult, which ends the match.
import type { PoolClient } from "pg";
import { z } from "zod";
import type { getPool } from "../db.js";
import { drawView } from "../draw/service.js";
import { HttpError } from "../http.js";
import { DEFAULT_GAME, expectedMinutes, formatFor } from "../../shared/scoring.js";
import { averageMatchMinutes, courtLabels, projectSchedule, type PlanMatch } from "./schedule.js";

type Db = PoolClient | ReturnType<typeof getPool>;

const MINUTE = 60_000;

const STAGE_ORDER = { group: 0, main: 1, plate: 1 } as const;

type LiveEvent = {
  id: string; slug: string; name: string; venue: string | null; starts_on: string | null; status: string;
  courts: number; start_time: string | null; day_start: Date | null;
};

async function liveEvent(db: Db, where: string, value: string) {
  const { rows } = await db.query<LiveEvent>(
    `select e.id, e.slug, e.name, e.venue, to_char(e.starts_on, 'YYYY-MM-DD') as starts_on, e.status, e.courts,
            to_char(e.start_time, 'HH24:MI') as start_time,
            case when e.starts_on is not null and e.start_time is not null
                 then (e.starts_on + e.start_time) at time zone 'Asia/Kolkata' end as day_start
       from events e where ${where} = $1`,
    [value],
  );
  return rows[0];
}

/** Short pair names for boards: "Arun / Vijay". */
async function teamLabels(db: Db, eventId: string) {
  const { rows } = await db.query<{ id: string; p1: string | null; p2: string | null }>(
    `select t.id, p1.name p1, p2.name p2 from teams t
       join players p1 on p1.id = t.player1_id join players p2 on p2.id = t.player2_id
      where t.event_id = $1`,
    [eventId],
  );
  const first = (n: string | null) => (n ?? "?").trim().split(/\s+/)[0];
  return Object.fromEntries(rows.map((r) => [r.id, `${first(r.p1)} / ${first(r.p2)}`]));
}

export type LiveStatus = "done" | "live" | "upcoming";

/** Everything the public live page shows, from one read. */
export async function liveView(db: Db, slug: string, isAdmin: boolean) {
  const e = await liveEvent(db, "e.slug", slug);
  if (!e || (e.status === "draft" && !isAdmin)) throw new HttpError(404, "Event not found", "not_found");
  // Whole minutes only: the payload must stay byte-identical between polls while nothing changes,
  // so the CDN and browsers can answer with 304 Not Modified. Estimates are shown as HH:MM anyway.
  const now = Math.ceil(Date.now() / MINUTE) * MINUTE;
  const [cats, teams] = await Promise.all([drawView(db, e.id), teamLabels(db, e.id)]);

  const all = cats.flatMap((c, ci) =>
    c.matches.map((m) => {
      const status: LiveStatus = m.result ? "done" : m.startedAt ? "live" : "upcoming";
      const format = formatFor(c.scoring, m.stage);
      return { ...m, categoryId: c.categoryId, categoryName: c.name, ci, status, format, expected: expectedMinutes(format) };
    }),
  );

  // Timed matches are scaled to a standard best-of-3-to-21 length, so a day of short formats
  // speeds up every estimate in proportion; each match then gets its own format's share.
  const STANDARD = expectedMinutes(DEFAULT_GAME);
  const timing = averageMatchMinutes(
    all
      .filter((m) => m.startedAt && m.finishedAt && m.result?.outcome !== "walkover")
      .map((m) => ({ finishedAt: Date.parse(m.finishedAt!), ms: ((Date.parse(m.finishedAt!) - Date.parse(m.startedAt!)) * STANDARD) / m.expected })),
  );
  const pace = timing.minutes / STANDARD;

  // Play order for waiting matches: groups before knockouts, then round by round, and within a
  // round the categories and groups take turns so every group moves forward together.
  const ordered = [...all].sort(
    (a, b) =>
      STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] ||
      a.round - b.round ||
      a.position - b.position ||
      a.ci - b.ci ||
      (a.groupLabel ?? "").localeCompare(b.groupLabel ?? "") ||
      (a.stage === b.stage ? 0 : a.stage === "main" ? -1 : 1),
  );
  const order = new Map(ordered.map((m, i) => [m.id, i]));
  const courts = courtLabels(e.courts, all.map((m) => m.court));
  const running = ["in_progress"].includes(e.status);
  const plan = running
    ? projectSchedule({
        matches: all.map<PlanMatch>((m) => ({
          id: m.id,
          team1: m.team1Id,
          team2: m.team2Id,
          court: m.court,
          startedAt: m.startedAt ? Date.parse(m.startedAt) : null,
          done: m.status === "done",
          order: order.get(m.id)!,
          minutes: m.expected * pace,
        })),
        courts,
        now,
        matchMinutes: timing.minutes,
        dayStart: e.day_start?.getTime() ?? null,
      })
    : new Map();

  const matchJson = (m: (typeof all)[number]) => {
    const slot = plan.get(m.id);
    return {
      id: m.id,
      categoryId: m.categoryId,
      categoryName: m.categoryName,
      stage: m.stage,
      groupLabel: m.groupLabel,
      round: m.round,
      position: m.position,
      team1Id: m.team1Id,
      team2Id: m.team2Id,
      status: m.status,
      court: m.status === "upcoming" ? null : m.court,
      startedAt: m.startedAt,
      finishedAt: m.finishedAt,
      liveGames: m.status === "live" ? (m.liveGames ?? [[0, 0]]) : null,
      format: m.format,
      result: m.result,
      /** Projected start and court for a waiting match (null once it starts, or if teams aren't known). */
      estimate: slot ? { at: new Date(Math.ceil(slot.at / MINUTE) * MINUTE).toISOString(), court: slot.court } : null,
    };
  };
  const json = new Map(all.map((m) => [m.id, matchJson(m)]));

  const byCourt = courts.map((court) => {
    const live = all.find((m) => m.status === "live" && m.court === court);
    const next = [...plan.entries()]
      .filter(([, s]) => s.court === court)
      .sort((a, b) => a[1].at - b[1].at)
      .slice(0, 2)
      .map(([id]) => json.get(id)!);
    return { court, live: live ? json.get(live.id)! : null, next };
  });

  return {
    event: {
      id: e.id,
      slug: e.slug,
      name: e.name,
      venue: e.venue,
      startsOn: e.starts_on,
      startTime: e.start_time,
      status: e.status,
      courts: e.courts,
    },
    // Typical length of the matches still to play (or of the first format, before any draw).
    matchMinutes: Math.round(pace * (all.find((m) => m.status !== "done")?.expected ?? STANDARD) * 10) / 10,
    timedMatches: timing.timed,
    teams,
    courts: byCourt,
    categories: cats.map((c) => ({
      id: c.categoryId,
      name: c.name,
      kind: c.kind,
      scoring: c.scoring,
      groups: c.groups,
      rounds: c.rounds,
      matches: c.matches.map((m) => json.get(m.id)!),
    })),
  };
}

/** One live match for the landing page: the most recently updated one in a running event. */
export async function featuredLive(db: Db) {
  const { rows } = await db.query<{
    id: string; slug: string; name: string; match_id: string | null; court: string | null; category: string | null;
    group_label: string | null; team1_id: string | null; team2_id: string | null; live_games: [number, number][] | null;
  }>(
    `select e.id, e.slug, e.name, m.id match_id, m.court, c.name category, m.group_label, m.team1_id, m.team2_id, m.live_games
       from events e
       left join lateral (
         select m.* from matches m
          where m.event_id = e.id and m.started_at is not null
            and not exists (select 1 from match_results r where r.match_id = m.id)
          order by coalesce(m.live_updated_at, m.started_at) desc limit 1
       ) m on true
       left join categories c on c.id = m.category_id
      where e.status = 'in_progress'
      order by m.id is null, coalesce(m.live_updated_at, m.started_at) desc nulls last, e.starts_on desc nulls last
      limit 1`,
  );
  const r = rows[0];
  if (!r) return null;
  const teams = r.match_id ? await teamLabels(db, r.id) : {};
  return {
    event: { slug: r.slug, name: r.name },
    match: r.match_id
      ? {
          id: r.match_id,
          court: r.court,
          category: r.category,
          groupLabel: r.group_label,
          team1: teams[r.team1_id!] ?? "?",
          team2: teams[r.team2_id!] ?? "?",
          games: r.live_games ?? [[0, 0]],
        }
      : null,
  };
}

// ---- Organiser controls ------------------------------------------------------

type MatchState = {
  id: string; event_id: string; status: string; courts: number; court: string | null;
  team1_id: string | null; team2_id: string | null; started_at: Date | null; has_result: boolean;
};

async function lockMatch(c: PoolClient, matchId: string) {
  const m = (
    await c.query<MatchState>(
      `select m.id, m.event_id, e.status, e.courts, m.court, m.team1_id, m.team2_id, m.started_at,
              exists(select 1 from match_results r where r.match_id = m.id) as has_result
         from matches m join events e on e.id = m.event_id where m.id = $1 for update of m`,
      [matchId],
    )
  ).rows[0];
  if (!m) throw new HttpError(404, "Match not found", "not_found");
  if (m.status !== "in_progress") throw new HttpError(409, "Start the event (draw made) before running courts.", "bad_status");
  return m;
}

export const startSchema = z.object({ court: z.string().trim().min(1).max(20) });

/** Puts a match on court: it shows as live with a 0–0 score. */
export async function startMatch(c: PoolClient, matchId: string, court: string) {
  const m = await lockMatch(c, matchId);
  if (m.has_result) throw new HttpError(409, "This match already has a result.", "has_result");
  if (m.started_at) throw new HttpError(409, `This match is already on court ${m.court}.`, "already_live");
  if (!m.team1_id || !m.team2_id) throw new HttpError(409, "Both teams aren't known yet.", "teams_missing");
  // Serialise court changes per event so two organisers can't fill the same court at once.
  await c.query("select 1 from events where id = $1 for update", [m.event_id]);
  const clash = (
    await c.query<{ court: string; team1_id: string; team2_id: string }>(
      `select m.court, m.team1_id, m.team2_id from matches m
        where m.event_id = $1 and m.started_at is not null and m.id <> $2
          and not exists (select 1 from match_results r where r.match_id = m.id)`,
      [m.event_id, matchId],
    )
  ).rows;
  if (clash.some((x) => x.court === court)) throw new HttpError(409, `Court ${court} has a match on it. Finish that one first.`, "court_busy");
  if (clash.some((x) => [x.team1_id, x.team2_id].some((t) => t === m.team1_id || t === m.team2_id))) {
    throw new HttpError(409, "One of these teams is on court right now.", "team_busy");
  }
  await c.query(
    `update matches set court = $2, started_at = now(), finished_at = null, live_games = '[[0,0]]'::jsonb, live_updated_at = now()
      where id = $1`,
    [matchId, court],
  );
  return { ok: true };
}

export const liveScoreSchema = z.object({
  games: z.array(z.tuple([z.number().int().min(0).max(30), z.number().int().min(0).max(30)])).min(1).max(5),
});

/** Saves the running score of a live match. */
export async function setLiveScore(c: PoolClient, matchId: string, games: [number, number][]) {
  const m = await lockMatch(c, matchId);
  if (!m.started_at || m.has_result) throw new HttpError(409, "This match isn't on court.", "not_live");
  await c.query("update matches set live_games = $2::jsonb, live_updated_at = now() where id = $1", [matchId, JSON.stringify(games)]);
  return { ok: true };
}

/** Takes a match off court without a result (started by mistake): it goes back to waiting. */
export async function stopMatch(c: PoolClient, matchId: string) {
  const m = await lockMatch(c, matchId);
  if (!m.started_at || m.has_result) throw new HttpError(409, "This match isn't on court.", "not_live");
  await c.query(
    "update matches set court = null, started_at = null, live_games = null, live_updated_at = null where id = $1",
    [matchId],
  );
  return { ok: true };
}

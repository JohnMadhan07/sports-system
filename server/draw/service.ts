// Draw and results in the database: generate groups and knockouts per category, record results
// (immutable versions), advance knockout winners, and build the public draw view.
import type { PoolClient } from "pg";
import { z } from "zod";
import type { getPool } from "../db.js";
import { formatFor, normalizeScoring, scoreError } from "../../shared/scoring.js";
import { HttpError } from "../http.js";
import {
  GROUP_LABELS,
  knockout,
  mainAndPlate,
  makeGroups,
  nextSlot,
  roundRobin,
  seedOrder,
  standings,
  winnerFromGames,
  type DecidedMatch,
  type GameScore,
} from "./draw.js";

type Db = PoolClient | ReturnType<typeof getPool>;
type Stage = "group" | "main" | "plate";

type MatchRow = {
  id: string; category_id: string; stage: Stage; group_label: string | null; round: number; position: number;
  team1_id: string | null; team2_id: string | null; court: string | null;
  started_at: Date | null; finished_at: Date | null; live_games: GameScore[] | null;
  games: GameScore[] | null; outcome: string | null; winner_team_id: string | null; version: number | null;
};

async function categoryMatches(db: Db, categoryId: string): Promise<MatchRow[]> {
  const { rows } = await db.query<MatchRow>(
    `select m.id, m.category_id, m.stage, m.group_label, m.round, m.position, m.team1_id, m.team2_id, m.court,
            m.started_at, m.finished_at, m.live_games, r.games, r.outcome, r.winner_team_id, r.version
       from matches m left join latest_match_results r on r.match_id = m.id
      where m.category_id = $1
      order by m.stage, m.group_label nulls last, m.round, m.position`,
    [categoryId],
  );
  return rows;
}

const decided = (m: MatchRow): m is MatchRow & { team1_id: string; team2_id: string; winner_team_id: string } =>
  !!(m.team1_id && m.team2_id && m.winner_team_id);

const toDecided = (m: MatchRow & { team1_id: string; team2_id: string; winner_team_id: string }): DecidedMatch => ({
  team1: m.team1_id,
  team2: m.team2_id,
  games: m.games ?? [],
  outcome: m.outcome!,
  winner: m.winner_team_id,
});

/** Locks the event and checks the category belongs to it and the event is at a stage that allows draws. */
async function lockForDraw(c: PoolClient, eventId: string, categoryId: string) {
  const ev = (await c.query<{ status: string }>("select status from events where id = $1 for update", [eventId])).rows[0];
  if (!ev) throw new HttpError(404, "Event not found", "not_found");
  if (!["closed", "in_progress"].includes(ev.status)) {
    throw new HttpError(409, "Close entries before making the draw.", "bad_status");
  }
  const cat = (await c.query("select 1 from categories where id = $1 and event_id = $2", [categoryId, eventId])).rowCount;
  if (!cat) throw new HttpError(404, "Category not found", "not_found");
}

async function seededTeams(c: PoolClient, categoryId: string) {
  const { rows } = await c.query<{ id: string; seed: number | null; rating: number | null; created_at: Date }>(
    `select t.id, t.seed, (r1.rating + r2.rating) / 2 as rating, t.created_at
       from teams t
       join categories c on c.id = t.category_id
       left join ratings r1 on r1.player_id = t.player1_id and r1.kind = c.kind
       left join ratings r2 on r2.player_id = t.player2_id and r2.kind = c.kind
      where t.category_id = $1 and t.status = 'confirmed'`,
    [categoryId],
  );
  return seedOrder(rows.map((r) => ({ id: r.id, seed: r.seed, rating: r.rating, createdAt: r.created_at.getTime() })));
}

async function insertMatches(
  c: PoolClient,
  eventId: string,
  categoryId: string,
  stage: Stage,
  list: { groupLabel?: string; round: number; position: number; team1: string | null; team2: string | null }[],
) {
  if (!list.length) return;
  await c.query(
    `insert into matches (event_id, category_id, stage, group_label, round, position, team1_id, team2_id)
     select $1, $2, $3::match_stage, g, r, p, t1, t2
       from unnest($4::text[], $5::int[], $6::int[], $7::uuid[], $8::uuid[]) as x(g, r, p, t1, t2)`,
    [
      eventId,
      categoryId,
      stage,
      list.map((m) => m.groupLabel ?? null),
      list.map((m) => m.round),
      list.map((m) => m.position),
      list.map((m) => m.team1),
      list.map((m) => m.team2),
    ],
  );
}

/** Seeded groups (snake) with a round robin in each. Replaces an earlier draw if no results exist yet. */
export async function drawGroups(c: PoolClient, eventId: string, categoryId: string) {
  await lockForDraw(c, eventId, categoryId);
  const existing = await categoryMatches(c, categoryId);
  if (existing.some((m) => m.version != null)) {
    throw new HttpError(409, "Results are already in for this category, so the draw can't be remade.", "has_results");
  }
  const teams = await seededTeams(c, categoryId);
  if (teams.length < 2) throw new HttpError(409, "A category needs at least 2 confirmed teams for a draw.", "too_few");

  await c.query("delete from matches where category_id = $1", [categoryId]);
  const groups = makeGroups(teams.map((t) => t.id));
  await c.query("update teams set draw_group = null, draw_position = null where category_id = $1", [categoryId]);
  const placed = groups.flatMap((ids, gi) => ids.map((id, i) => ({ id, group: GROUP_LABELS[gi]!, pos: i + 1 })));
  await c.query(
    `update teams t set draw_group = x.g, draw_position = x.p
       from unnest($1::uuid[], $2::text[], $3::int[]) as x(id, g, p) where t.id = x.id`,
    [placed.map((x) => x.id), placed.map((x) => x.group), placed.map((x) => x.pos)],
  );
  const list = groups.flatMap((ids, gi) =>
    roundRobin(ids).map((p) => ({ groupLabel: GROUP_LABELS[gi]!, round: p.round, position: p.position, team1: p.team1, team2: p.team2 })),
  );
  await insertMatches(c, eventId, categoryId, "group", list);
  await c.query("update events set status = 'in_progress', updated_at = now() where id = $1 and status = 'closed'", [eventId]);
  return { groups: groups.length, matches: list.length };
}

/** Main and Plate knockouts from the final group tables. Replaces earlier knockouts if none are played. */
export async function drawKnockouts(c: PoolClient, eventId: string, categoryId: string) {
  await lockForDraw(c, eventId, categoryId);
  const all = await categoryMatches(c, categoryId);
  const group = all.filter((m) => m.stage === "group");
  if (!group.length) throw new HttpError(409, "Make the group draw first.", "no_groups");
  if (group.some((m) => !decided(m))) throw new HttpError(409, "Enter every group result first.", "groups_unfinished");
  if (all.some((m) => m.stage !== "group" && m.version != null)) {
    throw new HttpError(409, "Knockout results are already in, so the knockouts can't be remade.", "has_results");
  }

  const tables = groupTables(group, await groupMembers(c, categoryId));
  const { main, plate } = mainAndPlate(tables.map((t) => t.rows.map((r) => r.teamId)));
  await c.query("delete from matches where category_id = $1 and stage <> 'group'", [categoryId]);
  const mainKo = knockout(main);
  const plateKo = knockout(plate);
  await insertMatches(c, eventId, categoryId, "main", mainKo.matches);
  await insertMatches(c, eventId, categoryId, "plate", plateKo.matches);
  return { main: main.length, plate: plateKo.matches.length ? plate.length : 0 };
}

/** Group label -> team ids in seed order within the group. */
async function groupMembers(db: Db, categoryId: string) {
  const { rows } = await db.query<{ id: string; draw_group: string }>(
    "select id, draw_group from teams where category_id = $1 and draw_group is not null order by draw_group, draw_position",
    [categoryId],
  );
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.draw_group, [...(out.get(r.draw_group) ?? []), r.id]);
  return out;
}

function groupTables(group: MatchRow[], members: Map<string, string[]>) {
  const labels = [...new Set(group.map((m) => m.group_label!))].sort();
  return labels.map((label) => {
    const ms = group.filter((m) => m.group_label === label);
    return { label, rows: standings(members.get(label) ?? [], ms.filter(decided).map(toDecided)) };
  });
}

export const resultSchema = z
  .object({
    games: z
      .array(z.tuple([z.number().int().min(0).max(30), z.number().int().min(0).max(30)]))
      .max(5)
      .refine((gs) => gs.every(([a, b]) => a !== b), "a game can't be tied"),
    outcome: z.enum(["completed", "retired", "walkover"]).default("completed"),
    winner: z.union([z.literal(1), z.literal(2)]).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .superRefine((r, ctx) => {
    if (r.outcome === "completed") {
      const w = winnerFromGames(r.games);
      if (!r.games.length || !w) ctx.addIssue({ code: "custom", message: "enter the game scores; one team must win more games" });
      else if (r.winner && r.winner !== w) ctx.addIssue({ code: "custom", message: "the winner doesn't match the game scores" });
    } else if (!r.winner) {
      ctx.addIssue({ code: "custom", message: "pick the winning team" });
    }
    if (r.outcome === "walkover" && r.games.length) ctx.addIssue({ code: "custom", message: "a walkover has no scores" });
  });

/** Records a result as a new version, and moves a knockout winner into the next round. */
export async function recordResult(c: PoolClient, matchId: string, input: z.infer<typeof resultSchema>, by: string) {
  const m = (
    await c.query<MatchRow & { event_id: string; status: string }>(
      `select m.*, e.status from matches m join events e on e.id = m.event_id where m.id = $1 for update of m`,
      [matchId],
    )
  ).rows[0];
  if (!m) throw new HttpError(404, "Match not found", "not_found");
  if (m.status === "rated") throw new HttpError(409, "This event is rated. Undo ratings to change a score.", "rated");
  if (!["in_progress", "completed"].includes(m.status)) throw new HttpError(409, "The event hasn't started.", "bad_status");
  if (!m.team1_id || !m.team2_id) throw new HttpError(409, "Both teams aren't known yet.", "teams_missing");

  if (input.outcome === "completed") {
    const raw = (await c.query<{ scoring: unknown }>("select scoring from categories where id = $1", [m.category_id])).rows[0]?.scoring;
    const problem = scoreError(input.games, formatFor(normalizeScoring(raw), m.stage));
    if (problem) throw new HttpError(400, `Check the score: ${problem}.`, "bad_score");
  }

  if (m.stage === "group") {
    const ko = await c.query("select 1 from matches where category_id = $1 and stage <> 'group' limit 1", [m.category_id]);
    if (ko.rowCount) throw new HttpError(409, "Knockouts are drawn. Redo the knockouts to change a group result.", "knockouts_drawn");
  }

  const side = input.outcome === "completed" ? winnerFromGames(input.games)! : input.winner!;
  const winnerTeam = side === 1 ? m.team1_id : m.team2_id;

  if (m.stage !== "group") {
    const n = nextSlot(m.round, m.position);
    const next = (
      await c.query<{ id: string; team1_id: string | null; team2_id: string | null; has_result: boolean }>(
        `select m.id, m.team1_id, m.team2_id, exists(select 1 from match_results r where r.match_id = m.id) as has_result
           from matches m where category_id = $1 and stage = $2 and round = $3 and position = $4 for update`,
        [m.category_id, m.stage, n.round, n.position],
      )
    ).rows[0];
    if (next) {
      const current = n.slot === "team1" ? next.team1_id : next.team2_id;
      if (next.has_result && current !== winnerTeam) {
        throw new HttpError(409, "The next round is already played. Correct that result first.", "next_played");
      }
      await c.query(`update matches set ${n.slot}_id = $2 where id = $1`, [next.id, winnerTeam]);
    }
  }

  const v = (await c.query<{ v: number }>("select coalesce(max(version), 0) + 1 as v from match_results where match_id = $1", [matchId])).rows[0]!.v;
  await c.query(
    `insert into match_results (match_id, version, games, outcome, winner_team_id, recorded_by, note)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [matchId, v, JSON.stringify(input.games), input.outcome, winnerTeam, by, input.note ?? null],
  );
  // The court frees up; the first save is when the match ended (corrections keep that time).
  await c.query("update matches set finished_at = coalesce(finished_at, now()), live_games = null where id = $1", [matchId]);
  return { version: v, winnerTeamId: winnerTeam };
}

/** Public view of every category's groups, tables, knockouts and results. */
export async function drawView(db: Db, eventId: string) {
  const cats = (
    await db.query<{ id: string; name: string; kind: string; scoring: unknown }>(
      "select id, name, kind, scoring from categories where event_id = $1 order by kind, max_grade nulls first, name",
      [eventId],
    )
  ).rows;
  const out = [];
  for (const cat of cats) {
    const ms = await categoryMatches(db, cat.id);
    const group = ms.filter((m) => m.stage === "group");
    const rounds = (stage: Stage) => Math.max(0, ...ms.filter((m) => m.stage === stage).map((m) => m.round));
    out.push({
      categoryId: cat.id,
      name: cat.name,
      kind: cat.kind,
      scoring: normalizeScoring(cat.scoring),
      groups: groupTables(group, await groupMembers(db, cat.id)),
      rounds: { main: rounds("main"), plate: rounds("plate") },
      matches: ms.map((m) => ({
        id: m.id,
        stage: m.stage,
        groupLabel: m.group_label,
        round: m.round,
        position: m.position,
        team1Id: m.team1_id,
        team2Id: m.team2_id,
        court: m.court,
        startedAt: m.started_at?.toISOString() ?? null,
        finishedAt: m.finished_at?.toISOString() ?? null,
        liveGames: m.version ? null : m.live_games,
        result: m.version
          ? { games: m.games ?? [], outcome: m.outcome, winner: m.winner_team_id === m.team1_id ? 1 : 2, version: m.version }
          : null,
      })),
    });
  }
  return out;
}

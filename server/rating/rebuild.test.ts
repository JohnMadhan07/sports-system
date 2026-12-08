// DB integration test for the rating replay. Needs a migrated Postgres in TEST_DATABASE_URL.
import assert from "node:assert/strict";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;

test("rate an event, correct a score, un-rate, replay", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  process.env.DATABASE_URL = url;
  const { getPool } = await import("../db.js");
  const { setEventRated, rebuildRatings } = await import("./rebuild.js");
  const pool = getPool();
  t.after(() => pool.end());
  await pool.query("truncate players, events, otp_codes cascade");

  const one = async <T = any>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows[0] as T;
  const tx = async <T>(fn: (c: import("pg").PoolClient) => Promise<T>) => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      const out = await fn(c);
      await c.query("commit");
      return out;
    } catch (e) {
      await c.query("rollback");
      throw e;
    } finally {
      c.release();
    }
  };

  // 8 players: p0..p3 established-ish starts, p4..p7 new.
  const ids: string[] = [];
  for (let i = 0; i < 8; i++) {
    const p = await one<{ id: string }>(
      "insert into players (phone, name, gender, onboarded_at) values ($1, $2, $3, now()) returning id",
      [`+9190000000${10 + i}`, `P${i}`, i % 2 ? "female" : "male"],
    );
    ids.push(p.id);
    for (const kind of ["doubles", "mixed"]) {
      await pool.query(
        "insert into ratings (player_id, kind, rating, rd, volatility, start_rating, start_rd) values ($1, $2, $3, $4, 0.06, $3, $4)",
        [p.id, kind, 1500 + (i < 4 ? 100 : 0), i < 4 ? 120 : 350],
      );
    }
  }
  const ev = await one<{ id: string }>("insert into events (slug, name, starts_on, status) values ('e1', 'E1', '2027-01-10', 'completed') returning id");
  const dbl = await one<{ id: string }>("insert into categories (event_id, kind, name) values ($1, 'doubles', 'Open') returning id", [ev.id]);
  const team = async (a: number, b: number) =>
    (await one<{ id: string }>("insert into teams (event_id, category_id, player1_id, player2_id, status) values ($1, $2, $3, $4, 'confirmed') returning id", [ev.id, dbl.id, ids[a], ids[b]])).id;
  const tA = await team(0, 4);
  const tB = await team(1, 5);
  const tC = await team(2, 6);
  const match = async (t1: string, t2: string, pos: number) =>
    (await one<{ id: string }>("insert into matches (event_id, category_id, stage, group_label, position, team1_id, team2_id) values ($1, $2, 'group', 'A', $3, $4, $5) returning id", [ev.id, dbl.id, pos, t1, t2])).id;
  const m1 = await match(tA, tB, 1);
  const m2 = await match(tA, tC, 2);
  const m3 = await match(tB, tC, 3);
  const result = (m: string, v: number, games: number[][], winner: string, outcome = "completed") =>
    pool.query("insert into match_results (match_id, version, games, outcome, winner_team_id) values ($1, $2, $3, $4, $5)", [m, v, JSON.stringify(games), outcome, winner]);
  await result(m1, 1, [[21, 15], [21, 17]], tA);
  await result(m2, 1, [[21, 10], [21, 12]], tC); // typo: corrected below
  await result(m2, 2, [[21, 10], [21, 12]], tA); // correction: A won
  await result(m3, 1, [], tB, "walkover");

  const summary = await tx((c) => setEventRated(c, ev.id, true));
  assert.deepEqual(summary, { events: 1, matches: 3, players: { doubles: 6, mixed: 0 } });

  const r = async (i: number, kind = "doubles") =>
    one<{ rating: number; rd: number; events_played: number }>("select rating, rd, events_played from ratings where player_id = $1 and kind = $2", [ids[i], kind]);
  const a0 = await r(0);
  const a4 = await r(4);
  assert.ok(a0.rating > 1600 && a4.rating > 1500, "team A won both (correction applied)");
  assert.ok(a4.rating - 1500 > a0.rating - 1600, "new partner moves more");
  assert.equal(a0.events_played, 1);
  assert.equal((await r(0, "mixed")).events_played, 0, "mixed untouched");
  assert.equal((await r(3)).events_played, 0, "absent player untouched");

  const deltas = await pool.query("select match_id, delta from rating_match_deltas where player_id = $1", [ids[4]]);
  assert.equal(deltas.rowCount, 2, "walkover not rated");
  const sum = deltas.rows.reduce((s, d) => s + d.delta, 0);
  assert.ok(Math.abs(sum - (a4.rating - 1500)) < 1e-6, "per-match deltas sum to the event change");

  const h = await one("select rating_before, rating_after, rated_at from rating_history where player_id = $1", [ids[4]]);
  assert.equal(h.rating_before, 1500);
  assert.equal(new Date(h.rated_at).toISOString().slice(0, 10), "2027-01-10", "history dated by event date");

  // Replay is deterministic.
  await tx((c) => rebuildRatings(c));
  assert.ok(Math.abs((await r(4)).rating - a4.rating) < 1e-9);

  // Un-rating restores the starting ratings.
  await tx((c) => setEventRated(c, ev.id, false));
  const back = await r(4);
  assert.equal(back.rating, 1500);
  assert.equal(back.rd, 350);
  assert.equal(back.events_played, 0);
  assert.equal((await one("select count(*)::int n from rating_history")).n, 0);

  await assert.rejects(tx((c) => setEventRated(c, ev.id, false)), /isn't rated/);
});

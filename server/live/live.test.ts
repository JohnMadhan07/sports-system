// Event day through the API: courts, start a match, live score, finish, estimates and the public board.
import assert from "node:assert/strict";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;

test("live board: courts, live scores, finishing and estimates", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  process.env.ADMIN_PHONES = "9300000000";
  const { startApi } = await import("../test-helpers.js");
  const { client, stop, pool } = await startApi();
  t.after(stop);

  const admin = client();
  await admin.signIn("9300000000", { name: "Organiser", gender: "male" });
  const ev = (
    await admin.call("/admin/events", { body: { name: "Live test", feeRupees: 0, teamCap: 24, courts: 2, startTime: "08:30" } })
  ).body;
  assert.equal(ev.courts, 2);
  assert.equal(ev.startTime, "08:30");
  const cat = (await admin.call(`/admin/events/${ev.id}/categories`, { body: { kind: "doubles", name: "Open" } })).body.id;
  await admin.call(`/admin/events/${ev.id}`, { method: "PATCH", body: { status: "open" } });
  for (let i = 0; i < 8; i++) {
    const a = client();
    const b = client();
    await a.signIn(`93000001${String(i).padStart(2, "0")}`, { name: `Alpha${i} X`, gender: "male" });
    await b.signIn(`93000002${String(i).padStart(2, "0")}`, { name: `Beta${i} Y`, gender: "male" });
    await a.call(`/events/${ev.slug}/register`, { body: { categoryId: cat, partnerPhone: `93000002${String(i).padStart(2, "0")}` } });
  }

  const pub = client();
  assert.equal((await pub.call(`/admin/live/${ev.slug}`)).status, 401, "organiser board is private");
  assert.equal((await admin.call(`/admin/live/${ev.slug}`)).body.event.slug, ev.slug);
  let live = (await pub.call(`/events/${ev.slug}/live`)).body;
  assert.equal(live.courts.length, 2);
  assert.ok(live.courts.every((c: any) => !c.live && !c.next.length), "nothing before the draw");

  await admin.call(`/admin/events/${ev.id}`, { method: "PATCH", body: { status: "closed" } });
  assert.deepEqual((await admin.call(`/admin/events/${ev.id}/categories/${cat}/draw`, { body: {} })).body, { groups: 2, matches: 12 });

  live = (await pub.call(`/events/${ev.slug}/live`)).body;
  assert.equal(live.event.status, "in_progress");
  assert.equal(live.matchMinutes, 22);
  assert.equal(Object.keys(live.teams).length, 8);
  assert.match(Object.values(live.teams)[0] as string, /^Alpha\d \/ Beta\d$/, "short pair names");
  const groupA = live.categories[0].matches.filter((m: any) => m.groupLabel === "A");
  assert.equal(groupA.length, 6);
  assert.ok(live.categories[0].matches.every((m: any) => m.status === "upcoming" && m.estimate), "every group match has an estimate");
  assert.ok(live.courts.every((c: any) => c.next.length === 2), "two up next on each court");
  // First two estimates are now (or the printed start), one per court, A and B moving together.
  const first = live.courts.map((c: any) => c.next[0]);
  assert.deepEqual(new Set(first.map((m: any) => m.groupLabel)), new Set(["A", "B"]));

  // Put the suggested match on court 1.
  const m1 = live.courts[0].next[0];
  const start = (id: string, court: string) => admin.call(`/admin/matches/${id}/start`, { body: { court } });
  assert.equal((await pub.call(`/admin/matches/${m1.id}/start`, { body: { court: "1" } })).status, 401, "organisers only");
  assert.equal((await start(m1.id, "1")).status, 200);
  assert.equal((await start(m1.id, "2")).body.code, "already_live");
  const sameTeam = groupA.find((m: any) => m.id !== m1.id && [m.team1Id, m.team2Id].some((x: string) => x === m1.team1Id || x === m1.team2Id));
  assert.equal((await start(sameTeam.id, "2")).body.code, "team_busy");
  const other = live.categories[0].matches.find((m: any) => m.groupLabel === "B");
  assert.equal((await start(other.id, "1")).body.code, "court_busy");

  assert.equal((await admin.call(`/admin/matches/${m1.id}/live`, { body: { games: [[21, 15], [11, 9]] } })).status, 200);
  assert.equal((await admin.call(`/admin/matches/${other.id}/live`, { body: { games: [[1, 0]] } })).body.code, "not_live");

  live = (await pub.call(`/events/${ev.slug}/live`)).body;
  const c1 = live.courts.find((c: any) => c.court === "1");
  assert.equal(c1.live.id, m1.id);
  assert.deepEqual(c1.live.liveGames, [[21, 15], [11, 9]]);
  assert.ok(!live.courts.flatMap((c: any) => c.next).some((m: any) => m.id === m1.id));
  assert.ok(Date.parse(c1.next[0].estimate.at) > Date.now() + 15 * 60_000, "court 1's next waits for the live match");

  // Unchanged state must give an identical body, so ETags match and polls get 304s.
  const same = async () => JSON.stringify((await pub.call(`/events/${ev.slug}/live`)).body);
  let [a, b] = [await same(), await same()];
  if (a !== b) [a, b] = [await same(), await same()]; // crossed a minute boundary
  assert.equal(a, b, "live body is stable between polls");

  const featured = (await pub.call("/events/live/featured")).body;
  assert.equal(featured.event.slug, ev.slug);
  assert.equal(featured.match.court, "1");
  assert.deepEqual(featured.match.games, [[21, 15], [11, 9]]);

  // Pretend it took 30 minutes, then finish through the normal result endpoint.
  await pool.query("update matches set started_at = now() - interval '30 minutes' where id = $1", [m1.id]);
  assert.equal((await admin.call(`/admin/matches/${m1.id}/result`, { body: { games: [[21, 15], [21, 19]] } })).status, 200);
  live = (await pub.call(`/events/${ev.slug}/live`)).body;
  const done = live.categories[0].matches.find((m: any) => m.id === m1.id);
  assert.equal(done.status, "done");
  assert.ok(done.finishedAt);
  assert.equal(done.liveGames, null);
  assert.equal(live.timedMatches, 1);
  assert.ok(live.matchMinutes > 24 && live.matchMinutes < 26, `(22*2 + 30) / 3, got ${live.matchMinutes}`);
  assert.ok(!live.courts[0].live, "court 1 is free again");

  // Started by mistake: take it off court, it goes back to waiting.
  assert.equal((await start(other.id, "2")).status, 200);
  assert.equal((await admin.call(`/admin/matches/${other.id}/stop`, { body: {} })).status, 200);
  live = (await pub.call(`/events/${ev.slug}/live`)).body;
  const back = live.categories[0].matches.find((m: any) => m.id === other.id);
  assert.equal(back.status, "upcoming");
  assert.ok(back.estimate);

  // Scoring format: groups switch to 1 game to 15, no deuce. Scores, format and estimates follow.
  assert.equal(live.categories[0].matches[0].format.points, 21, "default best of 3 to 21");
  const fmt = { group: { points: 15, deuce: false, games: 1 }, knockout: { points: 21, deuce: true, games: 3 } };
  assert.equal((await admin.call(`/admin/categories/${cat}`, { method: "PATCH", body: { scoring: { group: { points: 13, deuce: false, games: 1 }, knockout: fmt.knockout } } })).status, 400);
  assert.equal((await admin.call(`/admin/categories/${cat}`, { method: "PATCH", body: { scoring: fmt } })).status, 200);
  live = (await pub.call(`/events/${ev.slug}/live`)).body;
  assert.deepEqual(live.categories[0].scoring, fmt);
  assert.deepEqual(live.categories[0].matches.find((m: any) => m.id === other.id).format, fmt.group);
  assert.ok(live.matchMinutes < 12, `short format estimates shorter matches, got ${live.matchMinutes}`);
  const bad = await admin.call(`/admin/matches/${other.id}/result`, { body: { games: [[21, 15], [21, 19]] } });
  assert.equal(bad.body.code, "bad_score");
  assert.match(bad.body.error, /1 game/);
  assert.equal((await admin.call(`/admin/matches/${other.id}/result`, { body: { games: [[16, 14]] } })).body.code, "bad_score");
  assert.equal((await admin.call(`/admin/matches/${other.id}/result`, { body: { games: [[15, 14]] } })).status, 200);
  assert.equal((await admin.call(`/admin/events/${ev.id}`)).body.categories[0].scoring.group.points, 15);
});

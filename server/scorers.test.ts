// Scorer role: organiser assigns scorers per event by phone; scorers only keep the score of matches on court.
import assert from "node:assert/strict";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;

test("scorers: assign, score live matches only, remove", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  process.env.ADMIN_PHONES = "9400000000";
  const { startApi } = await import("./test-helpers.js");
  const { client, stop } = await startApi();
  t.after(stop);

  const admin = client();
  await admin.signIn("9400000000", { name: "Organiser", gender: "male" });
  const ev = (await admin.call("/admin/events", { body: { name: "Scorer test", feeRupees: 0, teamCap: 24, courts: 2 } })).body;
  const other = (await admin.call("/admin/events", { body: { name: "Other event", feeRupees: 0, teamCap: 24 } })).body;
  const cat = (await admin.call(`/admin/events/${ev.id}/categories`, { body: { kind: "doubles", name: "Open" } })).body.id;
  await admin.call(`/admin/events/${ev.id}`, { method: "PATCH", body: { status: "open" } });
  for (let i = 0; i < 4; i++) {
    const a = client();
    const b = client();
    await a.signIn(`94000001${i}0`, { name: `Alpha${i} X`, gender: "male" });
    await b.signIn(`94000002${i}0`, { name: `Beta${i} Y`, gender: "male" });
    await a.call(`/events/${ev.slug}/register`, { body: { categoryId: cat, partnerPhone: `94000002${i}0` } });
  }
  await admin.call(`/admin/events/${ev.id}`, { method: "PATCH", body: { status: "closed" } });
  await admin.call(`/admin/events/${ev.id}/categories/${cat}/draw`, { body: {} });

  const scorer = client();
  const me = await scorer.signIn("9400000500", { name: "Score Keeper", gender: "female" });
  assert.deepEqual(me.scoring, []);
  assert.equal((await scorer.call(`/score/live/${ev.slug}`)).status, 403, "not assigned yet");
  assert.equal((await scorer.call(`/admin/events/${ev.id}/scorers`, { body: { phone: "9400000500" } })).status, 403, "scorers can't add scorers");

  // Organiser adds two scorers: one signed up, one not yet.
  let list = (await admin.call(`/admin/events/${ev.id}/scorers`, { body: { phone: "94000 00500" } })).body;
  list = (await admin.call(`/admin/events/${ev.id}/scorers`, { body: { phone: "9400000600" } })).body;
  assert.equal(list.length, 2);
  assert.equal(list[0].name, "Score Keeper");
  assert.equal(list[1].playerId, null);
  assert.equal((await admin.call(`/admin/events/${ev.id}/scorers`, { body: { phone: "12" } })).body.code, "invalid_phone");

  const mine = (await scorer.call("/me")).body.scoring;
  assert.deepEqual(mine.map((e: any) => e.slug), [ev.slug]);

  const live = (await scorer.call(`/score/live/${ev.slug}`)).body;
  assert.equal((await scorer.call(`/score/live/${other.slug}`)).status, 403, "only assigned events");
  const m = live.courts[0].next[0];

  // Can't start a match, or score one that isn't on court.
  assert.equal((await scorer.call(`/admin/matches/${m.id}/start`, { body: { court: "1" } })).status, 403);
  assert.equal((await scorer.call(`/score/matches/${m.id}/live`, { body: { games: [[1, 0]] } })).body.code, "not_live");
  assert.equal((await scorer.call(`/score/matches/${m.id}/result`, { body: { games: [[21, 10], [21, 12]] } })).body.code, "not_live");

  await admin.call(`/admin/matches/${m.id}/start`, { body: { court: "1" } });
  assert.equal((await scorer.call(`/score/matches/${m.id}/live`, { body: { games: [[5, 3]] } })).status, 200);
  const pub = (await client().call(`/events/${ev.slug}/live`)).body;
  assert.deepEqual(pub.courts.find((c: any) => c.court === "1").live.liveGames, [[5, 3]]);
  assert.equal((await scorer.call(`/admin/matches/${m.id}/stop`, { body: {} })).status, 403, "can't take off court");
  assert.equal((await scorer.call(`/score/matches/${m.id}/result`, { body: { games: [[21, 10], [20, 12]] } })).body.code, "bad_score");
  assert.equal((await scorer.call(`/score/matches/${m.id}/result`, { body: { games: [[21, 10], [21, 12]] } })).status, 200);
  assert.equal((await scorer.call(`/score/matches/${m.id}/result`, { body: { games: [[21, 10], [21, 11]] } })).body.code, "not_live", "no corrections");

  // Removed scorers lose access straight away.
  list = (await admin.call(`/admin/events/${ev.id}/scorers/%2B919400000500`, { method: "DELETE" })).body;
  assert.equal(list.length, 1);
  assert.equal((await scorer.call(`/score/live/${ev.slug}`)).status, 403);
  assert.deepEqual((await scorer.call("/me")).body.scoring, []);
});

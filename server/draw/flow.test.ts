// End to end through the API: 9 teams -> 3 groups -> results -> Main and Plate -> final -> ratings.
import assert from "node:assert/strict";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;

test("draw, results, knockouts and rating a whole event", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  process.env.ADMIN_PHONES = "9200000000";
  const { startApi } = await import("../test-helpers.js");
  const { client, stop } = await startApi();
  t.after(stop);

  const admin = client();
  await admin.signIn("9200000000", { name: "Organiser", gender: "male" });
  const ev = (await admin.call("/admin/events", { body: { name: "Draw test", feeRupees: 500, teamCap: 24 } })).body;
  const cat = (await admin.call(`/admin/events/${ev.id}/categories`, { body: { kind: "doubles", name: "Open" } })).body.id;
  await admin.call(`/admin/events/${ev.id}`, { method: "PATCH", body: { status: "open" } });

  // 9 pairs = 18 players with different starting answers so seeding has an order.
  const years = ["lt1", "1to3", "3to6", "6plus"];
  for (let i = 0; i < 9; i++) {
    const a = client();
    const b = client();
    const answers = { years: years[i % 4]!, highestCategory: "intermediate", bestResult: "none", coaching: "never" };
    await a.signIn(`92000001${String(i).padStart(2, "0")}`, { name: `A${i}`, gender: "male", answers });
    await b.signIn(`92000002${String(i).padStart(2, "0")}`, { name: `B${i}`, gender: "male", answers });
    const r = await a.call(`/events/${ev.slug}/register`, { body: { categoryId: cat, partnerPhone: `92000002${String(i).padStart(2, "0")}` } });
    assert.equal(r.body.status, "pending_payment");
  }

  const draw = (path: string) => admin.call(`/admin/events/${ev.id}/categories/${cat}/${path}`, { body: {} });
  assert.equal((await draw("draw")).body.code, "bad_status", "entries still open");
  await admin.call(`/admin/events/${ev.id}`, { method: "PATCH", body: { status: "closed" } });
  assert.equal((await draw("draw")).body.code, "too_few", "unpaid teams are not drawn");

  // Organiser marks everyone paid (cash), and seeds the last entry first.
  const teams = (await admin.call(`/admin/events/${ev.id}`)).body.teams;
  for (const tm of teams) await admin.call(`/admin/teams/${tm.id}`, { method: "PATCH", body: { status: "confirmed", paymentStatus: "paid" } });
  await admin.call(`/admin/teams/${teams[8].id}`, { method: "PATCH", body: { seed: 1 } });

  const made = await draw("draw");
  assert.deepEqual(made.body, { groups: 3, matches: 9 });
  assert.equal((await admin.call(`/admin/events/${ev.id}`)).body.status, "in_progress");
  assert.equal((await draw("draw")).status, 200, "can redraw before results");

  let view = (await admin.call(`/events/${ev.slug}/draw`)).body[0];
  assert.equal(view.groups.length, 3);
  assert.equal(view.groups[0].rows[0].teamId, teams[8].id, "seed 1 heads group A");
  assert.equal((await draw("knockouts")).body.code, "groups_unfinished");

  const score = (id: string, body: unknown) => admin.call(`/admin/matches/${id}/result`, { body });
  const groupMatches = view.matches.filter((m: any) => m.stage === "group");
  assert.match((await score(groupMatches[0].id, { games: [[21, 21]] })).body.error, /tied/);
  assert.match((await score(groupMatches[0].id, { games: [[21, 15], [15, 21]] })).body.error, /win more games/);
  assert.match((await score(groupMatches[0].id, { games: [], outcome: "walkover" })).body.error, /winning team/);
  // Team 1 wins every group match 21-15 21-17, one is a walkover.
  for (const m of groupMatches) assert.equal((await score(m.id, { games: [[21, 15], [21, 17]] })).status, 200);
  const fixed = await score(groupMatches[0].id, { games: [[18, 21], [21, 19], [19, 21]] });
  assert.equal(fixed.body.version, 2, "correction is a new version");
  await score(groupMatches[1].id, { games: [], outcome: "walkover", winner: 2 });

  assert.equal((await draw("draw")).body.code, "has_results", "draw is locked once results exist");
  const ko = await draw("knockouts");
  assert.deepEqual(ko.body, { main: 6, plate: 3 });
  assert.equal((await score(groupMatches[2].id, { games: [[21, 1], [21, 1]] })).body.code, "knockouts_drawn");

  view = (await admin.call(`/events/${ev.slug}/draw`)).body[0];
  assert.deepEqual(view.rounds, { main: 3, plate: 2 });
  const main = view.matches.filter((m: any) => m.stage === "main");
  const r1 = main.filter((m: any) => m.round === 1);
  assert.equal(r1.length, 2, "6 teams: 2 byes for the top group winners");
  // Play the main draw through to the final.
  for (const m of r1) await score(m.id, { games: [[21, 10], [21, 10]] });
  view = (await admin.call(`/events/${ev.slug}/draw`)).body[0];
  const semis = view.matches.filter((m: any) => m.stage === "main" && m.round === 2);
  assert.ok(semis.every((m: any) => m.team1Id && m.team2Id), "winners and byes fill the semis");
  for (const m of semis) await score(m.id, { games: [[21, 10], [21, 10]] });
  // Changing a semi result after the final is played is refused.
  view = (await admin.call(`/events/${ev.slug}/draw`)).body[0];
  const final = view.matches.find((m: any) => m.stage === "main" && m.round === 3);
  assert.ok(final.team1Id && final.team2Id);
  await score(final.id, { games: [[21, 19], [17, 21], [22, 20]] });
  assert.equal((await score(semis[0].id, { games: [[10, 21], [10, 21]] })).body.code, "next_played");
  assert.equal((await score(semis[0].id, { games: [[21, 12], [21, 12]] })).status, 200, "same winner is fine");

  // Rate it.
  await admin.call(`/admin/events/${ev.id}`, { method: "PATCH", body: { status: "completed" } });
  const rated = await admin.call(`/admin/events/${ev.id}/rate`, { body: {} });
  assert.equal(rated.status, 200, JSON.stringify(rated.body));
  assert.equal(rated.body.players.doubles, 18);
  assert.equal((await score(final.id, { games: [[21, 1], [21, 1]] })).body.code, "rated");

  // Leaderboard and match history.
  const board = (await admin.call("/leaderboard?kind=doubles")).body;
  assert.equal(board.length, 18);
  assert.ok(board.every((r: any, i: number) => i === 0 || r.rating <= board[i - 1].rating), "sorted by rating");
  assert.equal(board[0].rank, 1);
  assert.ok(board.every((r: any) => r.provisional && r.matches >= 1));
  assert.equal((await admin.call("/leaderboard?kind=mixed")).body.length, 0);
  const grade = board[0].grade;
  const filtered = (await admin.call(`/leaderboard?kind=doubles&grade=${grade}`)).body;
  assert.ok(filtered.length >= 1 && filtered.every((r: any) => r.grade === grade));
  assert.equal(filtered[0].rank, 1, "rank is overall");

  const champ = board[0].playerId;
  const hist = (await admin.call(`/players/${champ}/matches`)).body;
  assert.ok(hist.length >= 3);
  assert.equal(hist[0].event.name, "Draw test");
  assert.ok(hist.every((m: any) => m.partner.name && m.opponents.length === 2 && typeof m.delta === "number"));
  const won = hist.filter((m: any) => m.won);
  assert.ok(won.every((m: any) => m.delta > 0), "winner always gains");
  const total = hist.reduce((s: number, m: any) => s + m.delta, 0);
  const profile = (await admin.call(`/players/${champ}`)).body;
  assert.ok(Math.abs(profile.ratings[0].lastChange - total) <= hist.length, "match deltas add up to the event change");
});

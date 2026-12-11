import assert from "node:assert/strict";
import { test } from "node:test";

const url = process.env.TEST_DATABASE_URL;

test("events, categories and pair registration", { skip: !url && "TEST_DATABASE_URL not set" }, async (t) => {
  process.env.ADMIN_PHONES = "9100000000";
  const { startApi } = await import("./test-helpers.js");
  const { pool, client, stop } = await startApi();
  t.after(stop);

  const admin = client();
  await admin.signIn("9100000000", { name: "Organiser", gender: "male" });
  const [a, b, c, d, e, f] = Array.from({ length: 6 }, () => client());
  const pa = await a!.signIn("9100000001", { name: "Arun", gender: "male" });
  await b!.signIn("9100000002", { name: "Bala", gender: "male" });
  await c!.signIn("9100000003", { name: "Chitra", gender: "female" });
  // Dev: a strong player (starts at A).
  const pd = await d!.signIn("9100000004", {
    name: "Dev",
    gender: "male",
    answers: { years: "6plus", highestCategory: "open", bestResult: "winner", coaching: "current" },
  });
  await e!.signIn("9100000005", { name: "Esha", gender: "female" });
  await f!.signIn("9100000006"); // signed in, no profile
  await client().signIn("9100000007", { name: "Ganesh", gender: "male" });

  // Organiser-only.
  assert.equal((await a!.call("/admin/events")).status, 403);

  const ev = await admin.call("/admin/events", { body: { slug: "season-opener", name: "Season opener", startsOn: "2027-01-10", venue: "Chennai", feeRupees: 0, teamCap: 3 } });
  assert.equal(ev.status, 201, JSON.stringify(ev.body));
  const id = ev.body.id;
  const auto = await admin.call("/admin/events", { body: { name: "Season Opener · Feb 2027!" } });
  assert.equal(auto.body.slug, "season-opener-feb-2027", "link made from the name");
  assert.equal((await admin.call("/admin/events", { body: { name: "Season Opener · Feb 2027" } })).body.slug, "season-opener-feb-2027-2", "taken links get a number");
  assert.equal((await admin.call("/admin/events", { body: { slug: "Season Opener", name: "Dup" } })).body.slug, "season-opener-2", "typed links are cleaned up");
  assert.match((await admin.call("/admin/events", { body: { name: "Big", teamCap: 1 } })).body.error, /^Team cap: /);

  // Draft is hidden; can't open without categories.
  assert.equal((await a!.call("/events/season-opener")).status, 404);
  assert.equal((await admin.call(`/admin/events/${id}`, { method: "PATCH", body: { status: "open" } })).body.code, "no_categories");

  const open = (await admin.call(`/admin/events/${id}/categories`, { body: { kind: "doubles", name: "Doubles C and below", maxGrade: "C" } })).body.id;
  const mixed = (await admin.call(`/admin/events/${id}/categories`, { body: { kind: "mixed", name: "Mixed open" } })).body.id;
  assert.equal((await admin.call(`/admin/events/${id}`, { method: "PATCH", body: { status: "open" } })).body.status, "open");

  const list = await a!.call("/events");
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].spotsLeft, 3);
  assert.equal(list.body[0].categories.length, 2);

  const reg = (who: ReturnType<typeof client>, categoryId: string, partnerPhone: string) =>
    who.call("/events/season-opener/register", { body: { categoryId, partnerPhone } });

  assert.equal((await reg(a!, open, "9100000001")).body.code, "self_partner");
  assert.equal((await reg(a!, open, "9100000099")).body.code, "partner_not_found");
  assert.equal((await reg(a!, open, "9100000006")).body.code, "partner_not_found", "partner without profile");
  assert.equal((await reg(a!, open, "9100000004")).body.code, "grade_too_high", "Dev's peak A is above C");
  assert.equal((await reg(a!, mixed, "9100000002")).body.code, "mixed_pair");
  assert.equal((await reg(a!, open, "9100000003")).body.code, "doubles_pair", "man + woman can't enter doubles");

  const t1 = await reg(a!, open, "9100000002");
  assert.equal(t1.status, 201);
  assert.equal(t1.body.status, "confirmed", "free event confirms at once");
  assert.equal((await reg(b!, open, "9100000004")).body.code, "already_entered", "Bala already in doubles");

  // Arun can also play mixed (other kind), and the cap is shared.
  assert.equal((await reg(a!, mixed, "9100000003")).status, 201);
  assert.equal((await reg(d!, mixed, "9100000005")).status, 201);
  const full = await e!.call("/events/season-opener");
  assert.equal(full.body.spotsLeft, 0);
  assert.equal(full.body.registrationOpen, false);
  assert.equal(full.body.teams.length, 3);
  assert.equal(full.body.teams[0].players[0].phone, undefined, "no phones in public view");
  assert.equal((await e!.call("/events/season-opener")).body.myTeams.length, 1);

  // Player home: current entries with partner, no rank before a rated event.
  const home = (await a!.call("/me/home")).body;
  assert.equal(home.entries.length, 2);
  assert.deepEqual(home.entries.map((x: any) => x.partner.name).sort(), ["Bala", "Chitra"]);
  assert.equal(home.entries[0].event.slug, "season-opener");
  assert.deepEqual(home.ranks, {});
  assert.equal((await f!.call("/me/home")).body.entries.length, 0);

  // Grade check uses the 12-month peak, not the current rating.
  await pool.query("update ratings set rating = 1450 where player_id = $1", [pd.id]);
  const another = await admin.call(`/admin/events/${id}/categories`, { body: { kind: "doubles", name: "Doubles D", maxGrade: "D" } });
  const ev2 = await pool.query("select id from events where slug = 'season-opener'");
  await pool.query("insert into rating_history (player_id, kind, event_id, rating_before, rd_before, rating_after, rd_after, vol_after, rated_at) values ($1, 'doubles', $2, 1500, 350, 1720, 200, 0.06, now() - interval '2 months')", [pd.id, ev2.rows[0].id]);
  await admin.call(`/admin/events/${id}`, { method: "PATCH", body: { teamCap: 10 } });
  await pool.query("update ratings set rating = 1400 where player_id = (select id from players where phone = '+919100000007')");
  const peakBlock = await reg(d!, another.body.id, "9100000007");
  assert.equal(peakBlock.body.code, "grade_too_high");
  assert.match(peakBlock.body.error, /^Your highest doubles grade in the last 12 months is B/, "current D, but peak B");
  await pool.query("update rating_history set rated_at = now() - interval '13 months' where player_id = $1", [pd.id]);
  const late = await reg(d!, another.body.id, "9100000007");
  assert.equal(late.status, 201, JSON.stringify(late.body));
  await admin.call(`/admin/events/${id}`, { method: "PATCH", body: { teamCap: 4 } });

  // Withdraw frees the place.
  const arunMixed = (await a!.call("/events/season-opener")).body.myTeams.find((x: any) => x.categoryId === mixed);
  assert.equal((await b!.call(`/events/season-opener/teams/${arunMixed.id}/withdraw`, { body: {} })).status, 409, "not your team");
  assert.equal((await a!.call(`/events/season-opener/teams/${arunMixed.id}/withdraw`, { body: {} })).status, 200);
  assert.equal((await a!.call("/events/season-opener")).body.spotsLeft, 1);

  // Organiser view includes phones and withdrawn teams.
  const adminView = await admin.call(`/admin/events/${id}`);
  assert.equal(adminView.body.teams.length, 4);
  assert.equal(adminView.body.teams[0].players[0].phone, "+919100000001");
  assert.equal(pa.isAdmin, false);

  // Men's / women's doubles categories.
  assert.equal((await admin.call(`/admin/events/${id}/categories`, { body: { kind: "mixed", name: "Mixed W", gender: "female" } })).body.code, "mixed_gender");
  const womens = (await admin.call(`/admin/events/${id}/categories`, { body: { kind: "doubles", name: "Women's doubles", gender: "female" } })).body.id;
  assert.equal((await admin.call(`/admin/categories/${mixed}`, { method: "PATCH", body: { gender: "male" } })).body.code, "mixed_gender");
  const wrong = await reg(c!, womens, "9100000001");
  assert.equal(wrong.body.code, "category_gender");
  assert.match(wrong.body.error, /women's doubles category, so Arun can't enter it/);
  assert.equal((await reg(c!, womens, "9100000005")).status, 201, "Chitra + Esha");
  const pub = (await e!.call("/events/season-opener")).body.categories.find((x: any) => x.id === womens);
  assert.equal(pub.gender, "female");
  assert.equal((await admin.call(`/admin/categories/${womens}`, { method: "PATCH", body: { gender: "male" } })).body.code, "teams_dont_fit");
  assert.equal((await admin.call(`/admin/categories/${open}`, { method: "PATCH", body: { gender: "male" } })).status, 200, "Arun + Bala are men");
  assert.equal((await admin.call(`/admin/categories/${open}`, { method: "PATCH", body: { gender: null } })).status, 200);

  // Closed events refuse entries.
  await admin.call(`/admin/events/${id}`, { method: "PATCH", body: { status: "closed" } });
  assert.equal((await reg(c!, mixed, "9100000004")).body.code, "closed");
});

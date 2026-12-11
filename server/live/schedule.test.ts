import assert from "node:assert/strict";
import { test } from "node:test";
import { averageMatchMinutes, courtLabels, projectSchedule, type PlanMatch } from "./schedule.js";

const MIN = 60_000;
const NOW = Date.parse("2027-01-10T09:00:00+05:30");
const m = (id: string, team1: string, team2: string, order: number, extra: Partial<PlanMatch> = {}): PlanMatch => ({
  id, team1, team2, court: null, startedAt: null, done: false, order, ...extra,
});

test("average leans on the default until matches are timed", () => {
  assert.deepEqual(averageMatchMinutes([]), { minutes: 22, timed: 0 });
  const one = averageMatchMinutes([{ finishedAt: 1, ms: 40 * MIN }]);
  assert.equal(one.minutes, 28, "(22*2 + 40) / 3");
  const many = averageMatchMinutes(Array.from({ length: 12 }, (_, i) => ({ finishedAt: i, ms: 30 * MIN })));
  assert.ok(many.minutes > 28.5 && many.minutes < 30);
  assert.equal(averageMatchMinutes([{ finishedAt: 1, ms: 2 * MIN }, { finishedAt: 2, ms: 3 * 60 * MIN }]).timed, 0, "junk ignored");
});

test("waiting matches fill courts in order, a slot apart", () => {
  const plan = projectSchedule({
    matches: [m("a", "t1", "t2", 0), m("b", "t3", "t4", 1), m("c", "t5", "t6", 2)],
    courts: ["1", "2"],
    now: NOW,
    matchMinutes: 20,
  });
  assert.deepEqual(plan.get("a"), { court: "1", at: NOW });
  assert.deepEqual(plan.get("b"), { court: "2", at: NOW });
  assert.deepEqual(plan.get("c"), { court: "1", at: NOW + 23 * MIN }, "20 min match + 3 min changeover");
});

test("a team still playing is skipped for a match that can go now", () => {
  const plan = projectSchedule({
    matches: [
      m("live", "t1", "t2", 0, { court: "1", startedAt: NOW - 5 * MIN }),
      m("x", "t1", "t3", 1), // t1 busy until live ends
      m("y", "t4", "t5", 2),
    ],
    courts: ["1", "2"],
    now: NOW,
    matchMinutes: 20,
  });
  assert.deepEqual(plan.get("y"), { court: "2", at: NOW });
  assert.equal(plan.get("x")!.at, NOW + 18 * MIN, "waits for t1: started 5 min ago, 23 min slot");
  assert.equal(plan.get("x")!.court, "1");
});

test("a live match running long holds its court a little past now", () => {
  const plan = projectSchedule({
    matches: [m("live", "t1", "t2", 0, { court: "1", startedAt: NOW - 60 * MIN }), m("n", "t3", "t4", 1)],
    courts: ["1"],
    now: NOW,
    matchMinutes: 20,
  });
  assert.equal(plan.get("n")!.at, NOW + 3 * MIN);
});

test("nothing before the printed start, done and unknown-team matches skipped", () => {
  const start = NOW + 60 * MIN;
  const plan = projectSchedule({
    matches: [m("d", "t1", "t2", 0, { done: true }), m("a", "t1", "t2", 1), { ...m("k", "t1", "t2", 2), team2: null }],
    courts: ["1"],
    now: NOW,
    matchMinutes: 20,
    dayStart: start,
  });
  assert.deepEqual([...plan.keys()], ["a"]);
  assert.equal(plan.get("a")!.at, start);
});

test("court labels", () => {
  assert.deepEqual(courtLabels(3, [null, "2", "Centre", "10"]), ["1", "2", "3", "10", "Centre"]);
});

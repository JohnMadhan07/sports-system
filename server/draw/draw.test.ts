import assert from "node:assert/strict";
import { test } from "node:test";
import { bracketOrder, groupSizes, knockout, mainAndPlate, makeGroups, roundRobin, seedOrder, standings, winnerFromGames } from "./draw.js";

test("group sizes are 3 or 4 (5 teams: one group)", () => {
  assert.deepEqual(groupSizes(1), []);
  assert.deepEqual(groupSizes(4), [4]);
  assert.deepEqual(groupSizes(5), [5]);
  assert.deepEqual(groupSizes(6), [3, 3]);
  assert.deepEqual(groupSizes(7), [4, 3]);
  assert.deepEqual(groupSizes(10), [4, 3, 3]);
  assert.deepEqual(groupSizes(24), [4, 4, 4, 4, 4, 4]);
  for (let n = 6; n <= 64; n++) {
    const s = groupSizes(n);
    assert.equal(s.reduce((a, b) => a + b, 0), n);
    assert.ok(s.every((x) => x === 3 || x === 4), `n=${n}: ${s}`);
  }
});

test("seeding: organiser seeds first, then rating, then entry time", () => {
  const t = (id: string, seed: number | null, rating: number | null, createdAt: number) => ({ id, seed, rating, createdAt });
  const order = seedOrder([t("a", null, 1500, 1), t("b", 2, 1400, 2), t("c", null, 1700, 3), t("d", 1, 1300, 4), t("e", null, null, 0), t("f", null, 1500, 0)]);
  assert.deepEqual(order.map((x) => x.id), ["d", "b", "c", "f", "a", "e"]);
});

test("snake groups spread the top seeds", () => {
  const groups = makeGroups(Array.from({ length: 12 }, (_, i) => i + 1));
  assert.deepEqual(groups, [[1, 6, 7, 12], [2, 5, 8, 11], [3, 4, 9, 10]]);
  const g7 = makeGroups([1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(g7.map((g) => g.length), [4, 3]);
  assert.deepEqual(g7[0]!.slice(0, 2), [1, 4]);
});

test("round robin: everyone plays everyone once", () => {
  for (const n of [3, 4, 5]) {
    const ids = Array.from({ length: n }, (_, i) => `t${i}`);
    const ps = roundRobin(ids);
    assert.equal(ps.length, (n * (n - 1)) / 2);
    const seen = new Set(ps.map((p) => [p.team1, p.team2].sort().join("-")));
    assert.equal(seen.size, ps.length);
    // nobody plays twice in a round
    for (const r of new Set(ps.map((p) => p.round))) {
      const inRound = ps.filter((p) => p.round === r).flatMap((p) => [p.team1, p.team2]);
      assert.equal(new Set(inRound).size, inRound.length);
    }
  }
});

test("standings: wins, then game difference, then points, then head-to-head", () => {
  const m = (team1: string, team2: string, games: [number, number][]) => ({ team1, team2, games, outcome: "completed", winner: winnerFromGames(games) === 1 ? team1 : team2 });
  const table = standings(["a", "b", "c"], [
    m("a", "b", [[21, 10], [21, 10]]),
    m("b", "c", [[21, 19], [21, 19]]),
    m("c", "a", [[21, 19], [19, 21], [21, 19]]),
  ]);
  // All 1 win. Games: a 3-2 (+1), b 2-2 (0), c 2-3 (-1).
  assert.deepEqual(table.map((r) => r.teamId), ["a", "b", "c"]);
  const h2h = standings(["x", "y"], [{ team1: "x", team2: "y", games: [], outcome: "walkover", winner: "y" }]);
  assert.deepEqual(h2h.map((r) => r.teamId), ["y", "x"]);
});

test("bracket order keeps top seeds apart", () => {
  assert.deepEqual(bracketOrder(2), [1, 2]);
  assert.deepEqual(bracketOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(bracketOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
});

test("main and plate: winners never meet their own runner-up first", () => {
  const tables = ["A", "B", "C", "D", "E", "F"].map((g) => [1, 2, 3, 4].map((p) => `${g}${p}`));
  const { main, plate } = mainAndPlate(tables);
  assert.equal(main.length, 12);
  assert.equal(plate.length, 12);
  assert.deepEqual(main.slice(0, 6), ["A1", "B1", "C1", "D1", "E1", "F1"]);
  assert.deepEqual(plate.slice(0, 6), ["A3", "B3", "C3", "D3", "E3", "F3"]);
  const ko = knockout(main);
  for (const m of ko.matches.filter((x) => x.round === 1)) {
    assert.notEqual(m.team1![0], m.team2![0], `${m.team1} v ${m.team2}`);
  }
  const single = mainAndPlate([["a", "b", "c", "d"]]);
  assert.deepEqual(single, { main: ["a", "b"], plate: ["c", "d"] });
});

test("knockout with byes: 12 teams -> 16 bracket, top 4 seeds start in round 2", () => {
  const teams = Array.from({ length: 12 }, (_, i) => `s${i + 1}`);
  const { rounds, matches } = knockout(teams);
  assert.equal(rounds, 4);
  const r1 = matches.filter((m) => m.round === 1);
  assert.equal(r1.length, 4);
  const r2 = matches.filter((m) => m.round === 2);
  assert.equal(r2.length, 4);
  assert.deepEqual(r2.map((m) => m.team1 ?? m.team2).sort(), ["s1", "s2", "s3", "s4"].sort());
  assert.equal(matches.filter((m) => m.round === 4).length, 1, "one final");
  assert.deepEqual(knockout(["a", "b"]).matches, [{ round: 1, position: 1, team1: "a", team2: "b" }]);
  assert.deepEqual(knockout(["a"]).matches, []);
  // 3 teams: seed 1 bye straight to the final.
  const three = knockout(["a", "b", "c"]);
  assert.deepEqual(three.matches, [
    { round: 1, position: 2, team1: "b", team2: "c" },
    { round: 2, position: 1, team1: "a", team2: null },
  ]);
});

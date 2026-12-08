import assert from "node:assert/strict";
import { test } from "node:test";
import { clampToResult, marginScore, pointShare, rateDoublesEvent, type DoublesMatch } from "./doubles.js";
import { updatePlayer, type Glicko } from "./glicko2.js";

const near = (a: number, b: number, tol: number, msg?: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b} ± ${tol}, got ${a}`);

test("Glicko-2 matches Glickman's worked example", () => {
  const p = { rating: 1500, rd: 200, vol: 0.06 };
  const plain = (r: number, rd: number, s: number) => ({ ownRating: 1500, oppRating: r, oppRd: rd, score: () => s });
  const { next, contributions } = updatePlayer(p, [plain(1400, 30, 1), plain(1550, 100, 0), plain(1700, 300, 0)], {
    tau: 0.5,
    maxRd: 350,
    minRd: 0,
  });
  near(next.rating, 1464.06, 0.01);
  near(next.rd, 151.52, 0.01);
  near(next.vol, 0.05999, 0.00001);
  near(contributions.reduce((a, b) => a + b, 0), next.rating - 1500, 1e-9, "per-game shares sum to change");
});

test("score margin: 60% win/loss + 40% stretched point share", () => {
  assert.equal(pointShare([]), 0.5);
  near(pointShare([[21, 17], [19, 21], [21, 15]]), 61 / 114, 1e-12);
  near(marginScore(true, 0.5), 0.8, 1e-12);
  near(marginScore(true, 0.65), 1, 1e-12, "lopsided win counts fully");
  near(marginScore(true, 0.8), 1, 1e-12);
  near(marginScore(false, 0.35), 0, 1e-12);
  near(marginScore(false, 0.5), 0.2, 1e-12);
  // A heavy favourite's narrow win still gains, and the underdog's close loss still loses.
  near(clampToResult(0.8, 0.95, true), 0.97, 1e-12);
  near(clampToResult(0.4, 0.1, false), 0.08, 1e-12);
});

const est = (rating: number): Glicko => ({ rating, rd: 60, vol: 0.06 });
const fresh = (rating: number): Glicko => ({ rating, rd: 350, vol: 0.06 });

test("doubles: new partner moves a lot, established partner barely moves", () => {
  const ratings = new Map([
    ["vet", est(1700)],
    ["new", fresh(1500)],
    ["o1", est(1600)],
    ["o2", est(1600)],
  ]);
  const m: DoublesMatch = { id: "m1", team1: ["vet", "new"], team2: ["o1", "o2"], games: [[21, 12], [21, 10]], outcome: "completed", winner: 1 };
  const { next, deltas } = rateDoublesEvent(ratings, [m]);
  const dVet = next.get("vet")!.rating - 1700;
  const dNew = next.get("new")!.rating - 1500;
  assert.ok(dVet > 0 && dNew > 0, "winners gain");
  assert.ok(dNew > 5 * dVet, `new ${dNew} should move far more than vet ${dVet}`);
  assert.ok(next.get("o1")!.rating < 1600, "losers drop");
  assert.equal(deltas.length, 4);
  near(deltas.find((d) => d.playerId === "new")!.delta, dNew, 1e-9);
  assert.ok(next.get("new")!.rd < 350, "RD shrinks after playing");
});

test("doubles: lopsided win earns more than a close win; favourite still gains on a narrow win", () => {
  const base = () => new Map([["a", est(1800)], ["b", est(1800)], ["c", est(1500)], ["d", est(1500)]]);
  const play = (games: [number, number][]) =>
    rateDoublesEvent(base(), [{ id: "m", team1: ["a", "b"], team2: ["c", "d"], games, outcome: "completed", winner: 1 }]).next.get("a")!.rating - 1800;
  const close = play([[22, 20], [19, 21], [21, 19]]);
  const easy = play([[21, 8], [21, 9]]);
  assert.ok(close > 0, `favourite gains on close win (${close})`);
  assert.ok(easy > close, `easy ${easy} > close ${close}`);
});

test("doubles: walkovers are not rated; retirements are", () => {
  const ratings = new Map([["a", est(1500)], ["b", est(1500)], ["c", est(1500)], ["d", est(1500)]]);
  const wo = rateDoublesEvent(ratings, [{ id: "w", team1: ["a", "b"], team2: ["c", "d"], games: [], outcome: "walkover", winner: 1 }]);
  assert.equal(wo.next.size, 0);
  const ret = rateDoublesEvent(ratings, [{ id: "r", team1: ["a", "b"], team2: ["c", "d"], games: [[15, 21]], outcome: "retired", winner: 2 }]);
  assert.ok(ret.next.get("c")!.rating > 1500);
  assert.ok(ret.next.get("a")!.rating < 1500);
});

test("doubles: batch is order-independent within an event", () => {
  const ratings = new Map(["a", "b", "c", "d", "e", "f"].map((id, i) => [id, fresh(1400 + i * 50)]));
  const ms: DoublesMatch[] = [
    { id: "1", team1: ["a", "b"], team2: ["c", "d"], games: [[21, 18], [21, 19]], outcome: "completed", winner: 1 },
    { id: "2", team1: ["a", "b"], team2: ["e", "f"], games: [[12, 21], [14, 21]], outcome: "completed", winner: 2 },
    { id: "3", team1: ["c", "d"], team2: ["e", "f"], games: [[21, 19], [18, 21], [21, 23]], outcome: "completed", winner: 2 },
  ];
  const x = rateDoublesEvent(ratings, ms).next;
  const y = rateDoublesEvent(ratings, [...ms].reverse()).next;
  for (const [id, r] of x) near(y.get(id)!.rating, r.rating, 1e-9);
});

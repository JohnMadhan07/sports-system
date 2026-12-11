import assert from "node:assert/strict";
import { test } from "node:test";
import { expectedMinutes, gameOver, matchWinner, scoreError, validGame, type GameFormat } from "./scoring.js";

const std: GameFormat = { points: 21, deuce: true, games: 3 };
const short: GameFormat = { points: 15, deuce: false, games: 1 };
const eleven: GameFormat = { points: 11, deuce: true, games: 3 };

test("valid game scores", () => {
  for (const g of [[21, 19], [21, 0], [23, 21], [30, 29], [30, 28], [19, 21]] as const) assert.ok(validGame([...g], std), String(g));
  for (const g of [[21, 20], [25, 20], [22, 21], [31, 29], [20, 18], [21, 21]] as const) assert.ok(!validGame([...g], std), String(g));
  assert.ok(validGame([15, 14], short));
  assert.ok(!validGame([16, 14], short));
  assert.ok(validGame([15, 14], eleven) && validGame([13, 11], eleven) && !validGame([16, 14], eleven));
});

test("game and match end", () => {
  assert.ok(!gameOver([21, 20], std) && gameOver([22, 20], std) && gameOver([30, 29], std));
  assert.ok(gameOver([15, 14], short));
  assert.equal(matchWinner([[15, 10]], short), 1);
  assert.equal(matchWinner([[21, 10]], std), null);
  assert.equal(matchWinner([[21, 10], [10, 21], [21, 23]], std), 2);
});

test("whole match checks", () => {
  assert.equal(scoreError([[21, 15], [21, 17]], std), null);
  assert.equal(scoreError([[15, 9]], short), null);
  assert.match(scoreError([[21, 15]], std)!, /isn't finished/);
  assert.match(scoreError([[21, 15], [21, 17], [21, 3]], std)!, /already won/);
  assert.match(scoreError([[21, 15], [15, 21]], short)!, /1 game/);
  assert.match(scoreError([[21, 20], [21, 17]], std)!, /game 1 \(21-20\)/);
  assert.match(scoreError([[21, 15]], short)!, /isn't a finished score for 15 points, no deuce/);
});

test("expected minutes scale with the format", () => {
  assert.equal(Math.round(expectedMinutes(std)), 22);
  assert.ok(expectedMinutes(short) < 8);
});

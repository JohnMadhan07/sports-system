import assert from "node:assert/strict";
import { test } from "node:test";
import { gradeOf, startingRating } from "./rating.js";

test("grade bands", () => {
  assert.equal(gradeOf(1299), "E");
  assert.equal(gradeOf(1300), "D");
  assert.equal(gradeOf(1612), "C");
  assert.equal(gradeOf(1700), "B");
  assert.equal(gradeOf(1900), "A");
});

test("starting rating maps answers and clamps", () => {
  assert.equal(startingRating({ years: "lt1", highestCategory: "none", bestResult: "none", coaching: "never" }), 1250);
  assert.equal(startingRating({ years: "3to6", highestCategory: "intermediate", bestResult: "semifinal", coaching: "never" }), 1625);
  assert.equal(startingRating({ years: "6plus", highestCategory: "open", bestResult: "winner", coaching: "current" }), 2000);
});

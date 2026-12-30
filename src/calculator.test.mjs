import test from "node:test";
import assert from "node:assert/strict";
import { calculate, quick } from "./calculator.mjs";
test("decimal arithmetic, precedence, roots, signs and full-width input", () => {
  for (const [s, v] of [
    ["0.1+0.2", "0.3"],
    ["2+3×4", "14"],
    ["2(3+4)", "14"],
    ["（１２＋３）÷５", "3"],
    ["(-3)²+√(16)", "13"],
    ["1e-7×10000000", "1"],
    ["-2*-3", "6"],
    [".25+.75", "1"],
    ["1÷3×3", "1"],
  ])
    assert.equal(calculate(s), v, s);
});
test("percentage adjustments and fractions", () => {
  for (const [s, v] of [
    ["200−15%", "170"],
    ["200+10%+10%", "242"],
    ["200×15%", "30"],
    ["25%", "0.25"],
    ["200÷50%", "400"],
  ])
    assert.equal(calculate(s), v, s);
});
test("malformed expressions and invalid operations are rejected", () => {
  for (const s of [
    "",
    "9÷0",
    "√(-1)",
    "2..1",
    "(5",
    "2+",
    "abc",
    "2 3",
    "1e1001",
    "1".repeat(513),
  ])
    assert.throws(() => calculate(s), undefined, s);
});
test("discount rounds to cents, change uses the original base and split preserves totals", () => {
  assert.deepEqual(quick("discount", "19.99", "8.5"), ["16.99", "3.00"]);
  assert.deepEqual(quick("change", "80", "60"), ["-25.00%", "-20"]);
  assert.deepEqual(quick("split", "100", "3"), ["33.33", 1]);
  assert.deepEqual(quick("split", "0.02", "4"), ["0.00", 2]);
  for (const args of [
    ["split", "20", "0"],
    ["split", "10", "1.2"],
    ["change", "0", "1"],
    ["discount", "100", "11"],
  ])
    assert.throws(() => quick(...args));
});

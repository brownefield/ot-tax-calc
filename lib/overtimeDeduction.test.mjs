// Run with: npm test
// Each expected value is worked by hand from IRS Schedule 1-A, Part III, lines 21-27.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcOvertimeDeduction, parseDollars } from "./overtimeDeduction.ts";

const cases = [
  // [label, premium, status, magi, expected deduction]
  ["single, below threshold: no reduction", 5000, "single", 125000, 5000],
  ["single, exactly at threshold: no reduction", 5000, "single", 150000, 5000],
  ["single, $999 over: fraction dropped, no reduction", 5000, "single", 150999, 5000],
  ["single, $1,000 over: $100 reduction", 5000, "single", 151000, 4900],
  ["single, $25,500 over: 25 x $100", 5000, "single", 175500, 2500],
  ["single, premium above cap, no phase-out", 20000, "single", 90000, 12500],
  ["single, cap fully phased out at $275,000", 20000, "single", 275000, 0],
  ["single, far over: never negative", 5000, "single", 400000, 0],
  ["MFJ, $200,000: no reduction", 5000, "married", 200000, 5000],
  ["MFJ, exactly at threshold", 30000, "married", 300000, 25000],
  ["MFJ, $40,000 over: $4,000 reduction", 30000, "married", 340000, 21000],
  ["MFJ, cap fully phased out at $550,000", 30000, "married", 550000, 0],
  ["no MAGI entered", 5000, "single", 0, 5000],
];

for (const [label, premium, status, magi, expected] of cases) {
  test(label, () => {
    assert.equal(calcOvertimeDeduction(premium, status, magi).deductible, expected);
  });
}

test("phaseOutApplied only when a reduction is taken", () => {
  assert.equal(calcOvertimeDeduction(5000, "single", 150999).phaseOutApplied, false);
  assert.equal(calcOvertimeDeduction(5000, "single", 151000).phaseOutApplied, true);
});

test("MAGI typed with commas or a dollar sign is read in full", () => {
  assert.equal(parseDollars("175,500"), 175500);
  assert.equal(parseDollars("$175,500.00"), 175500);
  assert.equal(parseDollars(""), 0);
  assert.equal(parseDollars("abc"), 0);
});

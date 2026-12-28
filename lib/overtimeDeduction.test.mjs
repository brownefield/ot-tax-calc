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

// ---- Premium per pay period (IRS Notice 2025-69 examples) ----
import { overtimePremium, taxYearOf, taxYearsIn, entriesForYear, summarizeOvertime } from "./overtimeDeduction.ts";

const entry = (o) => ({ hourlyRate: 0, otRate: 0, overtimeHours: 0, overtimeAmount: 0, payPeriodEnd: "", ...o });

test("time-and-a-half, only the total known: $15,000 / 3 = $5,000", () => {
  const p = overtimePremium(entry({ overtimeHours: 250, otRate: 60, overtimeAmount: 15000 }));
  assert.equal(p.premium, 5000);
  assert.equal(p.method, "assumed-time-and-a-half");
});

test("double time with the regular rate: 250 h x half of $40 = $5,000, not $10,000", () => {
  const p = overtimePremium(entry({ hourlyRate: 40, otRate: 80, overtimeHours: 250, overtimeAmount: 20000 }));
  assert.equal(p.premium, 5000);
  assert.equal(p.method, "rates");
});

test("double time, regular rate and total but no OT rate typed: still $5,000", () => {
  assert.equal(overtimePremium(entry({ hourlyRate: 40, overtimeHours: 250, overtimeAmount: 20000 })).premium, 5000);
});

test("time-and-a-half with rates (LES style): 10 h x half of $30 = $150", () => {
  assert.equal(overtimePremium(entry({ hourlyRate: 30, otRate: 45, overtimeHours: 10, overtimeAmount: 450 })).premium, 150);
});

test("overtime rate capped below time-and-a-half: only what was paid above regular counts", () => {
  assert.equal(overtimePremium(entry({ hourlyRate: 60, otRate: 70, overtimeHours: 10, overtimeAmount: 700 })).premium, 100);
  assert.equal(overtimePremium(entry({ hourlyRate: 60, otRate: 55, overtimeHours: 10, overtimeAmount: 550 })).premium, 0);
});

// ---- Tax year ----
test("tax year is read from the date", () => {
  assert.equal(taxYearOf("12/27/25"), 2025);
  assert.equal(taxYearOf("01/10/26"), 2026);
  assert.equal(taxYearOf("1/31/2026"), 2026);
  assert.equal(taxYearOf(""), null);
  assert.equal(taxYearOf("13/40/26"), null);
  assert.equal(taxYearOf("January"), null);
});

test("periods from two years are never added together", () => {
  const entries = [
    entry({ overtimeAmount: 1500, payPeriodEnd: "12/27/25" }),
    entry({ overtimeAmount: 1500, payPeriodEnd: "01/10/26" }),
  ];
  assert.deepEqual(taxYearsIn(entries), [2025, 2026]);
  assert.equal(summarizeOvertime(entriesForYear(entries, 2025), "single", 100000).deductible, 500);
  assert.equal(summarizeOvertime(entriesForYear(entries, 2026), "single", 100000).deductible, 500);
});

test("summary feeds screen and PDF the same numbers", () => {
  const s = summarizeOvertime(
    [entry({ hourlyRate: 40, otRate: 80, overtimeHours: 250, overtimeAmount: 20000, payPeriodEnd: "06/30/26" })],
    "single",
    100000
  );
  assert.equal(s.totalEarnings, 20000);
  assert.equal(s.totalPremium, 5000);
  assert.equal(s.deductible, 5000);
  assert.equal(s.assumedCount, 0);
});

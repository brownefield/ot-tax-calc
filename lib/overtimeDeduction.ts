// Qualified overtime compensation deduction.
// Follows IRS Schedule 1-A (Form 1040), Part III, lines 21-27:
// https://www.irs.gov/pub/irs-prior/f1040s1a--2026.pdf
//
// This is the single source of truth for both the on-screen result and the PDF.

export type FilingStatus = "single" | "married";

// Line 21: maximum deduction
export const FILING_CAPS: Record<string, number> = {
  single: 12500,
  married: 25000,
};

// Line 23: modified AGI where the reduction starts
export const PHASE_OUT: Record<string, number> = {
  single: 150000,
  married: 300000,
};

export interface OvertimeDeductionResult {
  cap: number;
  phaseOutStart: number;
  /** Line 21: smaller of the overtime premium or the cap */
  cappedPremium: number;
  /** Line 26: $100 for each full $1,000 of MAGI over the threshold */
  reduction: number;
  /** Line 27: the deduction */
  deductible: number;
  phaseOutApplied: boolean;
}

/** Reads a typed dollar amount such as "$162,500" or "162500.50". Blank or unreadable gives 0. */
export function parseDollars(input: string): number {
  const n = parseFloat(String(input).replace(/[$,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function calcOvertimeDeduction(
  totalPremium: number,
  filingStatus: string,
  magi: number
): OvertimeDeductionResult {
  const cap = FILING_CAPS[filingStatus];
  const phaseOutStart = PHASE_OUT[filingStatus];
  const cappedPremium = Math.min(Math.max(totalPremium, 0), cap); // line 21
  const excess = magi - phaseOutStart; // line 24
  // Line 25: divide by $1,000 and drop any fraction. Line 26: multiply by $100.
  const reduction = excess > 0 ? Math.floor(excess / 1000) * 100 : 0;
  const deductible = Math.max(0, cappedPremium - reduction); // line 27
  return {
    cap,
    phaseOutStart,
    cappedPremium,
    reduction,
    deductible,
    phaseOutApplied: reduction > 0,
  };
}

// ---------------------------------------------------------------------------
// Premium per pay period
// ---------------------------------------------------------------------------
// Only the half-time premium the FLSA requires counts as qualified overtime.
// IRS Notice 2025-69 works two examples from a $-total of overtime pay:
//   time-and-a-half: $15,000 / 3 = $5,000
//   double time:     $20,000 / 4 = $5,000  (the extra half above FLSA does not count)
// So the premium is hours x half the regular rate, never "OT rate minus base rate".

export interface OvertimeEntry {
  /** Regular (base) hourly rate. 0 when not known. */
  hourlyRate: number;
  /** Hourly rate actually paid for overtime hours. 0 when not known. */
  otRate: number;
  overtimeHours: number;
  /** Total dollars paid for the overtime hours. */
  overtimeAmount: number;
  payPeriodEnd?: string;
}

export interface PremiumResult {
  premium: number;
  /**
   * "rates": worked from hours and the regular rate.
   * "assumed-time-and-a-half": regular rate unknown, so overtime pay was divided by 3.
   */
  method: "rates" | "assumed-time-and-a-half";
}

const cents = (n: number) => Math.round(n * 100) / 100;

export function overtimePremium(e: OvertimeEntry): PremiumResult {
  const { hourlyRate: R, otRate: O, overtimeHours: H, overtimeAmount: A } = e;
  if (R > 0 && H > 0) {
    const requiredHalf = H * 0.5 * R;
    // Never count more than was actually paid above the regular rate
    // (for example a capped federal overtime rate below time-and-a-half).
    let paidAboveRegular = requiredHalf;
    if (O > 0) paidAboveRegular = H * (O - R);
    else if (A > 0) paidAboveRegular = A - H * R;
    return { premium: cents(Math.max(0, Math.min(requiredHalf, paidAboveRegular))), method: "rates" };
  }
  return { premium: Math.max(0, A) / 3, method: "assumed-time-and-a-half" };
}

// ---------------------------------------------------------------------------
// Tax year
// ---------------------------------------------------------------------------

/** The deduction exists for tax years 2025 through 2028. */
export const FIRST_TAX_YEAR = 2025;
export const LAST_TAX_YEAR = 2028;

/** Year of a date typed as MM/DD/YY or MM/DD/YYYY. Null when it cannot be read. */
export function taxYearOf(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const m = String(dateStr).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const month = parseInt(m[1], 10);
  const day = parseInt(m[2], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const y = parseInt(m[3], 10);
  return m[3].length === 2 ? 2000 + y : y;
}

/** Distinct years found in the entries, oldest first. Undated entries are ignored. */
export function taxYearsIn(entries: OvertimeEntry[]): number[] {
  const years = new Set<number>();
  for (const e of entries) {
    const y = taxYearOf(e.payPeriodEnd);
    if (y !== null) years.add(y);
  }
  return [...years].sort((a, b) => a - b);
}

/**
 * Entries that belong in one tax year's figure. The cap and phase-out apply per
 * tax year, so periods from different years must never be added together.
 * Undated entries are kept (the user is told to check them).
 */
export function entriesForYear<T extends OvertimeEntry>(entries: T[], year: number | null): T[] {
  if (year === null) return entries;
  return entries.filter((e) => {
    const y = taxYearOf(e.payPeriodEnd);
    return y === null || y === year;
  });
}

// ---------------------------------------------------------------------------
// One summary for both the screen and the PDF
// ---------------------------------------------------------------------------

export interface OvertimeSummary extends OvertimeDeductionResult {
  totalHours: number;
  totalEarnings: number;
  totalPremium: number;
  /** How many entries had no regular rate and were divided by 3. */
  assumedCount: number;
}

export function summarizeOvertime(
  entries: OvertimeEntry[],
  filingStatus: string,
  magi: number
): OvertimeSummary {
  let totalHours = 0;
  let totalEarnings = 0;
  let totalPremium = 0;
  let assumedCount = 0;
  for (const e of entries) {
    const p = overtimePremium(e);
    totalHours += e.overtimeHours;
    totalEarnings += e.overtimeAmount;
    totalPremium += p.premium;
    if (p.method === "assumed-time-and-a-half" && e.overtimeAmount > 0) assumedCount += 1;
  }
  return {
    totalHours,
    totalEarnings,
    totalPremium,
    assumedCount,
    ...calcOvertimeDeduction(totalPremium, filingStatus, magi),
  };
}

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

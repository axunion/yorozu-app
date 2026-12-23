import {
  type CoverageRow,
  type ShiftResponse,
  workedMinutes,
} from "@yorozu/core";

export type Staffing = {
  /** People missing, summed over the bands that are short. */
  short: number;
  /** People beyond the requirement, summed over the bands that are over. */
  surplus: number;
};

/** Fewer people in the band than it needs. */
export const isShort = (row: CoverageRow) => row.assigned < row.required;

/** Sums coverage rows without letting a surplus band hide a short one. */
export function staffingOf(rows: CoverageRow[]): Staffing {
  let short = 0;
  let surplus = 0;
  for (const row of rows) {
    short += Math.max(0, row.required - row.assigned);
    surplus += Math.max(0, row.assigned - row.required);
  }
  return { short, surplus };
}

/** Paid minutes of a set of shifts. */
export const totalMinutes = (shifts: ShiftResponse[]) =>
  shifts.reduce((sum, shift) => sum + workedMinutes(shift), 0);

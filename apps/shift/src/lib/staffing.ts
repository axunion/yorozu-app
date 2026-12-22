import type { CoverageRow } from "@yorozu/core";

export type Staffing = {
  /** People missing, summed over the bands that are short. */
  short: number;
  /** People beyond the requirement, summed over the bands that are over. */
  surplus: number;
};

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

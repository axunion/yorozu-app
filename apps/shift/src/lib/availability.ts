import type { DayAvailability } from "@yorozu/core";
import { formatMinutes } from "./format";

/** Who to offer first: people who can work, then the unknowns, then day-off requests. */
export const AVAILABILITY_KINDS = [
  ["available", "勤務可"],
  ["undecided", "未定"],
  ["not_submitted", "未提出"],
  ["day_off", "休み希望"],
] as const satisfies readonly (readonly [DayAvailability["kind"], string])[];

const LABEL = Object.fromEntries(AVAILABILITY_KINDS) as Record<
  DayAvailability["kind"],
  string
>;

/** The hours a member offered, or "" when they offered none. */
export function bandsLabel(day: DayAvailability): string {
  if (day.kind !== "available") return "";
  return day.bands
    .map(
      (b) =>
        `${formatMinutes(b.start_minutes)}–${formatMinutes(b.end_minutes)}`,
    )
    .join("、");
}

/** "勤務可 10:00–15:00", "休み希望", … */
export function availabilityLabel(day: DayAvailability): string {
  return `${LABEL[day.kind]} ${bandsLabel(day)}`.trim();
}

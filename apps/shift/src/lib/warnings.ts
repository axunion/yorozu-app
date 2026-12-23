import type {
  AvailabilityWarning,
  AvailabilityWarningCode,
  LaborWarning,
  LaborWarningCode,
} from "@yorozu/core";

export type ShiftWarning = LaborWarning | AvailabilityWarning;

/** The one wording for each warning, wherever it is shown. */
export const WARNING_LABEL: Record<
  LaborWarningCode | AvailabilityWarningCode,
  string
> = {
  DAILY_OVER_8H: "1日8時間超",
  WEEKLY_OVER_40H: "週40時間超",
  BREAK_REQUIRED_45: "休憩不足（6時間超は45分以上）",
  BREAK_REQUIRED_60: "休憩不足（8時間超は60分以上）",
  NO_REST_DAY: "7日連続勤務",
  OVER_WEEKLY_CAP: "週の上限超え",
  MINOR_LATE_NIGHT: "18歳未満の深夜勤務",
  ON_REQUESTED_DAY_OFF: "休み希望日への割り当て",
  OUTSIDE_AVAILABLE_BAND: "希望時間帯からのはみ出し",
};

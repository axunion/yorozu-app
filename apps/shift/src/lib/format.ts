/**
 * Display formatting for the shift screens. Minutes are offsets from the
 * business date's 00:00, so a value past 1440 renders as 25:00 rather than
 * wrapping to 01:00 — that is what tells a reader the shift runs overnight.
 */

import { jstDayRange, toJstDateString, toJstWeekday } from "@yorozu/core";

/** 540 -> "09:00", 1500 -> "25:00". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

/** "09:30" -> 570. The inverse of formatMinutes for a band inside one day. */
export function parseMinutes(value: string): number {
  const [hours = "0", rest = "0"] = value.split(":");
  return Number(hours) * 60 + Number(rest);
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"] as const;

/** "2026-09-01" -> 2. Sunday is 0, matching toJstWeekday(). */
export function weekdayOf(workDate: string): number {
  return toJstWeekday(jstDayRange(workDate).from);
}

/** "2026-09-01" -> "9/1(火)". */
export function formatWorkDate(workDate: string): string {
  const [, month = "", day = ""] = workDate.split("-");
  return `${Number(month)}/${Number(day)}(${WEEKDAYS[weekdayOf(workDate)] ?? ""})`;
}

/** A band's hours: "09:00–17:00". */
export function formatBand(band: {
  start_minutes: number;
  end_minutes: number;
}): string {
  return `${formatMinutes(band.start_minutes)}–${formatMinutes(band.end_minutes)}`;
}

/** A period by its days: "9/1(火)〜9/15(火)". */
export function formatPeriod(period: {
  start_date: string;
  end_date: string;
}): string {
  return `${formatWorkDate(period.start_date)}〜${formatWorkDate(period.end_date)}`;
}

/**
 * A submission deadline as the last day staff may submit. It is stored as
 * the exclusive end of that day, so formatting it directly would name the
 * day after.
 */
export function formatDeadline(ms: number): string {
  return formatWorkDate(toJstDateString(ms - 1));
}

/** An instant as "8/20(木) 18:05", in JST. */
export function formatDateTime(ms: number): string {
  const date = toJstDateString(ms);
  const minutes = Math.floor((ms - jstDayRange(date).from) / 60_000);
  return `${formatWorkDate(date)} ${formatMinutes(minutes)}`;
}

/** 300 -> "5.0時間", 285 -> "4.75時間". */
export function formatHours(minutes: number): string {
  return `${(minutes / 60).toLocaleString("ja-JP", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
    useGrouping: false,
  })}時間`;
}

/** 420 -> "7時間", 450 -> "7時間30分": how a member reads their own hours. */
export function formatDuration(minutes: number): string {
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}時間${rest > 0 ? `${rest}分` : ""}`;
}

/** 45 -> "45分", 0 -> "なし". */
export function formatBreak(minutes: number): string {
  return minutes === 0 ? "なし" : `${minutes}分`;
}

/** Period statuses, in words. */
export const PERIOD_STATUS_LABEL = {
  collecting: "希望受付中",
  building: "作成中",
  published: "公開済み",
} as const;

/** Which badge a period's status wears. */
export const PERIOD_STATUS_BADGE = {
  collecting: "accepting",
  building: "building",
  published: "published",
} as const;

/** 12345 -> "¥12,345". */
export function formatYen(amount: number): string {
  return `¥${amount.toLocaleString("ja-JP")}`;
}

const STEP = 15;
const DAY = 1440;
/** 29:00 — past any closing time, and inside the API's 24-hour span. */
const LATEST_END = 1740;

const range = (from: number, to: number) =>
  Array.from(
    { length: Math.max(0, Math.floor((to - from) / STEP) + 1) },
    (_, i) => from + i * STEP,
  );

/** A start past the end carries the end along, as far as the choices go. */
export function withStart(
  start_minutes: number,
  band: { start_minutes: number; end_minutes: number },
) {
  const span = band.end_minutes - band.start_minutes;
  return {
    start_minutes,
    end_minutes:
      start_minutes < band.end_minutes
        ? band.end_minutes
        : Math.min(start_minutes + span, LATEST_END),
  };
}

/** Keeps a stored value selectable even when it is off the quarter-hour. */
const including = (choices: number[], value: number) =>
  choices.includes(value) ? choices : [...choices, value].sort((a, b) => a - b);

export const startChoices = (current: number) =>
  including(range(0, DAY - STEP), current);

/** Runs past midnight, as 25:00 rather than 01:00. */
export const endChoices = (start: number, current: number) =>
  including(range(start + STEP, Math.min(start + DAY, LATEST_END)), current);

export const breakChoices = (current: number) =>
  including(range(0, 120), current);

import { describe, expect, it } from "vitest";
import { endChoices, startChoices, withStart } from "./timeChoices";

const band = { start_minutes: 540, end_minutes: 1020 };

describe("withStart", () => {
  it("leaves the end alone while the start is before it", () => {
    expect(withStart(1005, band)).toEqual({
      start_minutes: 1005,
      end_minutes: 1020,
    });
  });

  it("carries the end along once the start reaches it, up to 29:00", () => {
    expect(withStart(1020, band).end_minutes).toBe(1500);
    expect(withStart(1380, band).end_minutes).toBe(1740);
  });
});

describe("time choices", () => {
  it("runs the end from just after the start to 29:00", () => {
    const choices = endChoices(1020, 1380);
    expect(choices[0]).toBe(1035);
    expect(choices.at(-1)).toBe(1740);
  });

  it("never offers an end more than 24 hours after the start", () => {
    expect(endChoices(0, 480).at(-1)).toBe(1440);
  });

  it("keeps a stored time that is off the quarter-hour", () => {
    expect(startChoices(547)).toContain(547);
  });
});

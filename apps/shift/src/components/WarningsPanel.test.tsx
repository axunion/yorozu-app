import { render, screen } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ShiftWarning } from "../lib/warnings";
import WarningsPanel from "./WarningsPanel";

const renderPanel = (warnings: ShiftWarning[]) =>
  render(() => (
    <WarningsPanel
      warnings={warnings}
      nameOf={(id) => id}
      onOpenDay={vi.fn()}
    />
  ));

const dated = (day: number): ShiftWarning => ({
  code: "DAILY_OVER_8H",
  member_id: `member-${day}`,
  work_date: `2026-09-0${day}`,
});

describe("WarningsPanel", () => {
  it("lists by date, with whole-week warnings last", () => {
    renderPanel([
      { code: "NO_REST_DAY", member_id: "member-9" },
      dated(2),
      dated(1),
    ]);

    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual([
      "1日8時間超member-1 9/1(火)",
      "1日8時間超member-2 9/2(水)",
      "7日連続勤務member-9",
    ]);
  });

  it("holds back a long list, saying how many are left, until asked", async () => {
    const user = userEvent.setup();
    renderPanel([1, 2, 3, 4, 5, 6, 7, 8].map(dated));
    expect(screen.getAllByRole("listitem")).toHaveLength(6);

    await user.click(screen.getByRole("button", { name: "残り2件を表示" }));

    expect(screen.getAllByRole("listitem")).toHaveLength(8);
    expect(screen.queryByRole("button", { name: /残り/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getAllByRole("listitem")[6]);
  });

  it("says so when there is nothing to check", () => {
    renderPanel([]);

    expect(screen.getByText("確認することはありません。")).toBeTruthy();
  });
});

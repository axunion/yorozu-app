import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import CostSummary from "./CostSummary";

vi.mock("@solidjs/router", () => ({
  A: (props: { href: string; children: unknown }) => (
    <a href={props.href}>{props.children as string}</a>
  ),
}));

describe("CostSummary", () => {
  it("shows a dash, never ¥0, when no assigned member has a wage", () => {
    render(() => (
      <CostSummary
        cost={{
          total: 0,
          per_date: {},
          per_member: {},
          unpriced_member_ids: ["member-1"],
        }}
        shifts={[
          {
            id: "shift-1",
            period_id: "period-1",
            member_id: "member-1",
            position_id: null,
            work_date: "2026-09-01",
            start_minutes: 540,
            end_minutes: 1020,
            break_minutes: 60,
            note: null,
          },
        ]}
        workDate="2026-09-01"
        nameOf={() => "山田"}
      />
    ));

    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(screen.queryByText("¥0")).toBeNull();
    expect(screen.getAllByText("7.0時間")).toHaveLength(2);
    expect(screen.getByText(/時給未登録 1名（山田）/)).toBeTruthy();
  });
});

import { render, screen } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreContext } from "../layouts/ShiftGuard";
import { data, mockFetch } from "../test-helpers";
import MySchedulePage from "./MySchedulePage";

vi.mock("@solidjs/router", () => ({
  useNavigate: () => vi.fn(),
  A: (props: { href: string; children: unknown }) => (
    <a href={props.href}>{props.children as string}</a>
  ),
}));

const store = {
  id: "store-1",
  name: "テスト店舗",
  email: "owner@test.internal",
  role: "staff" as const,
};

const period = {
  id: "period-1",
  start_date: "2026-09-01",
  end_date: "2026-09-15",
  status: "published" as const,
  submission_deadline: Date.UTC(2026, 7, 25, 15), // the end of 8/25 JST
  published_at: 2,
};

/** One shift's row, by the date it shows. */
const row = async (date: string) => {
  await screen.findByText(/^\d+回・合計/);
  return screen
    .getAllByRole("listitem")
    .find((item) => item.textContent?.startsWith(date)) as HTMLElement;
};

const renderPage = () =>
  render(() => (
    <StoreContext.Provider value={store}>
      <MySchedulePage />
    </StoreContext.Provider>
  ));

const shift = (work_date: string, overrides: Record<string, unknown> = {}) => ({
  id: work_date,
  period_id: "period-1",
  member_id: "member-1",
  position_id: null,
  work_date,
  start_minutes: 540,
  end_minutes: 1020,
  break_minutes: 60,
  note: null,
  ...overrides,
});

const published = (shifts: unknown[]) =>
  mockFetch([
    { url: "/api/shift/periods", json: data([period]) },
    {
      url: "/api/shift/schedule/period-1",
      json: data({ period, published: true, shifts }),
    },
  ]);

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("MySchedulePage", () => {
  it("lists the member's own shifts for a published period", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods", json: data([period]) },
        {
          url: "/api/shift/schedule/period-1",
          json: data({
            period,
            published: true,
            shifts: [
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
            ],
          }),
        },
      ]),
    );

    renderPage();

    expect(await row("9/1(火)")).toBeTruthy();
    expect(screen.getByText("09:00–17:00")).toBeTruthy();
    expect(screen.getByText("休憩 60分")).toBeTruthy();
    expect(screen.getByText(/実働 7時間/)).toBeTruthy();
  });

  it("says the schedule is not published yet rather than showing nothing", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/periods",
          json: data([{ ...period, status: "building", published_at: null }]),
        },
        {
          url: "/api/shift/schedule/period-1",
          json: data({
            period: { ...period, status: "building", published_at: null },
            published: false,
            shifts: [],
          }),
        },
      ]),
    );

    renderPage();

    expect(await screen.findByText(/まだ公開されていません/)).toBeTruthy();
    expect(screen.getByText("作成中")).toBeTruthy();
    expect(screen.queryByText(/割り当てられたシフトはありません/)).toBeNull();
  });

  it("offers a submission link only while a period is collecting", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/periods",
          json: data([{ ...period, status: "collecting", published_at: null }]),
        },
        {
          url: "/api/shift/schedule/period-1",
          json: data({
            period: { ...period, status: "collecting", published_at: null },
            published: false,
            shifts: [],
          }),
        },
      ]),
    );

    renderPage();

    const link = await screen.findByRole("link", { name: "希望を入力する" });
    expect(link.getAttribute("href")).toBe("/periods/period-1/availability");
    expect(screen.getByText("締切 8/25(火)")).toBeTruthy();
  });

  it("hides the submission link once submissions are closed", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods", json: data([period]) },
        {
          url: "/api/shift/schedule/period-1",
          json: data({ period, published: true, shifts: [] }),
        },
      ]),
    );

    renderPage();

    await screen.findByText(/割り当てられたシフトはありません/);
    expect(screen.getByText("公開済み")).toBeTruthy();
    expect(screen.queryByText(/まだ公開されていません/)).toBeNull();
    expect(screen.queryByRole("link", { name: "希望を入力する" })).toBeNull();
  });

  it("totals the period's shifts and hours", async () => {
    vi.stubGlobal(
      "fetch",
      published([
        shift("2026-09-01"),
        shift("2026-09-02", { break_minutes: 30 }),
      ]),
    );

    renderPage();

    expect(await screen.findByText("2回・合計 14時間30分")).toBeTruthy();
  });

  it("marks today and the days already gone, by the date in Japan", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 00:30 on 9/2 in Japan, still 9/1 in UTC.
    vi.setSystemTime(new Date("2026-09-01T15:30:00Z"));
    vi.stubGlobal(
      "fetch",
      published([
        shift("2026-09-01"),
        shift("2026-09-02"),
        shift("2026-09-03"),
      ]),
    );

    renderPage();

    expect((await row("9/1(火)")).textContent).toContain("終了");
    const today = await row("9/2(水)");
    expect(today.textContent).toContain("今日");
    expect(today.getAttribute("aria-current")).toBe("date");
    expect((await row("9/3(木)")).textContent).not.toMatch(/今日|終了/);
  });

  it("does not call an overnight shift over while it is still running", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const overnight = shift("2026-09-01", {
      start_minutes: 1020,
      end_minutes: 1500,
    });
    // 00:30 on 9/2 in Japan: the shift runs until 1:00.
    vi.setSystemTime(new Date("2026-09-01T15:30:00Z"));
    vi.stubGlobal("fetch", published([overnight]));
    const { unmount } = renderPage();
    expect((await row("9/1(火)")).textContent).not.toContain("終了");
    unmount();

    vi.setSystemTime(new Date("2026-09-01T16:00:00Z"));
    renderPage();
    expect((await row("9/1(火)")).textContent).toContain("終了");
  });

  it("spells out an end past midnight as the next morning", async () => {
    vi.stubGlobal(
      "fetch",
      published([
        shift("2026-09-01", { start_minutes: 1020, end_minutes: 1500 }),
        shift("2026-09-02", { start_minutes: 960, end_minutes: 1440 }),
      ]),
    );

    renderPage();

    const late = await row("9/1(火)");
    expect(late.textContent).toContain("翌1:00まで");
    // Midnight itself needs no explaining.
    expect(screen.getAllByText(/^翌/)).toHaveLength(1);
  });

  it("shows the newest period, not whichever one answers first", async () => {
    const older = {
      ...period,
      id: "period-0",
      start_date: "2026-08-16",
      end_date: "2026-08-31",
    };
    const fetchStub = mockFetch([
      // The API returns periods newest first.
      { url: "/api/shift/periods", json: data([period, older]) },
      {
        url: "/api/shift/schedule/period-0",
        json: data({ period: older, published: true, shifts: [] }),
      },
      {
        url: "/api/shift/schedule/period-1",
        json: data({ period, published: true, shifts: [] }),
      },
    ]);
    vi.stubGlobal("fetch", fetchStub);

    renderPage();

    expect(await screen.findByText("9/1(火)〜9/15(火)")).toBeTruthy();
    expect(
      fetchStub.mock.calls.some((call) =>
        String(call[0]).endsWith("/api/shift/schedule/period-0"),
      ),
    ).toBe(false);
  });

  it("does not say there are no periods when they failed to load", async () => {
    vi.stubGlobal("fetch", mockFetch([]));

    renderPage();

    expect((await screen.findByRole("alert")).textContent).toBe("no route");
    expect(screen.queryByText("まだ期間がありません。")).toBeNull();
  });

  it("says so when the store has no periods at all", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([{ url: "/api/shift/periods", json: data([]) }]),
    );

    renderPage();

    expect(await screen.findByText("まだ期間がありません。")).toBeTruthy();
  });
});

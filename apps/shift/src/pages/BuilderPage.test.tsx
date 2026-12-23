import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreContext } from "../layouts/ShiftGuard";
import { data, type MockRoute, mockFetch } from "../test-helpers";
import BuilderPage from "./BuilderPage";

vi.mock("@solidjs/router", () => ({
  useNavigate: () => vi.fn(),
  useParams: () => ({ periodId: "period-1" }),
  A: (props: { href: string; children: unknown }) => (
    <a href={props.href}>{props.children as string}</a>
  ),
}));

const store = {
  id: "store-1",
  name: "テスト店舗",
  email: "owner@test.internal",
  role: "owner" as const,
};

// 2026-09-01 is a Tuesday (weekday 2) and 09-02 a Wednesday (weekday 3).
const period = {
  id: "period-1",
  start_date: "2026-09-01",
  end_date: "2026-09-02",
  status: "building" as const,
  submission_deadline: Date.UTC(2026, 7, 25, 15), // the end of 8/25 JST
  published_at: null,
};

const members = [
  {
    id: "member-1",
    email: "hall@test.internal",
    role: "staff" as const,
    position_ids: ["pos-1"],
    hourly_wage: 1000,
    weekly_cap_minutes: null,
    is_minor: false,
  },
  {
    id: "member-2",
    email: "kitchen@test.internal",
    role: "staff" as const,
    position_ids: [],
    hourly_wage: null,
    weekly_cap_minutes: null,
    is_minor: false,
  },
];

const positions = [
  { id: "pos-1", name: "ホール", sort_order: 0, is_active: true },
];

const patterns = [
  {
    id: "pattern-1",
    name: "早番",
    start_minutes: 540,
    end_minutes: 1020,
    sort_order: 0,
    is_active: true,
  },
];

const requirements = [
  // Tuesday wants two people; Wednesday wants one.
  {
    id: "req-1",
    weekday: 2,
    position_id: "pos-1",
    start_minutes: 540,
    end_minutes: 1020,
    required_headcount: 2,
  },
  {
    id: "req-2",
    weekday: 3,
    position_id: "pos-1",
    start_minutes: 540,
    end_minutes: 1020,
    required_headcount: 1,
  },
  // Tuesday evening: exactly one person needed and exactly one working.
  {
    id: "req-3",
    weekday: 2,
    position_id: "pos-1",
    start_minutes: 1080,
    end_minutes: 1140,
    required_headcount: 1,
  },
];

const shifts = [
  // 10 hours with no break: over the daily limit, and one short on Tuesday.
  {
    id: "shift-1",
    period_id: "period-1",
    member_id: "member-1",
    position_id: "pos-1",
    work_date: "2026-09-01",
    start_minutes: 540,
    end_minutes: 1140,
    break_minutes: 0,
    note: null,
  },
  // Two people on a Wednesday that only wants one.
  {
    id: "shift-2",
    period_id: "period-1",
    member_id: "member-1",
    position_id: "pos-1",
    work_date: "2026-09-02",
    start_minutes: 540,
    end_minutes: 1020,
    break_minutes: 60,
    note: null,
  },
  {
    id: "shift-3",
    period_id: "period-1",
    member_id: "member-2",
    position_id: "pos-1",
    work_date: "2026-09-02",
    start_minutes: 540,
    end_minutes: 1020,
    break_minutes: 60,
    note: null,
  },
];

const scheduleRoute = (overrides: Record<string, unknown> = {}): MockRoute => ({
  url: "/api/shift/schedule/period-1",
  json: data({
    period,
    published: false,
    shifts,
    submissions: [
      {
        id: "sub-1",
        member_id: "member-1",
        status: "submitted",
        submitted_at: 1,
        note: null,
        entries: [],
      },
      {
        id: "sub-2",
        member_id: "member-2",
        status: "draft",
        submitted_at: null,
        note: null,
        entries: [],
      },
    ],
    requirements,
    ...overrides,
  }),
});

const routes = (extra: MockRoute[] = []): MockRoute[] => [
  ...extra,
  scheduleRoute(),
  { url: "/api/shift/members", json: data(members) },
  { url: "/api/shift/positions", json: data(positions) },
  { url: "/api/shift/templates/patterns", json: data(patterns) },
];

/** How many times the schedule was fetched — one on mount, one per reload. */
const scheduleReads = (stub: ReturnType<typeof mockFetch>) =>
  stub.mock.calls.filter((c) =>
    String(c[0]).endsWith("/api/shift/schedule/period-1"),
  ).length;

/**
 * An accessible name without its spaces: a date's weekday sits in its own
 * span, which the name computation pads outside a real browser.
 */
const squash = (name: string) => name.replace(/\s/g, "");

/** The date rail, one button per day of the period. */
const rail = () => screen.findByRole("navigation", { name: "日付" });

/** The rail's button for one day, by its formatted date. */
const dayButton = async (date: string) =>
  within(await rail()).getByRole("button", {
    name: (name) => squash(name).startsWith(date),
  });

const dayHeading = (date: string) =>
  screen.findByRole("heading", {
    name: (name) => squash(name) === `${date}の割り当て`,
  });

/** One assignment's row, by who works and when. */
const row = (name: string) => screen.findByRole("listitem", { name });

const callsWith = (stub: ReturnType<typeof mockFetch>, method: string) =>
  stub.mock.calls.filter(
    (c) => (c[1] as RequestInit | undefined)?.method === method,
  ) as [string, RequestInit][];

const bodyOf = (call: [string, RequestInit] | undefined) =>
  JSON.parse(String(call?.[1].body));

/**
 * A backend that holds each PATCH until `release` lets the oldest one through,
 * then serves what it stored.
 * `fails` refuses one write, or one read of the schedule, counted from 1.
 */
const savingFetch = (
  fails: { write?: number; read?: number; message?: string } = {},
) => {
  let current = shifts;
  const held: (() => void)[] = [];
  let writes = 0;
  let reads = 0;
  const base = mockFetch(routes());
  const refusal = {
    ok: false,
    status: 409,
    json: async () => ({
      error: { code: "X", message: fails.message ?? "失敗しました。" },
    }),
  };
  const fetchStub = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH") {
      writes += 1;
      const write = writes;
      await new Promise<void>((resolve) => held.push(resolve));
      if (write === fails.write) return refusal;
      const body = JSON.parse(String(init.body));
      current = current.map((shift) =>
        url.endsWith(shift.id) ? { ...shift, ...body } : shift,
      );
      return { ok: true, status: 200, json: async () => data({}) };
    }
    if (!url.endsWith("/api/shift/schedule/period-1")) return base(url, init);
    reads += 1;
    if (reads === fails.read) return refusal;
    return mockFetch([scheduleRoute({ shifts: current })])(url, init);
  });
  const release = async () => {
    await waitFor(() => expect(held.length).toBeGreaterThan(0));
    held.shift()?.();
  };
  return { fetchStub, release };
};

const renderPage = () =>
  render(() => (
    <StoreContext.Provider value={store}>
      <BuilderPage />
    </StoreContext.Provider>
  ));

afterEach(() => vi.restoreAllMocks());

describe("BuilderPage", () => {
  it("marks a band short of its requirement and one over it", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));
    const user = userEvent.setup();

    renderPage();

    // Tuesday: one assigned against two required, then exactly one of one.
    const bands = async () =>
      within(
        await screen.findByRole("list", { name: "人員の過不足" }),
      ).getAllByRole("listitem");
    const [short, met] = (await bands()) as [HTMLElement, HTMLElement];
    expect(short.textContent).toContain("必要2人・配置1人");
    expect(short.textContent).toContain("不足 1");
    expect(met.textContent).toContain("必要1人・配置1人");
    expect(met.textContent).not.toMatch(/不足|過剰/);
    const shortMarkup = short.innerHTML;

    // Wednesday: two assigned against one required.
    await user.click(await dayButton("9/2(水)"));
    const [over] = (await bands()) as [HTMLElement];
    expect(over.textContent).toContain("必要1人・配置2人");
    expect(over.textContent).toContain("過剰 1");
    // The two states must also be visually distinct, not only worded so.
    expect(shortMarkup).toMatch(/shortage/);
    expect(over.innerHTML).toMatch(/surplus/);
    expect(over.innerHTML).not.toMatch(/shortage/);
  });

  it("sums each day's shortage or surplus in the date rail", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({
          period: { ...period, end_date: "2026-09-04" },
          requirements: [
            // Tuesday: two bands, short by two and by one.
            { ...requirements[0], required_headcount: 3 },
            { ...requirements[2], required_headcount: 2 },
            // Wednesday: one over.
            requirements[1],
            // Thursday: nobody needed, nobody there. Friday: no requirement.
            {
              ...requirements[0],
              id: "req-4",
              weekday: 4,
              required_headcount: 0,
            },
          ],
        }),
        ...routes().slice(1),
      ]),
    );

    renderPage();

    expect((await dayButton("9/1(火)")).textContent).toContain("不足 3");
    expect((await dayButton("9/2(水)")).textContent).toContain("過剰 1");
    expect((await dayButton("9/3(木)")).textContent).toContain("充足");
    expect((await dayButton("9/4(金)")).textContent).not.toMatch(
      /不足|過剰|充足/,
    );
    // Tuesday's 10-hour shift with no break breaks two rules; the others none.
    expect((await dayButton("9/1(火)")).textContent).toContain("確認 2");
    expect((await dayButton("9/2(水)")).textContent).not.toContain("確認");
    // The period-wide total counts shortages only.
    expect(screen.getByText("不足 計 3")).toBeTruthy();
  });

  it("opens on the first day that is short", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({
          requirements: [{ ...requirements[1], required_headcount: 3 }],
        }),
        ...routes().slice(1),
      ]),
    );

    renderPage();

    expect(await dayHeading("9/2(水)")).toBeTruthy();
    expect((await dayButton("9/2(水)")).getAttribute("aria-current")).toBe(
      "true",
    );
  });

  it("opens on the first day of the period when no day is short", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([scheduleRoute({ requirements: [] }), ...routes().slice(1)]),
    );

    renderPage();

    expect(await dayHeading("9/1(火)")).toBeTruthy();
  });

  it("switches the day from the rail and with previous and next", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");
    const isDisabled = (name: string) =>
      (screen.getByRole("button", { name }) as HTMLButtonElement).disabled;
    expect(isDisabled("前の日")).toBe(true);

    await user.click(await dayButton("9/2(水)"));
    expect(await dayHeading("9/2(水)")).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: /^9\/1.*割り当て/ }),
    ).toBeNull();
    expect(isDisabled("次の日")).toBe(true);

    await user.click(screen.getByRole("button", { name: "前の日" }));
    expect(await dayHeading("9/1(火)")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "次の日" }));
    expect(await dayHeading("9/2(水)")).toBeTruthy();
  });

  it("keeps the keyboard on next while there are days left, then on the day", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({ period: { ...period, end_date: "2026-09-03" } }),
        ...routes().slice(1),
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");
    const next = screen.getByRole("button", { name: "次の日" });
    next.focus();
    await user.keyboard("{Enter}");
    await dayHeading("9/2(水)");
    expect(document.activeElement).toBe(next);

    // The last day disables the button, so focus goes to what it opened.
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(await dayHeading("9/3(木)"));
  });

  it("drops a half-made choice when the day changes", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");
    await user.selectOptions(
      screen.getByLabelText("ホールに追加するスタッフ"),
      "member-1",
    );
    await user.click(await dayButton("9/2(水)"));

    expect(
      (screen.getByLabelText("ホールに追加するスタッフ") as HTMLSelectElement)
        .value,
    ).toBe("");
  });

  it("does not call everyone submitted when the roster fails to load", async () => {
    const fetchStub = mockFetch([
      {
        url: "/api/shift/members",
        ok: false,
        status: 500,
        json: {
          error: { code: "INTERNAL", message: "取得に失敗しました。" },
        },
      },
      { url: "/api/shift/shifts/shift-1", method: "PATCH", json: data({}) },
      ...routes(),
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "取得に失敗しました。",
    );
    expect(await dayHeading("9/1(火)")).toBeTruthy();
    expect(screen.queryByText(/提出済み|提出 0/)).toBeNull();
    // The requests came with the schedule, so the rows still tell them apart.
    expect(
      (await screen.findAllByRole("listitem", { name: /09:00–19:00$/ }))[0]
        ?.textContent,
    ).toContain("未定");

    // A write that works does not make the roster load.
    await user.selectOptions(
      screen.getByLabelText("不明なスタッフの休憩"),
      "60",
    );
    await waitFor(() => expect(scheduleReads(fetchStub)).toBe(2));
    expect(screen.getByRole("alert").textContent).toBe("取得に失敗しました。");
  });

  it("does not offer position-less shifts when the positions fail to load", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/positions",
          ok: false,
          status: 500,
          json: { error: { code: "INTERNAL", message: "取得できません。" } },
        },
        ...routes(),
      ]),
    );

    renderPage();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "取得できません。",
    );
    expect(await row("hall@test.internal 09:00–19:00")).toBeTruthy();
    expect(screen.queryByLabelText(/に追加するスタッフ$/)).toBeNull();
    // Unknown is not the same as retired.
    expect(screen.queryByText("使っていないポジション")).toBeNull();
  });

  it("opens a warning's day and moves focus there", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    await dayHeading("9/2(水)");

    // The only dated warnings are Tuesday's 10-hour shift with no break.
    const panel = screen.getByRole("region", { name: /^確認してください/ });
    await user.click(
      within(panel).getAllByRole("button", {
        name: "hall@test.internal 9/1(火)",
      })[0] as Element,
    );

    const heading = await dayHeading("9/1(火)");
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("stays on the chosen day after a write reloads the schedule", async () => {
    const fetchStub = mockFetch(
      routes([
        { url: "/api/shift/shifts/shift-2", method: "DELETE", json: data({}) },
      ]),
    );
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    // Tuesday is the short day the page would preselect; pick the other one.
    await user.click(await dayButton("9/2(水)"));
    await user.click(
      await screen.findByRole("button", {
        name: "9/2(水)のhall@test.internalのシフトを削除",
      }),
    );
    await user.click(await screen.findByRole("button", { name: "削除する" }));

    await waitFor(() => expect(scheduleReads(fetchStub)).toBe(2));
    expect(await dayHeading("9/2(水)")).toBeTruthy();
  });

  it("stays on the preselected day once its shortage is filled", async () => {
    let filled = false;
    const wednesdayShort = [{ ...requirements[1], required_headcount: 3 }];
    const stub = mockFetch([
      { url: "/api/shift/shifts", method: "POST", json: data({}) },
      scheduleRoute({ requirements: wednesdayShort }),
      ...routes().slice(1),
    ]);
    const filledStub = mockFetch([
      scheduleRoute({ requirements: [requirements[1]] }),
    ]);
    const fetchStub = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "POST") filled = true;
      return filled && url.endsWith("/api/shift/schedule/period-1")
        ? filledStub(url, init)
        : stub(url, init);
    });
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/2(水)");
    await user.selectOptions(
      screen.getByLabelText("ホールに追加するスタッフ"),
      "member-2",
    );
    await user.click(
      screen.getByRole("button", { name: "ホールに早番で追加" }),
    );

    await waitFor(async () =>
      expect((await dayButton("9/2(水)")).textContent).toContain("過剰 1"),
    );
    expect(await dayHeading("9/2(水)")).toBeTruthy();
  });

  it("lists a daily-over-8h warning without blocking publication", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));

    renderPage();

    expect((await screen.findAllByText("1日8時間超")).length).toBeGreaterThan(
      0,
    );
    const publish = await screen.findByRole("button", { name: "公開する" });
    expect((publish as HTMLButtonElement).disabled).toBe(false);
  });

  it("names the members with no submitted submission", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));

    renderPage();

    // member-2 has a *draft* submission, which is not a submitted one.
    const panel = await screen.findByRole("region", {
      name: "希望を出していないスタッフ（1名）",
    });
    expect(panel.textContent).toContain("kitchen@test.internal");
    expect(panel.textContent).not.toContain("hall@test.internal");
    expect(screen.getByText(/提出 1 \/ 2名.+締切 8\/25\(火\)/)).toBeTruthy();
  });

  it("groups the staff to add by what they asked for, days off last", async () => {
    const third = {
      ...members[1],
      id: "member-3",
      email: "undecided@test.internal",
    };
    const fourth = {
      ...members[1],
      id: "member-4",
      email: "silent@test.internal",
    };
    const submitted = (member_id: string, entry: object | null) => ({
      id: `sub-${member_id}`,
      member_id,
      status: "submitted",
      submitted_at: 1,
      note: null,
      entries: entry
        ? [{ id: `e-${member_id}`, work_date: "2026-09-01", ...entry }]
        : [],
    });
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/members",
          json: data([...members, third, fourth]),
        },
        scheduleRoute({
          shifts: [],
          submissions: [
            submitted("member-1", {
              kind: "day_off",
              start_minutes: null,
              end_minutes: null,
            }),
            submitted("member-2", {
              kind: "available",
              start_minutes: 600,
              end_minutes: 900,
            }),
            submitted("member-3", null),
          ],
        }),
        ...routes().slice(1),
      ]),
    );

    renderPage();

    const select = await screen.findByLabelText("ホールに追加するスタッフ");
    expect(
      [...select.querySelectorAll("optgroup")].map((group) => [
        group.label,
        [...group.querySelectorAll("option")].map((o) => o.textContent),
      ]),
    ).toEqual([
      ["勤務可（1名）", ["kitchen@test.internal（10:00–15:00）"]],
      ["未定（1名）", ["undecided@test.internal"]],
      ["未提出（1名）", ["silent@test.internal"]],
      ["休み希望（1名）", ["hall@test.internal"]],
    ]);
  });

  it("shows each row's own request and warnings beside the assignment", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({
          submissions: [
            {
              id: "sub-1",
              member_id: "member-1",
              status: "submitted",
              submitted_at: 1,
              note: null,
              entries: [
                {
                  id: "e-1",
                  work_date: "2026-09-02",
                  kind: "day_off",
                  start_minutes: null,
                  end_minutes: null,
                },
              ],
            },
          ],
        }),
        ...routes().slice(1),
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));

    const off = await row("hall@test.internal 09:00–17:00");
    expect(off.textContent).toContain("休み希望");
    expect(off.textContent).toContain("休み希望日への割り当て");
    const silent = await row("kitchen@test.internal 09:00–17:00");
    expect(silent.textContent).toContain("未提出");
    expect(silent.textContent).not.toContain("割り当て");
  });

  it("warns about a shift on a requested day off", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({
          submissions: [
            {
              id: "sub-1",
              member_id: "member-1",
              status: "submitted",
              submitted_at: 1,
              note: null,
              entries: [
                {
                  id: "e-1",
                  work_date: "2026-09-02",
                  kind: "day_off",
                  start_minutes: null,
                  end_minutes: null,
                },
              ],
            },
          ],
        }),
        ...routes().slice(1),
      ]),
    );

    renderPage();

    expect(await screen.findByText("休み希望日への割り当て")).toBeTruthy();
  });

  it("totals only the members whose wage is recorded, and says who is left out", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));

    renderPage();

    // member-1: 600 + 420 worked minutes at ¥1000/h = ¥17,000. The total
    // equals that one member because member-2's shift carries no wage —
    // both the grand total and the per-member row show it.
    expect(await screen.findAllByText("¥17,000")).toHaveLength(2);
    // Excluded, not rated at zero: member-2 gets no row of their own.
    expect(screen.queryByText("¥0")).toBeNull();
    expect((await screen.findByText(/時給未登録 1名/)).textContent).toContain(
      "kitchen@test.internal",
    );
    // The selected Tuesday's share: 600 minutes at ¥1000/h.
    expect(screen.getByText("¥10,000")).toBeTruthy();
  });

  it("adds a shift from a pattern button and reloads the schedule", async () => {
    const fetchStub = mockFetch(
      routes([{ url: "/api/shift/shifts", method: "POST", json: data({}) }]),
    );
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");

    await user.selectOptions(
      screen.getByLabelText("ホールに追加するスタッフ"),
      "member-2",
    );
    await user.click(
      screen.getByRole("button", { name: "ホールに早番で追加" }),
    );

    const call = fetchStub.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "POST",
    ) as [string, RequestInit];
    expect(String(call[0])).toContain("/api/shift/shifts");
    expect(JSON.parse(String(call[1].body))).toEqual({
      period_id: "period-1",
      work_date: "2026-09-01",
      member_id: "member-2",
      position_id: "pos-1",
      start_minutes: 540,
      end_minutes: 1020,
      break_minutes: 0,
    });
    // A write that skips the reload leaves the grid showing stale rows.
    expect(scheduleReads(fetchStub)).toBe(2);
  });

  it("adds a shift at a custom time with a break", async () => {
    const fetchStub = mockFetch(
      routes([{ url: "/api/shift/shifts", method: "POST", json: data({}) }]),
    );
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");
    // The first short band is offered as the time to fill.
    const start = screen.getByLabelText(
      "ホールに追加する開始時刻",
    ) as HTMLSelectElement;
    const end = screen.getByLabelText(
      "ホールに追加する終了時刻",
    ) as HTMLSelectElement;
    expect([start.value, end.value]).toEqual(["540", "1020"]);

    await user.selectOptions(
      screen.getByLabelText("ホールに追加するスタッフ"),
      "member-2",
    );
    await user.selectOptions(start, "1200");
    await user.selectOptions(end, "1500");
    await user.selectOptions(
      screen.getByLabelText("ホールに追加する休憩"),
      "45",
    );
    await user.click(screen.getByRole("button", { name: "ホールに追加" }));

    expect(bodyOf(callsWith(fetchStub, "POST")[0])).toEqual({
      period_id: "period-1",
      work_date: "2026-09-01",
      member_id: "member-2",
      position_id: "pos-1",
      start_minutes: 1200,
      end_minutes: 1500,
      break_minutes: 45,
    });
    // The next person is one key away.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByLabelText("ホールに追加するスタッフ"),
      ),
    );
  });

  it("offers a short band's time when it is pressed on the timeline", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({
          requirements: [
            requirements[0],
            { ...requirements[2], required_headcount: 2 },
          ],
        }),
        ...routes().slice(1),
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await user.click(
      await screen.findByRole("button", { name: /^ホール 18:00–19:00/ }),
    );

    expect(
      (screen.getByLabelText("ホールに追加する開始時刻") as HTMLSelectElement)
        .value,
    ).toBe("1080");
    expect(document.activeElement).toBe(
      screen.getByLabelText("ホールに追加するスタッフ"),
    );
  });

  it("lets a pressed band replace a time already chosen in the form", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));
    const user = userEvent.setup();

    renderPage();
    const start = (await screen.findByLabelText(
      "ホールに追加する開始時刻",
    )) as HTMLSelectElement;
    await user.selectOptions(start, "600");
    expect(start.value).toBe("600");
    await user.click(
      screen.getByRole("button", { name: /^ホール 09:00–17:00/ }),
    );

    expect(start.value).toBe("540");
  });

  it("words a retired position's shortage without offering to fill it", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({
          requirements: [{ ...requirements[0], position_id: "pos-retired" }],
        }),
        ...routes().slice(1),
      ]),
    );

    renderPage();

    const bands = await screen.findByRole("list", { name: "人員の過不足" });
    expect(bands.textContent).toContain("不足 2");
    expect(within(bands).queryByRole("button")).toBeNull();
  });

  it("sends every field of the shift when one is edited", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/shifts/shift-2", method: "PATCH", json: data({}) },
      scheduleRoute({
        shifts: shifts.map((shift) =>
          shift.id === "shift-2" ? { ...shift, note: "鍵当番" } : shift,
        ),
      }),
      ...routes().slice(1),
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();
    const kept = {
      period_id: "period-1",
      position_id: "pos-1",
      work_date: "2026-09-02",
      note: "鍵当番",
    };

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    await row("hall@test.internal 09:00–17:00");

    // An end past midnight is picked like any other time.
    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの終了時刻"),
      "1500",
    );
    await waitFor(() => expect(scheduleReads(fetchStub)).toBe(2));
    expect(bodyOf(callsWith(fetchStub, "PATCH")[0])).toEqual({
      ...kept,
      member_id: "member-1",
      start_minutes: 540,
      end_minutes: 1500,
      break_minutes: 60,
    });

    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの休憩"),
      "45",
    );
    await waitFor(() => expect(scheduleReads(fetchStub)).toBe(3));
    expect(bodyOf(callsWith(fetchStub, "PATCH")[1])).toEqual({
      ...kept,
      member_id: "member-1",
      start_minutes: 540,
      end_minutes: 1020,
      break_minutes: 45,
    });

    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの担当スタッフ"),
      "member-2",
    );
    await waitFor(() => expect(scheduleReads(fetchStub)).toBe(4));
    expect(bodyOf(callsWith(fetchStub, "PATCH")[2])).toEqual({
      ...kept,
      member_id: "member-2",
      start_minutes: 540,
      end_minutes: 1020,
      break_minutes: 60,
    });
  });

  it("moves the end along when the start passes it", async () => {
    const fetchStub = mockFetch(
      routes([
        { url: "/api/shift/shifts/shift-2", method: "PATCH", json: data({}) },
      ]),
    );
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    await user.selectOptions(
      await screen.findByLabelText("hall@test.internalの開始時刻"),
      "1080",
    );

    // 09:00–17:00 is eight hours, and still is from 18:00.
    await waitFor(() => expect(callsWith(fetchStub, "PATCH")).toHaveLength(1));
    expect(bodyOf(callsWith(fetchStub, "PATCH")[0])).toMatchObject({
      start_minutes: 1080,
      end_minutes: 1560,
    });
  });

  it("builds a second quick edit on the first one's result", async () => {
    const { fetchStub, release } = savingFetch();
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    const end = await screen.findByLabelText("hall@test.internalの終了時刻");
    await user.selectOptions(end, "1080");
    // Sent while the first is still in flight: PATCH replaces the whole shift,
    // so a body built from the old row would undo the new end time.
    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの休憩"),
      "45",
    );

    await release();
    await release();

    const edited = await row("hall@test.internal 09:00–18:00");
    await waitFor(() => expect(edited.textContent).toContain("8.25時間"));
    expect(
      (screen.getByLabelText("hall@test.internalの休憩") as HTMLSelectElement)
        .value,
    ).toBe("45");
    // The row is updated in place, so the keyboard stays where it was.
    expect(end.isConnected).toBe(true);
  });

  it("does not undo a saved edit when the reload after it failed", async () => {
    const { fetchStub, release } = savingFetch({ read: 2 });
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    await user.selectOptions(
      await screen.findByLabelText("hall@test.internalの終了時刻"),
      "1200",
    );
    await release();
    await screen.findByRole("alert");
    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの休憩"),
      "45",
    );
    await release();

    await waitFor(() => expect(callsWith(fetchStub, "PATCH")).toHaveLength(2));
    expect(bodyOf(callsWith(fetchStub, "PATCH")[1])).toMatchObject({
      end_minutes: 1200,
      break_minutes: 45,
    });
    // The next good reload takes the stale-page message away.
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("moves a start against the end that was just saved, not the old one", async () => {
    const { fetchStub, release } = savingFetch();
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    await user.selectOptions(
      await screen.findByLabelText("hall@test.internalの終了時刻"),
      "1200",
    );
    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの開始時刻"),
      "1080",
    );

    await release();
    await release();

    expect(await row("hall@test.internal 18:00–20:00")).toBeTruthy();
  });

  it("keeps the newer choice on screen while an older one is being saved", async () => {
    const { fetchStub, release } = savingFetch();
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    const end = (await screen.findByLabelText(
      "hall@test.internalの終了時刻",
    )) as HTMLSelectElement;
    await user.selectOptions(end, "1035");
    await user.selectOptions(end, "1050");

    await release();
    await waitFor(() => expect(callsWith(fetchStub, "PATCH")).toHaveLength(2));
    // The first save is on the page by now; the second is still in flight.
    expect(end.value).toBe("1050");
    await release();
    await row("hall@test.internal 09:00–17:30");
    expect(end.value).toBe("1050");
  });

  it("keeps a refusal on screen when an edit queued behind it succeeds", async () => {
    const { fetchStub, release } = savingFetch({
      write: 1,
      message: "重複です。",
    });
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    await user.selectOptions(
      await screen.findByLabelText("hall@test.internalの終了時刻"),
      "1200",
    );
    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの休憩"),
      "45",
    );

    await release();
    await release();

    const edited = await row("hall@test.internal 09:00–17:00");
    await waitFor(() => expect(edited.textContent).toContain("7.25時間"));
    expect(screen.getByRole("alert").textContent).toBe("重複です。");
    expect(
      (
        screen.getByLabelText(
          "hall@test.internalの終了時刻",
        ) as HTMLSelectElement
      ).value,
    ).toBe("1020");

    // It is about Wednesday, so it does not follow to another day.
    await user.click(await dayButton("9/1(火)"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names the day of a refusal that arrives after moving to another", async () => {
    const { fetchStub, release } = savingFetch({
      write: 1,
      message: "重複です。",
    });
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    await user.selectOptions(
      await screen.findByLabelText("hall@test.internalの休憩"),
      "45",
    );
    await user.click(await dayButton("9/1(火)"));
    await release();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "9/2(水)：重複です。",
    );
  });

  it("leaves the next person's choice alone when the last add lands late", async () => {
    let land: () => void = () => {};
    const base = mockFetch(routes());
    const fetchStub = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return base(url, init);
      await new Promise<void>((resolve) => {
        land = resolve;
      });
      return { ok: true, status: 201, json: async () => data({}) };
    });
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    const staff = (await screen.findByLabelText(
      "ホールに追加するスタッフ",
    )) as HTMLSelectElement;
    await user.selectOptions(staff, "member-1");
    await user.click(
      screen.getByRole("button", { name: "ホールに早番で追加" }),
    );
    await user.selectOptions(staff, "member-2");
    land();

    // The add buttons come back once the reload is done.
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "ホールに早番で追加",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    );
    // The form tidies up just after that, if it is going to.
    await new Promise((resolve) => setTimeout(resolve));
    expect(staff.value).toBe("member-2");
  });

  it("keeps a band pressed in another position while an add is on its way", async () => {
    let land: () => void = () => {};
    const kitchen = { id: "pos-2", name: "キッチン", sort_order: 1 };
    const base = mockFetch([
      scheduleRoute({
        requirements: [
          ...requirements,
          {
            ...requirements[0],
            id: "req-5",
            position_id: "pos-2",
            start_minutes: 600,
            end_minutes: 840,
            required_headcount: 1,
          },
          {
            ...requirements[0],
            id: "req-6",
            position_id: "pos-2",
            start_minutes: 1020,
            end_minutes: 1320,
            required_headcount: 1,
          },
        ],
      }),
      {
        url: "/api/shift/positions",
        json: data([...positions, { ...kitchen, is_active: true }]),
      },
      ...routes().slice(1),
    ]);
    const fetchStub = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return base(url, init);
      await new Promise<void>((resolve) => {
        land = resolve;
      });
      return { ok: true, status: 201, json: async () => data({}) };
    });
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    const hall = (await screen.findByLabelText(
      "ホールに追加するスタッフ",
    )) as HTMLSelectElement;
    await user.selectOptions(hall, "member-2");
    await user.click(
      screen.getByRole("button", { name: "ホールに早番で追加" }),
    );
    await user.click(
      screen.getByRole("button", { name: /キッチン 17:00–22:00/ }),
    );
    land();

    // The added person is cleared once the add is done.
    await waitFor(() => expect(hall.value).toBe(""));
    expect(
      (screen.getByLabelText("キッチンに追加する開始時刻") as HTMLSelectElement)
        .value,
    ).toBe("1020");
    expect(document.activeElement).toBe(
      screen.getByLabelText("キッチンに追加するスタッフ"),
    );
  });

  it("keeps a band pressed in another position before an add", async () => {
    const evening = { start_minutes: 1020, end_minutes: 1320 };
    const kitchen = { ...requirements[0], position_id: "pos-2" };
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/shifts", method: "POST", json: data({}) },
        scheduleRoute({
          requirements: [
            ...requirements,
            { ...kitchen, id: "req-5" },
            { ...kitchen, id: "req-6", ...evening },
          ],
        }),
        {
          url: "/api/shift/positions",
          json: data([
            ...positions,
            { id: "pos-2", name: "キッチン", sort_order: 1, is_active: true },
          ]),
        },
        ...routes().slice(1),
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await user.click(
      await screen.findByRole("button", { name: /キッチン 17:00–22:00/ }),
    );
    const hall = screen.getByLabelText(
      "ホールに追加するスタッフ",
    ) as HTMLSelectElement;
    await user.selectOptions(hall, "member-2");
    await user.click(
      screen.getByRole("button", { name: "ホールに早番で追加" }),
    );

    await waitFor(() => expect(hall.value).toBe(""));
    expect(
      (screen.getByLabelText("キッチンに追加する開始時刻") as HTMLSelectElement)
        .value,
    ).toBe("1020");
  });

  it("keeps the rail's buttons and scroll position when a save reloads", async () => {
    const { fetchStub, release } = savingFetch();
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    const tuesday = await dayButton("9/1(火)");
    await user.click(await dayButton("9/2(水)"));
    const list = within(await rail()).getByRole("list");
    await user.selectOptions(
      await screen.findByLabelText("hall@test.internalの休憩"),
      "0",
    );
    tuesday.focus();
    list.scrollLeft = 50;
    await release();

    // Eight hours without a break: the reload changed what the rail says.
    await waitFor(async () =>
      expect((await dayButton("9/2(水)")).textContent).toContain("確認 1"),
    );
    expect(document.activeElement).toBe(tuesday);
    expect(list.scrollLeft).toBe(50);
  });

  it("saves only where the arrow keys stop, not each value passed", async () => {
    const { fetchStub, release } = savingFetch();
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    const end = (await screen.findByLabelText(
      "hall@test.internalの終了時刻",
    )) as HTMLSelectElement;
    end.focus();
    // What a browser does for each arrow press on a closed select.
    for (const value of ["1035", "1050", "1065"]) {
      fireEvent.keyDown(end, { key: "ArrowDown" });
      fireEvent.change(end, { target: { value } });
    }
    expect(callsWith(fetchStub, "PATCH")).toHaveLength(0);
    end.blur();
    await release();

    await row("hall@test.internal 09:00–17:45");
    expect(callsWith(fetchStub, "PATCH")).toHaveLength(1);
    expect(end.value).toBe("1065");
  });

  it("says a warning once on a row even when both shifts of a day have it", async () => {
    const long = { ...shifts[0], end_minutes: 960, break_minutes: 0 };
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({
          shifts: [
            long,
            {
              ...long,
              id: "shift-9",
              start_minutes: 960,
              end_minutes: 1380,
            },
          ],
        }),
        ...routes().slice(1),
      ]),
    );

    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/1(火)"));

    const text = (await row("hall@test.internal 09:00–16:00")).textContent;
    expect(text?.split("休憩不足")).toHaveLength(2);
  });

  it("puts the row back and says why when an edit is refused", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch(
        routes([
          {
            url: "/api/shift/shifts/shift-2",
            method: "PATCH",
            ok: false,
            status: 409,
            json: {
              error: {
                code: "CONFLICT",
                message:
                  "このスタッフはこの時間帯にすでにシフトが入っています。",
              },
            },
          },
        ]),
      ),
    );
    const user = userEvent.setup();

    renderPage();
    await user.click(await dayButton("9/2(水)"));
    const staff = (await screen.findByLabelText(
      "hall@test.internalの担当スタッフ",
    )) as HTMLSelectElement;
    await user.selectOptions(staff, "member-2");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "このスタッフはこの時間帯にすでにシフトが入っています。",
    );
    expect(staff.value).toBe("member-1");
  });

  it("keeps shifts without a current position in a group of their own", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/shifts/shift-1", method: "PATCH", json: data({}) },
      scheduleRoute({
        shifts: [
          { ...shifts[0], position_id: "pos-retired" },
          {
            ...shifts[0],
            id: "shift-9",
            member_id: "member-2",
            position_id: null,
          },
        ],
      }),
      ...routes().slice(1),
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();

    const group = await screen.findByRole("region", {
      name: "その他のポジション",
    });
    expect(
      within(group)
        .getAllByRole("listitem")
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual([
      "hall@test.internal 09:00–19:00",
      "kitchen@test.internal 09:00–19:00",
    ]);
    // Editing one does not quietly drop the position it still refers to.
    await user.selectOptions(
      screen.getByLabelText("hall@test.internalの休憩"),
      "60",
    );
    await waitFor(() => expect(callsWith(fetchStub, "PATCH")).toHaveLength(1));
    expect(bodyOf(callsWith(fetchStub, "PATCH")[0]).position_id).toBe(
      "pos-retired",
    );
  });

  it("can add without a position in a store that has defined none", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/shifts", method: "POST", json: data({}) },
      { url: "/api/shift/positions", json: data([]) },
      scheduleRoute({ shifts: [], requirements: [] }),
      ...routes().slice(1),
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.selectOptions(
      await screen.findByLabelText("シフトに追加するスタッフ"),
      "member-1",
    );
    await user.click(
      screen.getByRole("button", { name: "シフトに早番で追加" }),
    );

    expect(bodyOf(callsWith(fetchStub, "POST")[0]).position_id).toBeNull();
  });

  it("shows the API's reason when a shift clashes with one already there", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch(
        routes([
          {
            url: "/api/shift/shifts",
            method: "POST",
            ok: false,
            status: 409,
            json: {
              error: {
                code: "CONFLICT",
                message:
                  "このスタッフはこの時間帯にすでにシフトが入っています。",
              },
            },
          },
        ]),
      ),
    );
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");

    await user.selectOptions(
      screen.getAllByLabelText(
        "ホールに追加するスタッフ",
      )[0] as HTMLSelectElement,
      "member-1",
    );
    await user.click(
      screen.getByRole("button", { name: "ホールに早番で追加" }),
    );

    expect(
      await screen.findByText(
        "このスタッフはこの時間帯にすでにシフトが入っています。",
      ),
    ).toBeTruthy();
  });

  it("deletes a shift only after the confirmation is accepted", async () => {
    const fetchStub = mockFetch(
      routes([
        { url: "/api/shift/shifts/shift-1", method: "DELETE", json: data({}) },
      ]),
    );
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");

    await user.click(
      screen.getByRole("button", {
        name: "9/1(火)のhall@test.internalのシフトを削除",
      }),
    );
    // Opening the dialog is not the delete.
    expect(
      fetchStub.mock.calls.some(
        (c) => (c[1] as RequestInit | undefined)?.method === "DELETE",
      ),
    ).toBe(false);

    await user.click(await screen.findByRole("button", { name: "削除する" }));

    const call = fetchStub.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "DELETE",
    ) as [string, RequestInit];
    expect(String(call[0])).toContain("/api/shift/shifts/shift-1");
    expect(scheduleReads(fetchStub)).toBe(2);
    // The button that opened the dialog went with its row.
    const heading = await dayHeading("9/1(火)");
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("publishes the period and says so", async () => {
    const fetchStub = mockFetch(
      routes([
        {
          url: "/api/shift/periods/period-1/publish",
          method: "POST",
          json: data({}),
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(await screen.findByRole("button", { name: "公開する" }));
    // Opening the dialog publishes nothing; it says what is still short.
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("不足が1人分");
    expect(callsWith(fetchStub, "POST")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "公開する" }));

    const call = fetchStub.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "POST",
    ) as [string, RequestInit];
    expect(String(call[0])).toContain("/api/shift/periods/period-1/publish");
    expect(await screen.findByText(/公開しました/)).toBeTruthy();
    expect(scheduleReads(fetchStub)).toBe(2);
    // The publish button is gone; the keyboard goes to the day instead.
    const heading = await dayHeading("9/1(火)");
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("closes submissions from a collecting period", async () => {
    const fetchStub = mockFetch([
      {
        url: "/api/shift/periods/period-1/close-submissions",
        method: "POST",
        json: data({}),
      },
      scheduleRoute({ period: { ...period, status: "collecting" } }),
      { url: "/api/shift/members", json: data(members) },
      { url: "/api/shift/positions", json: data(positions) },
      { url: "/api/shift/templates/patterns", json: data(patterns) },
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "希望を締め切る" }),
    );
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toContain("未提出のスタッフが1名います");
    expect(callsWith(fetchStub, "POST")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "締め切る" }));

    const call = fetchStub.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "POST",
    ) as [string, RequestInit];
    expect(String(call[0])).toContain(
      "/api/shift/periods/period-1/close-submissions",
    );
    expect(await screen.findByText(/締め切りました/)).toBeTruthy();
  });

  it("exports the schedule as CSV with worked minutes per row", async () => {
    // member-1 has a display name, member-2 falls back to the email.
    vi.stubGlobal(
      "fetch",
      mockFetch(
        routes([
          {
            url: "/api/shift/members",
            json: data([
              { ...members[0], display_name: "山田" },
              { ...members[1], display_name: null },
            ]),
          },
        ]),
      ),
    );
    const blobs: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return "blob:mock";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    // happy-dom would navigate on the download link's click; capture the
    // link instead, so the filename it carries can be asserted.
    let downloadName = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadName = this.download;
    });
    const user = userEvent.setup();

    renderPage();
    await dayHeading("9/1(火)");
    await user.click(screen.getByRole("button", { name: "CSV出力" }));

    const rows = (await (blobs[0] as Blob).text()).split("\r\n");
    expect(rows[0]).toContain(
      "日付,スタッフ,メールアドレス,ポジション,開始,終了,休憩(分),実働(分)",
    );
    // Every shift in the period and nothing else: header plus three rows.
    expect(rows).toHaveLength(4);
    expect(rows[1]).toBe(
      "2026-09-01,山田,hall@test.internal,ホール,09:00,19:00,0,600",
    );
    // The break is subtracted here too, so this row is not a copy of the first.
    expect(rows[3]).toBe(
      "2026-09-02,kitchen@test.internal,kitchen@test.internal,ホール,09:00,17:00,60,420",
    );
    expect(downloadName).toBe("shifts-2026-09-01_2026-09-02.csv");
  });

  it("offers closing submissions instead of publishing while still collecting", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        scheduleRoute({ period: { ...period, status: "collecting" } }),
        { url: "/api/shift/members", json: data(members) },
        { url: "/api/shift/positions", json: data(positions) },
        { url: "/api/shift/templates/patterns", json: data(patterns) },
      ]),
    );

    renderPage();

    expect(
      await screen.findByRole("button", { name: "希望を締め切る" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "公開する" })).toBeNull();
  });
});

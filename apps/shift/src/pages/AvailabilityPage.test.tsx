import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreContext } from "../layouts/ShiftGuard";
import { data, mockFetch } from "../test-helpers";
import AvailabilityPage from "./AvailabilityPage";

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
  email: "staff@test.internal",
  role: "staff" as const,
};

// A two-day period keeps the rendered list small enough to assert on.
const period = {
  id: "period-1",
  start_date: "2026-09-01",
  end_date: "2026-09-02",
  status: "collecting" as const,
  submission_deadline: Date.UTC(2026, 7, 25, 15), // the end of 8/25 JST
  published_at: null,
};

const submission = (
  entries: unknown[],
  overrides: Record<string, unknown> = {},
) =>
  data({
    id: "submission-1",
    member_id: "member-1",
    status: "draft",
    submitted_at: null,
    note: null,
    entries,
    ...overrides,
  });

const submitted = {
  status: "submitted",
  submitted_at: Date.UTC(2026, 7, 20, 9, 5), // 8/20 18:05 JST
};

/** Routes for the two-day period, with what is stored and what a PUT returns. */
const routes = (stored = submission([]), saved = submission([])) => [
  { url: "/api/shift/periods/period-1", json: data(period) },
  { url: "/api/shift/availability/period-1/me", json: stored },
  {
    url: "/api/shift/availability/period-1/me",
    method: "PUT",
    json: saved,
  },
];

/** One day's choice button, by the order of the days. */
const choose = (name: string, day: number) =>
  screen.getAllByRole("button", { name })[day] as HTMLButtonElement;

const renderPage = () =>
  render(() => (
    <StoreContext.Provider value={store}>
      <AvailabilityPage />
    </StoreContext.Provider>
  ));

afterEach(() => vi.restoreAllMocks());

describe("AvailabilityPage", () => {
  it("renders one row per day of the period", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods/period-1", json: data(period) },
        { url: "/api/shift/availability/period-1/me", json: submission([]) },
      ]),
    );

    renderPage();

    expect(
      await screen.findByRole("group", { name: "9/1(火)の希望" }),
    ).toBeTruthy();
    expect(screen.getByRole("group", { name: "9/2(水)の希望" })).toBeTruthy();
    // Exactly two rows: one choice group per day, no duplicates.
    expect(screen.getAllByRole("button", { name: "休み" })).toHaveLength(2);
  });

  it("prefills from the saved submission", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods/period-1", json: data(period) },
        {
          url: "/api/shift/availability/period-1/me",
          json: submission([
            {
              id: "entry-1",
              work_date: "2026-09-01",
              kind: "available",
              start_minutes: 600,
              end_minutes: 1140,
            },
            {
              id: "entry-2",
              work_date: "2026-09-02",
              kind: "day_off",
              start_minutes: null,
              end_minutes: null,
            },
          ]),
        },
      ]),
    );

    renderPage();

    const startTime = await screen.findByLabelText("9/1(火)の開始時刻");
    expect((startTime as HTMLInputElement).value).toBe("10:00");
    expect(
      (screen.getByLabelText("9/1(火)の終了時刻") as HTMLInputElement).value,
    ).toBe("19:00");

    // The day-off row is the pressed choice, and carries no time inputs.
    const dayOffButtons = screen.getAllByRole("button", { name: "休み" });
    expect(dayOffButtons[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("9/2(水)の開始時刻")).toBeNull();
  });

  it("sends submit: false for a draft and true for a submission", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/periods/period-1", json: data(period) },
      { url: "/api/shift/availability/period-1/me", json: submission([]) },
      {
        url: "/api/shift/availability/period-1/me",
        method: "PUT",
        json: submission([]),
      },
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });

    // Mark the first day as a day off so the request carries an entry.
    await user.click(
      screen.getAllByRole("button", { name: "休み" })[0] as Element,
    );
    await user.click(screen.getByRole("button", { name: "下書き保存" }));

    const draftCall = fetchStub.mock.calls.at(-1) as [string, RequestInit];
    expect(String(draftCall[0])).toContain(
      "/api/shift/availability/period-1/me",
    );
    expect(draftCall[1].method).toBe("PUT");
    const draftBody = JSON.parse(String(draftCall[1].body));
    expect(draftBody.submit).toBe(false);
    expect(draftBody.entries).toEqual([
      { work_date: "2026-09-01", kind: "day_off" },
    ]);
    expect(await screen.findByText("下書きを保存しました。")).toBeTruthy();
    // It speaks of what was saved, so the next change takes it away.
    await user.click(choose("勤務可", 1));
    expect(screen.queryByText("下書きを保存しました。")).toBeNull();

    await user.click(screen.getByRole("button", { name: "提出する" }));
    const submitCall = fetchStub.mock.calls.at(-1) as [string, RequestInit];
    expect(JSON.parse(String(submitCall[1].body)).submit).toBe(true);
  });

  it("will not submit with every day left 未定, but still saves a draft", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods/period-1", json: data(period) },
        { url: "/api/shift/availability/period-1/me", json: submission([]) },
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });

    const submit = () =>
      screen.getByRole("button", { name: "提出する" }) as HTMLButtonElement;
    expect(submit().disabled).toBe(true);
    expect(
      (screen.getByRole("button", { name: "下書き保存" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    await user.click(
      screen.getAllByRole("button", { name: "休み" })[0] as Element,
    );
    expect(submit().disabled).toBe(false);
  });

  it("sends the chosen band for an available day", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/periods/period-1", json: data(period) },
      { url: "/api/shift/availability/period-1/me", json: submission([]) },
      {
        url: "/api/shift/availability/period-1/me",
        method: "PUT",
        json: submission([]),
      },
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });

    await user.click(
      screen.getAllByRole("button", { name: "勤務可" })[0] as Element,
    );
    await user.click(screen.getByRole("button", { name: "提出する" }));

    const call = fetchStub.mock.calls.at(-1) as [string, RequestInit];
    expect(String(call[0])).toContain("/api/shift/availability/period-1/me");
    expect(call[1].method).toBe("PUT");
    expect(JSON.parse(String(call[1].body)).entries).toEqual([
      {
        work_date: "2026-09-01",
        kind: "available",
        start_minutes: 540,
        end_minutes: 1020,
      },
    ]);
  });

  it("sends the times the member actually typed, not the defaults", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/periods/period-1", json: data(period) },
      { url: "/api/shift/availability/period-1/me", json: submission([]) },
      {
        url: "/api/shift/availability/period-1/me",
        method: "PUT",
        json: submission([]),
      },
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });
    await user.click(
      screen.getAllByRole("button", { name: "勤務可" })[0] as Element,
    );

    fireEvent.input(screen.getByLabelText("9/1(火)の開始時刻"), {
      target: { value: "10:30" },
    });
    fireEvent.input(screen.getByLabelText("9/1(火)の終了時刻"), {
      target: { value: "19:45" },
    });
    await user.click(screen.getByRole("button", { name: "提出する" }));

    const call = fetchStub.mock.calls.at(-1) as [string, RequestInit];
    expect(JSON.parse(String(call[1].body)).entries).toEqual([
      {
        work_date: "2026-09-01",
        kind: "available",
        start_minutes: 630,
        end_minutes: 1185,
      },
    ]);
  });

  it("keeps focus in the time input while it is being edited", async () => {
    // Replacing the whole day object would make <For> rebuild the row, which
    // drops focus mid-entry — the reason the rows live in a store.
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods/period-1", json: data(period) },
        { url: "/api/shift/availability/period-1/me", json: submission([]) },
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });
    await user.click(
      screen.getAllByRole("button", { name: "勤務可" })[0] as Element,
    );

    const start = screen.getByLabelText("9/1(火)の開始時刻");
    start.focus();
    fireEvent.input(start, { target: { value: "10:30" } });

    // The edit landed *and* the row survived it: without the value check
    // this would pass hardest when onInput is missing entirely.
    expect((start as HTMLInputElement).value).toBe("10:30");
    expect(screen.getByLabelText("9/1(火)の開始時刻")).toBe(start);
    expect(document.activeElement).toBe(start);
  });

  it("re-submits an overnight band unchanged instead of wrapping it past midnight", async () => {
    // 25:00 has no <input type="time"> representation; rendering it there
    // would read back as 01:00 and the resubmit would be rejected by the API.
    const fetchStub = mockFetch([
      { url: "/api/shift/periods/period-1", json: data(period) },
      {
        url: "/api/shift/availability/period-1/me",
        json: submission([
          {
            id: "entry-1",
            work_date: "2026-09-01",
            kind: "available",
            start_minutes: 1260,
            end_minutes: 1500,
          },
        ]),
      },
      {
        url: "/api/shift/availability/period-1/me",
        method: "PUT",
        json: submission([]),
      },
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();

    expect(await screen.findByText("21:00–25:00")).toBeTruthy();
    expect(screen.queryByLabelText("9/1(火)の開始時刻")).toBeNull();

    await user.click(screen.getByRole("button", { name: "提出する" }));

    const call = fetchStub.mock.calls.at(-1) as [string, RequestInit];
    expect(JSON.parse(String(call[1].body)).entries).toEqual([
      {
        work_date: "2026-09-01",
        kind: "available",
        start_minutes: 1260,
        end_minutes: 1500,
      },
    ]);
  });

  it("blocks saving while a day does not end after it starts, and unblocks on a fix", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods/period-1", json: data(period) },
        { url: "/api/shift/availability/period-1/me", json: submission([]) },
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });
    await user.click(
      screen.getAllByRole("button", { name: "勤務可" })[0] as Element,
    );

    const end = screen.getByLabelText("9/1(火)の終了時刻");
    const submit = () =>
      screen.getByRole("button", { name: "提出する" }) as HTMLButtonElement;

    // The boundary: an end equal to the start is zero minutes, not a shift.
    fireEvent.input(end, { target: { value: "09:00" } });
    expect(screen.getByText("終了は開始より後にしてください")).toBeTruthy();
    expect(submit().disabled).toBe(true);

    fireEvent.input(end, { target: { value: "08:00" } });
    expect(submit().disabled).toBe(true);

    // Correcting it clears the block, so the message cannot be a constant.
    fireEvent.input(end, { target: { value: "18:00" } });
    expect(screen.queryByText("終了は開始より後にしてください")).toBeNull();
    expect(submit().disabled).toBe(false);
  });

  it("lets an overnight band be re-entered as an ordinary one", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/periods/period-1", json: data(period) },
      {
        url: "/api/shift/availability/period-1/me",
        json: submission([
          {
            id: "entry-1",
            work_date: "2026-09-01",
            kind: "available",
            start_minutes: 1260,
            end_minutes: 1500,
          },
        ]),
      },
      {
        url: "/api/shift/availability/period-1/me",
        method: "PUT",
        json: submission([]),
      },
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await screen.findByText("21:00–25:00");

    // The button is the only way out of the read-only overnight display.
    await user.click(screen.getByRole("button", { name: "入力し直す" }));
    expect(screen.getByLabelText("9/1(火)の開始時刻")).toBeTruthy();
    expect(screen.queryByText("21:00–25:00")).toBeNull();

    await user.click(screen.getByRole("button", { name: "提出する" }));
    const call = fetchStub.mock.calls.at(-1) as [string, RequestInit];
    expect(JSON.parse(String(call[1].body)).entries).toEqual([
      {
        work_date: "2026-09-01",
        kind: "available",
        start_minutes: 540,
        end_minutes: 1020,
      },
    ]);
  });

  it("shows only the first band of a day the API returned twice", async () => {
    // The schema allows several bands per (submission, work_date); this form
    // deliberately offers one, and a re-save drops the rest. Nothing in v1
    // writes a second band, so this pins the limitation rather than hides it.
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods/period-1", json: data(period) },
        {
          url: "/api/shift/availability/period-1/me",
          json: submission([
            {
              id: "entry-1",
              work_date: "2026-09-01",
              kind: "available",
              start_minutes: 600,
              end_minutes: 780,
            },
            {
              id: "entry-2",
              work_date: "2026-09-01",
              kind: "available",
              start_minutes: 1080,
              end_minutes: 1320,
            },
          ]),
        },
      ]),
    );

    renderPage();

    const start = await screen.findByLabelText("9/1(火)の開始時刻");
    expect((start as HTMLInputElement).value).toBe("10:00");
    // One band, not two: the second entry for 9/1 has no row of its own.
    expect(screen.getAllByLabelText(/の開始時刻$/)).toHaveLength(1);
  });

  it("copies the previous period onto matching weekdays without saving", async () => {
    const fetchStub = mockFetch([
      { url: "/api/shift/periods/period-1", json: data(period) },
      {
        url: "/api/shift/periods",
        json: data([
          period,
          {
            ...period,
            id: "period-0",
            start_date: "2026-08-16",
            end_date: "2026-08-31",
          },
        ]),
      },
      { url: "/api/shift/availability/period-1/me", json: submission([]) },
      {
        url: "/api/shift/availability/period-0/me",
        json: submission([
          // 2026-08-25 is a Tuesday, like 2026-09-01; 08-26 a Wednesday.
          {
            id: "old-1",
            work_date: "2026-08-25",
            kind: "available",
            start_minutes: 660,
            end_minutes: 1200,
          },
          {
            id: "old-2",
            work_date: "2026-08-26",
            kind: "day_off",
            start_minutes: null,
            end_minutes: null,
          },
        ]),
      },
      {
        url: "/api/shift/availability/period-1/me",
        method: "PUT",
        json: submission([]),
      },
    ]);
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });
    await user.click(
      screen.getByRole("button", { name: "前の期間からコピー" }),
    );

    expect(
      ((await screen.findByLabelText("9/1(火)の開始時刻")) as HTMLInputElement)
        .value,
    ).toBe("11:00");
    expect(
      screen
        .getAllByRole("button", { name: "休み" })[1]
        ?.getAttribute("aria-pressed"),
    ).toBe("true");

    expect(screen.getAllByText("コピー（未保存）")).toHaveLength(2);

    // Copying prefills the form only — the member still has to save.
    expect(
      fetchStub.mock.calls.some(
        (call) => (call[1] as RequestInit | undefined)?.method === "PUT",
      ),
    ).toBe(false);

    await user.click(screen.getByRole("button", { name: "提出する" }));
    const call = fetchStub.mock.calls.at(-1) as [string, RequestInit];
    expect(JSON.parse(String(call[1].body)).entries).toEqual([
      {
        work_date: "2026-09-01",
        kind: "available",
        start_minutes: 660,
        end_minutes: 1200,
      },
      { work_date: "2026-09-02", kind: "day_off" },
    ]);
  });

  it("clears the copied marks once the copy is saved", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/periods",
          json: data([
            period,
            { ...period, id: "period-0", start_date: "2026-08-16" },
          ]),
        },
        {
          url: "/api/shift/availability/period-0/me",
          // Tuesday only: Wednesday is not the copy's doing.
          json: submission([
            {
              id: "old-1",
              work_date: "2026-08-25",
              kind: "day_off",
              start_minutes: null,
              end_minutes: null,
            },
          ]),
        },
        ...routes(),
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "前の期間からコピー" }),
    );
    expect(await screen.findAllByText("コピー（未保存）")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "下書き保存" }));
    await screen.findByText("下書きを保存しました。");
    expect(screen.queryByText("コピー（未保存）")).toBeNull();
  });

  it("drops a copied mark once the member changes that day", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/periods",
          json: data([
            period,
            { ...period, id: "period-0", start_date: "2026-08-16" },
          ]),
        },
        {
          url: "/api/shift/availability/period-0/me",
          json: submission([
            {
              id: "old-1",
              work_date: "2026-08-25",
              kind: "day_off",
              start_minutes: null,
              end_minutes: null,
            },
          ]),
        },
        ...routes(),
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "前の期間からコピー" }),
    );
    await screen.findByText("コピー（未保存）");

    await user.click(choose("勤務可", 0));
    expect(screen.queryByText("コピー（未保存）")).toBeNull();
  });

  it("takes no changes while a save is on its way", async () => {
    // What comes back is described from the form: a day changed in between
    // would be reported as submitted without ever having been sent.
    let respond: () => void = () => {};
    const base = mockFetch(
      routes(
        submission([
          {
            id: "entry-1",
            work_date: "2026-09-01",
            kind: "available",
            start_minutes: 1260,
            end_minutes: 1500,
          },
        ]),
        submission([], submitted),
      ),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          await new Promise<void>((resolve) => {
            respond = resolve;
          });
        }
        return base(url, init);
      }),
    );
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });
    await user.click(screen.getByRole("button", { name: "提出する" }));
    await user.click(choose("休み", 1));
    await user.click(screen.getByRole("button", { name: "入力し直す" }));
    respond();

    await screen.findByRole("heading", { name: "希望を提出しました" });
    expect(screen.getByRole("list", { name: "提出した内容" }).textContent).toBe(
      "勤務可1日休み0日未定1日",
    );
    await user.click(screen.getByRole("button", { name: "内容を修正する" }));
    expect(screen.getByText("21:00–25:00")).toBeTruthy();
  });

  it("waits for a copy to land before it can be saved", async () => {
    let respond: () => void = () => {};
    const base = mockFetch([
      {
        url: "/api/shift/periods",
        json: data([
          period,
          { ...period, id: "period-0", start_date: "2026-08-16" },
        ]),
      },
      { url: "/api/shift/availability/period-0/me", json: submission([]) },
      ...routes(),
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/period-0/me")) {
          await new Promise<void>((resolve) => {
            respond = resolve;
          });
        }
        return base(url, init);
      }),
    );
    const user = userEvent.setup();

    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "前の期間からコピー" }),
    );
    const draft = screen.getByRole("button", {
      name: "下書き保存",
    }) as HTMLButtonElement;
    expect(draft.disabled).toBe(true);

    respond();
    await waitFor(() => expect(draft.disabled).toBe(false));
  });

  it("counts the days filled in as they are chosen", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));
    const user = userEvent.setup();

    renderPage();
    expect((await screen.findByText(/^入力済み/)).textContent).toBe(
      "入力済み 0 / 2日",
    );
    expect(screen.getByText("未定 2日")).toBeTruthy();

    await user.click(choose("勤務可", 0));
    expect(screen.getByText(/^入力済み/).textContent).toBe("入力済み 1 / 2日");
    expect(screen.getByText("未定 1日")).toBeTruthy();

    await user.click(choose("休み", 1));
    expect(screen.getByText(/^入力済み/).textContent).toBe("入力済み 2 / 2日");
  });

  it("says why it cannot be submitted while every day is 未定", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });

    const submit = screen.getByRole("button", { name: "提出する" });
    const reason = document.getElementById(
      submit.getAttribute("aria-describedby") ?? "",
    );
    expect(reason?.textContent).toContain("すべての日が未定");

    await user.click(choose("休み", 0));
    expect(screen.queryByText(/すべての日が未定/)).toBeNull();
  });

  it("confirms a submission with its time and counts, and leads back to editing", async () => {
    const fetchStub = mockFetch(
      routes(submission([]), submission([], submitted)),
    );
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await screen.findByRole("group", { name: "9/1(火)の希望" });
    await user.click(choose("勤務可", 0));
    await user.click(screen.getByRole("button", { name: "提出する" }));

    const heading = await screen.findByRole("heading", {
      name: "希望を提出しました",
    });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText("8/20(木) 18:05")).toBeTruthy();
    expect(screen.getByRole("list", { name: "提出した内容" }).textContent).toBe(
      "勤務可1日休み0日未定1日",
    );
    // The response already says it all.
    expect(
      (fetchStub.mock.calls.at(-1)?.[1] as RequestInit | undefined)?.method,
    ).toBe("PUT");

    await user.click(screen.getByRole("button", { name: "内容を修正する" }));
    expect(choose("勤務可", 0).getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.queryByRole("heading", { name: "希望を提出しました" }),
    ).toBeNull();
    expect(screen.getByText("提出済み")).toBeTruthy();
    expect(screen.getByText(/下書き保存すると.*取り消され/)).toBeTruthy();
  });

  it("warns that a draft save withdraws an earlier submission", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch(
        routes(
          submission(
            [
              {
                id: "entry-1",
                work_date: "2026-09-01",
                kind: "day_off",
                start_minutes: null,
                end_minutes: null,
              },
            ],
            submitted,
          ),
        ),
      ),
    );
    const user = userEvent.setup();

    renderPage();
    expect(await screen.findByText("提出済み")).toBeTruthy();
    expect(screen.getByText(/下書き保存すると.*取り消され/)).toBeTruthy();

    // Withdrawn by the save, so there is nothing left to warn about.
    await user.click(screen.getByRole("button", { name: "下書き保存" }));
    expect(await screen.findByText("下書き")).toBeTruthy();
    expect(screen.queryByText("提出済み")).toBeNull();
    expect(screen.queryByText(/下書き保存すると/)).toBeNull();
    // Said where the button was pressed, too.
    expect(screen.getByRole("status").textContent).toBe(
      "下書きを保存しました。提出は取り消されました。",
    );
  });

  it("does not offer an empty form over answers that failed to load", async () => {
    // Saving replaces the whole submission, so that form would erase it.
    vi.stubGlobal(
      "fetch",
      mockFetch([{ url: "/api/shift/periods/period-1", json: data(period) }]),
    );

    renderPage();

    expect((await screen.findByRole("alert")).textContent).toBe("no route");
    expect(screen.queryByRole("button", { name: "下書き保存" })).toBeNull();
  });

  it("shows the last day the member can submit", async () => {
    vi.stubGlobal("fetch", mockFetch(routes()));

    renderPage();

    expect(await screen.findByText(/^締切/)).toHaveProperty(
      "textContent",
      "締切 8/25(火)",
    );
  });

  it("offers no copy button when there is no earlier period", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        { url: "/api/shift/periods/period-1", json: data(period) },
        { url: "/api/shift/periods", json: data([period]) },
        { url: "/api/shift/availability/period-1/me", json: submission([]) },
      ]),
    );

    renderPage();

    await screen.findByRole("group", { name: "9/1(火)の希望" });
    expect(
      screen.queryByRole("button", { name: "前の期間からコピー" }),
    ).toBeNull();
  });

  it("is read-only once submissions are closed", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/periods/period-1",
          json: data({ ...period, status: "building" }),
        },
        {
          url: "/api/shift/periods",
          json: data([
            period,
            { ...period, id: "period-0", start_date: "2026-08-16" },
          ]),
        },
        {
          url: "/api/shift/availability/period-1/me",
          json: submission([
            {
              id: "entry-1",
              work_date: "2026-09-01",
              kind: "available",
              start_minutes: 600,
              end_minutes: 1140,
            },
          ]),
        },
      ]),
    );

    renderPage();

    expect(await screen.findByText(/締め切られています/)).toBeTruthy();
    // Wait for the day rows themselves: the closed notice renders before the
    // list is loaded, so asserting on the buttons any earlier proves nothing.
    await screen.findByRole("group", { name: "9/1(火)の希望" });
    expect(screen.queryByRole("button", { name: "提出する" })).toBeNull();
    expect(screen.queryByRole("button", { name: "下書き保存" })).toBeNull();
    expect(
      (screen.getAllByRole("button", { name: "休み" })[0] as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByLabelText("9/1(火)の開始時刻") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      screen.queryByRole("button", { name: "前の期間からコピー" }),
    ).toBeNull();
    // A draft that was never handed in did not reach the manager.
    expect(screen.getByText("未提出")).toBeTruthy();
  });
});

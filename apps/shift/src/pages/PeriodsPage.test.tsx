import { fireEvent, render, screen, within } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreContext } from "../layouts/ShiftGuard";
import { data, type MockRoute, mockFetch } from "../test-helpers";
import PeriodsPage from "./PeriodsPage";

vi.mock("@solidjs/router", () => ({
  useNavigate: () => vi.fn(),
  A: (props: { href: string; "aria-label"?: string; children: unknown }) => (
    <a href={props.href} aria-label={props["aria-label"]}>
      {props.children as string}
    </a>
  ),
}));

const store = {
  id: "store-1",
  name: "テスト店舗",
  email: "owner@test.internal",
  role: "owner" as const,
};

const renderPage = () =>
  render(() => (
    <StoreContext.Provider value={store}>
      <PeriodsPage />
    </StoreContext.Provider>
  ));

/** Both date inputs default relative to today, so tests set them explicitly. */
const setDates = async (cover: string, deadline: string) => {
  fireEvent.input(await screen.findByLabelText("期間に含まれる日"), {
    target: { value: cover },
  });
  fireEvent.input(screen.getByLabelText("希望提出の締切"), {
    target: { value: deadline },
  });
};

const postBody = (stub: ReturnType<typeof mockFetch>) => {
  const call = stub.mock.calls.find(
    (c) => (c[1] as RequestInit | undefined)?.method === "POST",
  ) as [string, RequestInit] | undefined;
  return call ? JSON.parse(String(call[1].body)) : undefined;
};

const createRoutes = (extra: MockRoute[] = []): MockRoute[] => [
  ...extra,
  { url: "/api/shift/periods", method: "POST", json: data({}) },
  { url: "/api/shift/periods", json: data([]) },
];

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("PeriodsPage", () => {
  it("starts the form on the next half-month, not the one under way", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 2026-09-20 12:00 JST: inside 9/16–9/30.
    vi.setSystemTime(new Date("2026-09-20T03:00:00Z"));
    vi.stubGlobal("fetch", mockFetch(createRoutes()));

    renderPage();

    expect(
      await screen.findByText("10/1(木)〜10/15(木) の半月分を作成します。"),
    ).toBeTruthy();
  });

  it("derives the first half of a month from a date inside it", async () => {
    const fetchStub = mockFetch(createRoutes());
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await setDates("2026-09-05", "2026-08-25");
    await user.click(screen.getByRole("button", { name: "作成する" }));

    expect(postBody(fetchStub)).toMatchObject({
      start_date: "2026-09-01",
      end_date: "2026-09-15",
    });
  });

  it("derives the second half, ending on the real last day of the month", async () => {
    // February in a leap year is the only case that exercises the
    // last-day-of-month computation rather than a fixed 30 or 31.
    const fetchStub = mockFetch(createRoutes());
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await setDates("2024-02-20", "2024-02-10");
    await user.click(screen.getByRole("button", { name: "作成する" }));

    expect(postBody(fetchStub)).toMatchObject({
      start_date: "2024-02-16",
      end_date: "2024-02-29",
    });
  });

  it("sends the deadline as the end of the chosen JST day", async () => {
    // The end, not the start: a deadline of "the 10th" means the 10th is
    // still usable. The difference is invisible in the UI.
    const fetchStub = mockFetch(createRoutes());
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    await setDates("2026-09-20", "2026-09-10");
    await user.click(screen.getByRole("button", { name: "作成する" }));

    const endOfDayJst = Date.UTC(2026, 8, 11) - 9 * 60 * 60 * 1000;
    expect(postBody(fetchStub).submission_deadline).toBe(endOfDayJst);
    expect(postBody(fetchStub).submission_deadline).not.toBe(
      Date.UTC(2026, 8, 10) - 9 * 60 * 60 * 1000,
    );
  });

  it("previews exactly the range it will create", async () => {
    vi.stubGlobal("fetch", mockFetch(createRoutes()));

    renderPage();
    await setDates("2026-09-20", "2026-09-10");

    expect(
      screen.getByText("9/16(水)〜9/30(水) の半月分を作成します。"),
    ).toBeTruthy();
  });

  it("reloads the list after creating, and links each period to its builder", async () => {
    const created = {
      id: "period-9",
      start_date: "2026-09-16",
      end_date: "2026-09-30",
      status: "collecting" as const,
      submission_deadline: Date.UTC(2026, 8, 10, 15), // the end of 9/10 JST
      published_at: null,
    };
    let listCalls = 0;
    const fetchStub = vi
      .fn()
      .mockImplementation((_url: string, init?: RequestInit) => {
        if ((init?.method ?? "GET") === "POST") {
          return Promise.resolve({
            ok: true,
            status: 201,
            json: async () => ({ data: created }),
          });
        }
        listCalls += 1;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: listCalls === 1 ? [] : [created] }),
        });
      });
    vi.stubGlobal("fetch", fetchStub);
    const user = userEvent.setup();

    renderPage();
    expect(await screen.findByText("まだ期間がありません。")).toBeTruthy();

    await setDates("2026-09-20", "2026-09-10");
    await user.click(screen.getByRole("button", { name: "作成する" }));

    const link = await screen.findByRole("link", {
      name: /9\/16\(水\)/,
    });
    expect(link.getAttribute("href")).toBe("/periods/period-9");
    expect(screen.getByText("希望受付中")).toBeTruthy();
    expect(listCalls).toBe(2);
    // On a phone the list is above the form, so the form says it worked.
    expect(screen.getByRole("status").textContent).toBe(
      "9/16(水)〜9/30(水) を作成しました。",
    );
  });

  it("lists each period with its status and the last day to submit", async () => {
    const listed = (id: string, status: string, start_date: string) => ({
      id,
      start_date,
      end_date: "2026-09-30",
      status,
      submission_deadline: Date.UTC(2026, 8, 10, 15), // the end of 9/10 JST
      published_at: null,
    });
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/periods",
          json: data([
            listed("period-2", "building", "2026-09-16"),
            listed("period-1", "published", "2026-09-01"),
          ]),
        },
      ]),
    );

    renderPage();

    const [, first, second] = within(await screen.findByRole("table"))
      .getAllByRole("row")
      .map((row) => row.textContent);
    expect(first).toContain("9/16(水)〜9/30(水)");
    expect(first).toContain("作成中");
    // The stored instant is already 9/11 in Japan.
    expect(first).toContain("9/10(木)");
    expect(first).not.toContain("9/11");
    expect(second).toContain("公開済み");
  });

  it("explains what to do first when there are no periods", async () => {
    vi.stubGlobal("fetch", mockFetch(createRoutes()));

    renderPage();

    expect(await screen.findByText("まだ期間がありません。")).toBeTruthy();
    expect(screen.getByText(/最初の期間を作成すると/)).toBeTruthy();
  });

  it("does not call the list empty when it failed to load", async () => {
    vi.stubGlobal("fetch", mockFetch([]));

    renderPage();

    expect((await screen.findByRole("alert")).textContent).toBe("no route");
    expect(screen.queryByText("まだ期間がありません。")).toBeNull();
  });

  it("does not call the list empty when the reload after creating failed", async () => {
    let reads = 0;
    const base = mockFetch(createRoutes());
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (init?.method !== "POST" && url.endsWith("/api/shift/periods")) {
          reads += 1;
          if (reads === 2) return mockFetch([])(url, init);
        }
        return base(url, init);
      }),
    );
    const user = userEvent.setup();

    renderPage();
    await screen.findByText("まだ期間がありません。");
    await setDates("2026-09-20", "2026-09-10");
    await user.click(screen.getByRole("button", { name: "作成する" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("まだ期間がありません。")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("作成しました");
  });

  it("shows the API's reason when creation is refused", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetch([
        {
          url: "/api/shift/periods",
          method: "POST",
          ok: false,
          status: 409,
          json: {
            error: { code: "CONFLICT", message: "この期間はすでにあります。" },
          },
        },
        { url: "/api/shift/periods", json: data([]) },
      ]),
    );
    const user = userEvent.setup();

    renderPage();
    await setDates("2026-09-20", "2026-09-10");
    await user.click(screen.getByRole("button", { name: "作成する" }));

    expect(await screen.findByText("この期間はすでにあります。")).toBeTruthy();

    // "This period" is the one that was refused, not the next one chosen.
    fireEvent.input(screen.getByLabelText("期間に含まれる日"), {
      target: { value: "2026-10-05" },
    });
    expect(screen.queryByText("この期間はすでにあります。")).toBeNull();

    await user.click(screen.getByRole("button", { name: "作成する" }));
    await screen.findByText("この期間はすでにあります。");
    fireEvent.input(screen.getByLabelText("希望提出の締切"), {
      target: { value: "2026-09-11" },
    });
    expect(screen.queryByText("この期間はすでにあります。")).toBeNull();
  });

  it("holds the dates still while a create is on its way", async () => {
    const base = mockFetch([{ url: "/api/shift/periods", json: data([]) }]);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        init?.method === "POST" ? new Promise(() => {}) : base(url, init),
      ),
    );
    const user = userEvent.setup();

    renderPage();
    await setDates("2026-09-20", "2026-09-10");
    await user.click(screen.getByRole("button", { name: "作成する" }));

    for (const label of ["期間に含まれる日", "希望提出の締切"]) {
      const input = screen.getByLabelText(label) as HTMLInputElement;
      expect(input.disabled).toBe(true);
    }
  });
});

import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import { StoreContext } from "./ShiftGuard";
import ShiftLayout from "./ShiftLayout";

vi.mock("@solidjs/router", () => ({
  useNavigate: () => vi.fn(),
  A: (props: { href: string; children: unknown }) => (
    <a href={props.href}>{props.children as string}</a>
  ),
}));

const renderAs = (role: "owner" | "staff") =>
  render(() => (
    <StoreContext.Provider
      value={{
        id: "store-1",
        name: "テスト店舗",
        email: "a@test.internal",
        role,
      }}
    >
      <ShiftLayout title="画面" />
    </StoreContext.Provider>
  ));

describe("ShiftLayout", () => {
  it("links the owner to the periods and the settings", () => {
    renderAs("owner");

    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href")),
    ).toEqual(["/", "/settings"]);
  });

  it("offers staff neither, since both are owner-only", () => {
    renderAs("staff");

    expect(screen.queryAllByRole("link")).toEqual([]);
  });
});

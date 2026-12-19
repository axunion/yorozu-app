import { render, screen } from "@solidjs/testing-library";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import OrderConfirmation from "./OrderConfirmation";

// Kobalte's Dialog.Portal renders outside render()'s container, so query
// through `screen`.

describe("OrderConfirmation", () => {
  it("confirms the order was received, for the seat", () => {
    render(() => (
      <OrderConfirmation
        open={true}
        seatName="テーブル 12"
        onShowOrder={vi.fn()}
        onClose={vi.fn()}
      />
    ));

    expect(
      screen.getByRole("heading", { name: "ご注文を受け付けました" }),
    ).toBeTruthy();
    expect(screen.getByText("テーブル 12")).toBeTruthy();
  });

  it("closes and shows the order summary from 注文内容を見る", async () => {
    const onShowOrder = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <OrderConfirmation
        open={true}
        seatName="カウンター 1"
        onShowOrder={onShowOrder}
        onClose={onClose}
      />
    ));

    await user.click(screen.getByRole("button", { name: "注文内容を見る" }));

    expect(onClose).toHaveBeenCalled();
    expect(onShowOrder).toHaveBeenCalled();
  });

  it("closes without scrolling from メニューに戻る", async () => {
    const onShowOrder = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(() => (
      <OrderConfirmation
        open={true}
        seatName="個室 A"
        onShowOrder={onShowOrder}
        onClose={onClose}
      />
    ));

    await user.click(screen.getByRole("button", { name: "メニューに戻る" }));

    expect(onClose).toHaveBeenCalled();
    expect(onShowOrder).not.toHaveBeenCalled();
  });
});

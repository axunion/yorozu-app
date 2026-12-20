import { render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";
import CartSheet from "./CartSheet";

describe("CartSheet", () => {
  it("tells the customer that changes after ordering go through staff", () => {
    render(() => (
      <CartSheet
        lines={[
          {
            key: "item1",
            menu_item_id: "item1",
            name: "コーヒー",
            unit_price: 500,
            quantity: 1,
            option_ids: [],
            option_labels: [],
            note: null,
          },
        ]}
        open={true}
        onOpenChange={vi.fn()}
        onSetQuantity={vi.fn()}
        onConfirm={vi.fn()}
      />
    ));

    expect(
      screen.getByText("注文後の変更は、店員にお声がけください"),
    ).toBeTruthy();
  });
});

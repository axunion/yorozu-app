/// <reference types="@cloudflare/vitest-plugin/types" />
/**
 * Sold-out items: both orderable-menu endpoints (customer bootstrap and
 * staff order entry) list them flagged `is_available: false`, and both
 * order paths still reject them with 409.
 */
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { app } from "../app";
import { jsonInit, seedMember, seedStore, withAuth } from "../test-helpers";

type MenuBody = {
  menu: { items: { id: string; name: string; is_available: boolean }[] };
};

async function createItem(
  token: string,
  name: string,
  sort_order: number,
): Promise<string> {
  const res = await app.request(
    "/api/menu/items",
    withAuth(token, jsonInit("POST", { name, price: 400, sort_order })),
    env,
  );
  return ((await res.json()) as { data: { id: string } }).data.id;
}

/** A store with one available item, one sold-out item and one seat. */
async function setup() {
  const store = await seedStore(`Sold Out ${crypto.randomUUID()}`);
  const token = store.session_token;
  const availableId = await createItem(token, "唐揚げ", 0);
  const soldOutId = await createItem(token, "日替わり", 1);
  await app.request(
    `/api/menu/items/${soldOutId}`,
    withAuth(
      token,
      jsonInit("PATCH", {
        name: "日替わり",
        price: 400,
        sort_order: 1,
        is_available: false,
      }),
    ),
    env,
  );
  const seatRes = await app.request(
    "/api/seats",
    withAuth(token, jsonInit("POST", { name: "テーブル1" })),
    env,
  );
  const seat = (
    (await seatRes.json()) as {
      data: { id: string; qr_token: string };
    }
  ).data;
  const staff = await seedMember(store.id, "staff");
  return {
    availableId,
    soldOutId,
    seat,
    staffToken: staff.session_token,
  };
}

describe("sold-out items on the orderable menu", () => {
  it("lists a sold-out item, flagged, on the customer menu", async () => {
    const { availableId, soldOutId, seat } = await setup();

    const res = await app.request(`/api/order/${seat.qr_token}`, {}, env);
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: MenuBody };
    expect(
      data.menu.items.map(({ id, is_available }) => ({ id, is_available })),
    ).toEqual([
      { id: availableId, is_available: true },
      { id: soldOutId, is_available: false },
    ]);
  });

  it("lists a sold-out item, flagged, on the staff order-entry menu", async () => {
    const { availableId, soldOutId, staffToken } = await setup();

    const res = await app.request(
      "/api/admin/orders/entry",
      withAuth(staffToken, {}),
      env,
    );
    expect(res.status).toBe(200);
    const { data } = (await res.json()) as { data: MenuBody };
    expect(
      data.menu.items.map(({ id, is_available }) => ({ id, is_available })),
    ).toEqual([
      { id: availableId, is_available: true },
      { id: soldOutId, is_available: false },
    ]);
  });

  it("rejects a customer order for a sold-out item with 409", async () => {
    const { soldOutId, seat } = await setup();

    const res = await app.request(
      `/api/order/${seat.qr_token}/items`,
      jsonInit("POST", { items: [{ menu_item_id: soldOutId, quantity: 1 }] }),
      env,
    );
    expect(res.status).toBe(409);
  });

  it("rejects a staff-entered order for a sold-out item with 409", async () => {
    const { soldOutId, seat, staffToken } = await setup();

    const res = await app.request(
      `/api/admin/orders/seats/${seat.id}/items`,
      withAuth(
        staffToken,
        jsonInit("POST", {
          items: [{ menu_item_id: soldOutId, quantity: 1 }],
        }),
      ),
      env,
    );
    expect(res.status).toBe(409);
  });
});

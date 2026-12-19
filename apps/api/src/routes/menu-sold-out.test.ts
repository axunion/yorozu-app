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

type OptionMenuBody = {
  menu: {
    items: {
      id: string;
      option_groups: { id: string; options: { id: string }[] }[];
    }[];
  };
};

async function createGroup(token: string, name: string): Promise<string> {
  const res = await app.request(
    "/api/menu/option-groups",
    withAuth(token, jsonInit("POST", { name, min_select: 0, max_select: 1 })),
    env,
  );
  return ((await res.json()) as { data: { id: string } }).data.id;
}

async function createOption(
  token: string,
  groupId: string,
  name: string,
  sort_order: number,
): Promise<string> {
  const res = await app.request(
    `/api/menu/option-groups/${groupId}/options`,
    withAuth(token, jsonInit("POST", { name, price_delta: 0, sort_order })),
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

  it("lists a menu of 100+ items, sold-out ones included, with every item's option groups in order", async () => {
    const store = await seedStore(`Large Menu ${crypto.randomUUID()}`);
    const token = store.session_token;
    const created = await Promise.all(
      Array.from({ length: 105 }, (_, i) =>
        app.request(
          "/api/menu/items",
          withAuth(
            token,
            jsonInit("POST", {
              name: `商品${i}`,
              price: 400,
              sort_order: i,
              is_available: i % 2 === 0,
            }),
          ),
          env,
        ),
      ),
    );
    expect(created.every((res) => res.status === 201)).toBe(true);
    const itemIds = await Promise.all(
      created.map(
        async (res) => ((await res.json()) as { data: { id: string } }).data.id,
      ),
    );
    // Item 100 falls past the first 90-id lookup, so its groups only arrive
    // if every lookup's rows are kept.
    const lateItemId = itemIds[100] as string;
    const firstGroupId = await createGroup(token, "サイズ");
    const secondGroupId = await createGroup(token, "トッピング");
    const laterOptionId = await createOption(token, firstGroupId, "大盛り", 1);
    const earlierOptionId = await createOption(
      token,
      firstGroupId,
      "並盛り",
      0,
    );
    await app.request(
      `/api/menu/items/${lateItemId}`,
      withAuth(
        token,
        jsonInit("PATCH", {
          name: "商品100",
          price: 400,
          sort_order: 100,
          is_available: true,
          option_group_ids: [secondGroupId, firstGroupId],
        }),
      ),
      env,
    );
    const seatRes = await app.request(
      "/api/seats",
      withAuth(token, jsonInit("POST", { name: "テーブル1" })),
      env,
    );
    const seat = ((await seatRes.json()) as { data: { qr_token: string } })
      .data;
    const staff = await seedMember(store.id, "staff");

    for (const res of [
      await app.request(`/api/order/${seat.qr_token}`, {}, env),
      await app.request(
        "/api/admin/orders/entry",
        withAuth(staff.session_token, {}),
        env,
      ),
    ]) {
      expect(res.status).toBe(200);
      const { data } = (await res.json()) as { data: OptionMenuBody };
      expect(data.menu.items).toHaveLength(105);
      const lateItem = data.menu.items.find(({ id }) => id === lateItemId);
      expect(
        lateItem?.option_groups.map(({ id, options }) => ({
          id,
          optionIds: options.map((option) => option.id),
        })),
      ).toEqual([
        { id: secondGroupId, optionIds: [] },
        { id: firstGroupId, optionIds: [earlierOptionId, laterOptionId] },
      ]);
    }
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

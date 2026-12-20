import { apiFetch, jsonFetch } from "@yorozu/core/client";
import { Button, ErrorAlert } from "@yorozu/ui";
import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  Show,
  untrack,
} from "solid-js";
import {
  addToCart,
  type CartEntry,
  type CartLine,
  cartCount,
  cartTotal,
  setLineQuantity,
  toAddItemsInput,
} from "../lib/cart";
import NotFoundPage from "../pages/NotFoundPage";
import BottomBar from "./BottomBar";
import CartSheet from "./CartSheet";
import CategoryNav from "./CategoryNav";
import Header from "./Header";
import MenuList from "./MenuList";
import OrderConfirmation from "./OrderConfirmation";
import styles from "./OrderScreen.module.css";
import OrderSummary, { ORDER_SUMMARY_ID } from "./OrderSummary";
import type { ToastMessage } from "./Toast";

export type Category = {
  id: string;
  name: string;
  sort_order: number;
};

export type MenuItemOption = {
  id: string;
  name: string;
  price_delta: number;
  sort_order: number;
};

export type MenuItemOptionGroup = {
  id: string;
  name: string;
  min_select: number;
  max_select: number;
  sort_order: number;
  options: MenuItemOption[];
};

export type MenuItem = {
  id: string;
  category_id: string | null;
  name: string;
  price: number;
  sort_order: number;
  description: string | null;
  image_key: string | null;
  /** False for a sold-out item: listed as 売り切れ, never orderable. */
  is_available: boolean;
  option_groups: MenuItemOptionGroup[];
};

export type OrderItemOption = {
  id: string;
  name_snapshot: string;
  group_name_snapshot: string;
  price_delta_snapshot: number;
};

export type OrderItem = {
  id: string;
  name_snapshot: string;
  unit_price_snapshot: number;
  quantity: number;
  status: "ordered" | "served" | "cancelled";
  created_at: number;
  options: OrderItemOption[];
  note: string | null;
};

export type Order = {
  id: string;
  status: "open" | "payment_requested";
  items: OrderItem[];
  total: number;
};

export type Call = {
  id: string;
  status: "open" | "resolved";
  created_at: number;
};

type BootstrapData = {
  seat: { name: string };
  menu: { categories: Category[]; items: MenuItem[] };
  order: Order | null;
  call: Call | null;
};

const CALL_POLL_INTERVAL_MS = 5000;
const ORDER_POLL_INTERVAL_MS = 10_000;
const TOAST_DURATION_MS = 4000;

export type MenuGroup = {
  key: string;
  categoryName: string;
  items: MenuItem[];
};

export function categoryElementId(key: string): string {
  return `menu-category-${key}`;
}

export function groupMenuItems(
  categories: Category[],
  items: MenuItem[],
): MenuGroup[] {
  const groups = new Map<string, MenuGroup>();
  for (const cat of categories) {
    groups.set(cat.id, { key: cat.id, categoryName: cat.name, items: [] });
  }
  const uncategorized: MenuGroup = {
    key: "uncategorized",
    categoryName: "その他",
    items: [],
  };
  groups.set("uncategorized", uncategorized);
  for (const item of items) {
    const key = item.category_id ?? "uncategorized";
    const group = groups.get(key);
    if (group) {
      group.items.push(item);
    } else {
      uncategorized.items.push(item);
    }
  }
  return [...groups.values()].filter((g) => g.items.length > 0);
}

export default function OrderScreen(props: { seatToken: string }) {
  const [seatName, setSeatName] = createSignal("");
  const [categories, setCategories] = createSignal<Category[]>([]);
  const [menuItems, setMenuItems] = createSignal<MenuItem[]>([]);
  const [order, setOrder] = createSignal<Order | null>(null);
  const [call, setCall] = createSignal<Call | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal("");
  // An unknown or rotated QR token: nothing on this screen can work, so it
  // gets the not-found page rather than an error banner above an empty menu.
  const [notFound, setNotFound] = createSignal(false);
  const ready = createMemo(() => !loading() && !error());
  const menuGroups = createMemo(() =>
    groupMenuItems(categories(), menuItems()),
  );
  // The cart lives only on this phone until 注文を確定 sends it in one
  // request, so nothing reaches the kitchen without a review step.
  const [cart, setCart] = createSignal<CartLine[]>([]);
  const [cartOpen, setCartOpen] = createSignal(false);
  const [confirmationOpen, setConfirmationOpen] = createSignal(false);
  const [toast, setToast] = createSignal<ToastMessage | null>(null);
  const locked = () => order()?.status === "payment_requested";

  let toastTimeoutId: ReturnType<typeof setTimeout> | undefined;
  function showToast(message: ToastMessage) {
    setToast(message);
    clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => setToast(null), TOAST_DURATION_MS);
  }
  onCleanup(() => clearTimeout(toastTimeoutId));

  // The bill can also be requested from a companion's phone or by staff;
  // once it is, unsent cart lines can no longer be ordered, so say so
  // rather than leave them hidden behind the waiting message.
  createEffect(() => {
    if (!locked() || untrack(cart).length === 0) return;
    setCart([]);
    setCartOpen(false);
    showToast({
      text: "会計要求中のため、カートの商品は注文されませんでした。",
    });
  });

  // Guards setOrder against out-of-order network responses: whichever
  // order-affecting request started most recently wins, so a slow
  // pollOrder response can't clobber a mutation's fresher result (e.g.
  // 会計をお願いする) if it happens to resolve after it.
  let orderSeq = 0;
  const [receiptOrderId, setReceiptOrderId] = createSignal<string | null>(null);

  function setOrderIfCurrent(seq: number, value: Order | null) {
    if (seq !== orderSeq) return;
    const previous = order();
    // The active order can disappear either because it was just paid or
    // because staff cancelled it — the client can't tell which from this
    // response alone. Ask the receipt endpoint itself: it 404s for a
    // cancelled order, so the link only ever appears for a real receipt.
    if (previous?.status === "payment_requested" && value === null) {
      checkForReceipt(seq, previous.id);
    }
    if (value !== null) {
      setReceiptOrderId(null);
    }
    setOrder(value);
  }

  async function checkForReceipt(seq: number, orderId: string) {
    const result = await apiFetch(
      `/api/order/${props.seatToken}/receipt/${orderId}`,
    );
    // A newer order-affecting request has since taken over (e.g. the
    // customer already started a fresh order) — don't resurrect a stale
    // "just paid" banner for the order this check was about.
    if (seq !== orderSeq) return;
    if (result.ok) {
      setReceiptOrderId(orderId);
    }
  }

  // Every bootstrap consumer treats a 404 the same way: the seat is gone.
  async function fetchBootstrap() {
    const result = await apiFetch<BootstrapData>(
      `/api/order/${props.seatToken}`,
    );
    if (result.status === 404) setNotFound(true);
    return result;
  }

  async function loadBootstrap() {
    setLoading(true);
    setError("");
    const seq = ++orderSeq;
    const result = await fetchBootstrap();
    // NotFoundPage replaces the whole screen; nothing else to update.
    if (notFound()) return;
    if (!result.ok || !result.data) {
      setCategories([]);
      setMenuItems([]);
      setOrderIfCurrent(seq, null);
      setError(result.message ?? "データの読み込みに失敗しました。");
    } else {
      setSeatName(result.data.seat.name);
      setCategories(result.data.menu.categories);
      setMenuItems(result.data.menu.items);
      setOrderIfCurrent(seq, result.data.order);
      setCall(result.data.call);
    }
    setLoading(false);
  }

  // Polls only the call status, not the full menu/order state, so an open
  // call resolving in the background doesn't reset in-progress UI (e.g. an
  // open item detail sheet) the way re-running loadBootstrap would.
  async function pollCall() {
    if (notFound()) return;
    const result = await fetchBootstrap();
    if (result.ok && result.data) {
      setCall(result.data.call);
    }
  }

  // Gentle polling for order-item status (ordered/served ticks) — only
  // while an active order exists, so a customer still browsing the menu
  // doesn't generate background traffic for nothing. Slower than the
  // call poll since a served tick is informational, not something the
  // customer is actively waiting on the way an open call is.
  async function pollOrder() {
    if (notFound() || order() === null) return;
    const seq = ++orderSeq;
    const result = await fetchBootstrap();
    if (result.ok && result.data) {
      setOrderIfCurrent(seq, result.data.order);
    }
  }

  onMount(() => {
    loadBootstrap();
    const callTimerId = setInterval(pollCall, CALL_POLL_INTERVAL_MS);
    const orderTimerId = setInterval(pollOrder, ORDER_POLL_INTERVAL_MS);
    onCleanup(() => {
      clearInterval(callTimerId);
      clearInterval(orderTimerId);
    });
  });

  async function handleCallStaff() {
    setError("");
    const result = await apiFetch<Call>(`/api/order/${props.seatToken}/call`, {
      method: "POST",
    });
    if (!result.ok) {
      setError(result.message ?? "呼び出しに失敗しました。");
      return;
    }
    if (result.data) {
      setCall(result.data);
    }
  }

  function handleAddToCart(entry: CartEntry) {
    setCart((lines) => addToCart(lines, entry));
  }

  async function handleConfirmCart(): Promise<{
    ok: boolean;
    message?: string;
  }> {
    const seq = ++orderSeq;
    const result = await jsonFetch<{ order: Order }>(
      `/api/order/${props.seatToken}/items`,
      "POST",
      { items: toAddItemsInput(cart()) },
    );
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
    if (result.data) {
      setOrderIfCurrent(seq, result.data.order);
    }
    setCart([]);
    setConfirmationOpen(true);
    return { ok: true };
  }

  function showOrderSummary() {
    document
      .getElementById(ORDER_SUMMARY_ID)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function handleRequestPayment(): Promise<{
    ok: boolean;
    message?: string;
  }> {
    setError("");
    const result = await apiFetch<{ id: string; status: string }>(
      `/api/order/${props.seatToken}/request-payment`,
      { method: "PATCH" },
    );
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
    await loadBootstrap();
    return { ok: true };
  }

  return (
    <Show when={!notFound()} fallback={<NotFoundPage />}>
      <Header
        seatName={seatName()}
        callOpen={call()?.status === "open"}
        onCallStaff={handleCallStaff}
      />
      <Show when={ready()}>
        <CategoryNav groups={menuGroups()} />
      </Show>
      <main class={styles.main}>
        <Show when={loading()}>
          <p class={styles.loading} aria-live="polite">
            読み込み中...
          </p>
        </Show>

        <Show when={!loading() && error()}>
          <ErrorAlert>{error()}</ErrorAlert>
          <Button type="button" variant="secondary" onClick={loadBootstrap}>
            再読み込み
          </Button>
        </Show>

        <Show when={receiptOrderId()}>
          {(id) => (
            <div class={styles.receiptBanner} aria-live="polite">
              <p>お支払いが完了しました。ありがとうございました。</p>
              <a
                href={`/${props.seatToken}/receipt/${id()}`}
                class={styles.receiptLink}
              >
                レシートを表示
              </a>
            </div>
          )}
        </Show>

        <Show when={ready()}>
          <MenuList
            groups={menuGroups()}
            locked={locked()}
            onAddToCart={handleAddToCart}
          />
          <OrderSummary order={order()} />
        </Show>
      </main>
      <Show when={ready()}>
        <BottomBar
          order={order()}
          cartCount={cartCount(cart())}
          cartTotal={cartTotal(cart())}
          toast={toast()}
          onOpenCart={() => setCartOpen(true)}
          onShowOrder={showOrderSummary}
          onRequestPayment={handleRequestPayment}
        />
        <CartSheet
          lines={cart()}
          open={cartOpen()}
          onOpenChange={setCartOpen}
          onSetQuantity={(key, quantity) =>
            setCart((lines) => setLineQuantity(lines, key, quantity))
          }
          onConfirm={handleConfirmCart}
        />
        <OrderConfirmation
          open={confirmationOpen()}
          seatName={seatName()}
          onShowOrder={showOrderSummary}
          onClose={() => setConfirmationOpen(false)}
        />
      </Show>
    </Show>
  );
}

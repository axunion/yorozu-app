import { A, useNavigate } from "@solidjs/router";
import { apiFetch } from "@yorozu/core/client";
import type { JSX } from "solid-js";
import { Show } from "solid-js";
import { useStoreInfo } from "./ShiftGuard";
import styles from "./ShiftLayout.module.css";

/**
 * Page chrome: the product and store names, the owner's sections, and
 * logout, over the page's back link and title.
 */
export default function ShiftLayout(props: {
  title: string;
  /** What belongs beside the title: the page's state and its actions. */
  titleAside?: JSX.Element;
  /** For a manager's working screens, which need more than the reading width. */
  wide?: boolean;
  backHref?: string;
  backLabel?: string;
  children?: JSX.Element;
}) {
  const store = useStoreInfo();
  const navigate = useNavigate();

  const handleLogout = async () => {
    // ?app=shift brings the logout redirect back to this SPA's login page.
    await apiFetch("/api/auth/logout?app=shift", { method: "POST" });
    navigate("/login", { replace: true });
  };

  return (
    <div class={styles.shell}>
      <header class={styles.header}>
        <div
          class={styles.headerInner}
          classList={{ [`${styles.wide}`]: props.wide }}
        >
          <span class={styles.product}>シフト管理</span>
          <Show when={store.role === "owner"}>
            <nav class={styles.nav} aria-label="メニュー">
              <A href="/" end class={styles.navLink}>
                期間
              </A>
              <A href="/settings" class={styles.navLink}>
                設定
              </A>
            </nav>
          </Show>
          <span class={styles.storeName}>{store.name}</span>
          <button type="button" class={styles.logout} onClick={handleLogout}>
            ログアウト
          </button>
        </div>
      </header>

      <main class={styles.main} classList={{ [`${styles.wide}`]: props.wide }}>
        <Show when={props.backHref}>
          {(href) => (
            <A href={href()} class={styles.back}>
              ‹ {props.backLabel ?? "戻る"}
            </A>
          )}
        </Show>
        <div class={styles.titleRow}>
          <h1 class={styles.title}>{props.title}</h1>
          {props.titleAside}
        </div>
        {props.children}
      </main>
    </div>
  );
}

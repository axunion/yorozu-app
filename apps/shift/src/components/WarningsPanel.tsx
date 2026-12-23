import { Button } from "@yorozu/ui";
import { createMemo, createSignal, Index, Show } from "solid-js";
import { formatWorkDate } from "../lib/format";
import { type ShiftWarning, WARNING_LABEL } from "../lib/warnings";
import Panel from "./Panel";
import WarningIcon from "./WarningIcon";
import styles from "./WarningsPanel.module.css";

/** Past this many, a rough first draft would bury the panels below. */
const INITIAL_COUNT = 6;

/**
 * Advisory only — nothing here blocks publishing. The wording says
 * "確認してください", never "エラー", because a manager may have a reason.
 */
export default function WarningsPanel(props: {
  warnings: ShiftWarning[];
  nameOf: (memberId: string) => string;
  onOpenDay: (workDate: string) => void;
}) {
  // By date; whole-week warnings carry none and go last.
  const sorted = createMemo(() =>
    [...props.warnings].sort((a, b) =>
      (a.work_date ?? "9999").localeCompare(b.work_date ?? "9999"),
    ),
  );

  const [showAll, setShowAll] = createSignal(false);
  const visible = () =>
    showAll() ? sorted() : sorted().slice(0, INITIAL_COUNT);

  let list: HTMLUListElement | undefined;
  // The button goes away with its own press, so focus moves to what it added.
  const expand = () => {
    setShowAll(true);
    (list?.children[INITIAL_COUNT] as HTMLElement | undefined)?.focus();
  };

  return (
    <Panel title={`確認してください（${props.warnings.length}件）`}>
      <Show
        when={sorted().length > 0}
        fallback={<p class={styles.none}>確認することはありません。</p>}
      >
        <ul class={styles.list} ref={list}>
          <Index each={visible()}>
            {(warning) => (
              <li class={styles.item} tabindex="-1">
                <WarningIcon />
                <span class={styles.what}>{WARNING_LABEL[warning().code]}</span>
                <Show
                  when={warning().work_date}
                  fallback={
                    <span class={styles.who}>
                      {props.nameOf(warning().member_id)}
                    </span>
                  }
                >
                  {(date) => (
                    <button
                      type="button"
                      class={styles.open}
                      onClick={() => props.onOpenDay(date())}
                    >
                      {props.nameOf(warning().member_id)}{" "}
                      {formatWorkDate(date())}
                    </button>
                  )}
                </Show>
              </li>
            )}
          </Index>
        </ul>
        <Show when={sorted().length > visible().length}>
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            class={styles.more}
            onClick={expand}
          >
            残り{sorted().length - visible().length}件を表示
          </Button>
        </Show>
        <p class={styles.none}>どれも公開は止めません。</p>
      </Show>
    </Panel>
  );
}

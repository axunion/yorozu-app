import { createEffect, Index, Match, on, Show, Switch } from "solid-js";
import type { Staffing } from "../lib/staffing";
import a11y from "../styles/a11y.module.css";
import Badge from "./Badge";
import styles from "./DateRail.module.css";
import WarningIcon from "./WarningIcon";
import WorkDate from "./WorkDate";

export type RailDay = {
  workDate: string;
  /** Null when the day has no staffing requirement to measure against. */
  staffing: Staffing | null;
  warnings: number;
};

/**
 * Every day of the period and what is wrong with it. A column beside the day
 * on a wide screen, a strip that scrolls sideways above it otherwise.
 */
export default function DateRail(props: {
  days: RailDay[];
  selected: string;
  onSelect: (workDate: string) => void;
}) {
  let list: HTMLUListElement | undefined;

  // Previous/next can select a day outside the visible part, sideways in the
  // strip or down the column on a short screen.
  // Only then: a reload after a save must not undo the manager's scrolling.
  createEffect(
    on(
      () => props.selected,
      (selected) => {
        const index = props.days.findIndex((d) => d.workDate === selected);
        const item = list?.children[index] as HTMLElement | undefined;
        if (!list || !item) return;
        list.scrollLeft =
          item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
        list.scrollTop =
          item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
      },
    ),
  );

  return (
    <nav class={styles.rail} aria-label="日付">
      <ul class={styles.list} ref={list}>
        {/* By position, not <For>: each save makes new day objects, and
            replacing the buttons would drop the focus on one. */}
        <Index each={props.days}>
          {(day) => (
            <li class={styles.item}>
              <button
                type="button"
                class={styles.day}
                aria-current={day().workDate === props.selected}
                onClick={() => props.onSelect(day().workDate)}
              >
                <WorkDate date={day().workDate} />
                <span class={styles.state}>
                  <Show when={day().warnings > 0}>
                    <span class={styles.warnings}>
                      <WarningIcon />
                      <span class={a11y.srOnly}>確認 </span>
                      {day().warnings}
                    </span>
                  </Show>
                  <Show when={day().staffing}>
                    {(staffing) => (
                      <Switch fallback={<Badge kind="met">充足</Badge>}>
                        <Match when={staffing().short > 0}>
                          <Badge kind="shortage">不足 {staffing().short}</Badge>
                        </Match>
                        <Match when={staffing().surplus > 0}>
                          <Badge kind="surplus">
                            過剰 {staffing().surplus}
                          </Badge>
                        </Match>
                      </Switch>
                    )}
                  </Show>
                </span>
              </button>
            </li>
          )}
        </Index>
      </ul>
    </nav>
  );
}

import { createEffect, For, Show } from "solid-js";
import type { Staffing } from "../lib/staffing";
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
  createEffect(() => {
    const index = props.days.findIndex((d) => d.workDate === props.selected);
    const item = list?.children[index] as HTMLElement | undefined;
    if (!list || !item) return;
    list.scrollLeft =
      item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2;
    list.scrollTop =
      item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
  });

  return (
    <nav class={styles.rail} aria-label="日付">
      <ul class={styles.list} ref={list}>
        <For each={props.days}>
          {(day) => (
            <li class={styles.item}>
              <button
                type="button"
                class={styles.day}
                aria-current={day.workDate === props.selected}
                onClick={() => props.onSelect(day.workDate)}
              >
                <WorkDate date={day.workDate} />
                <span class={styles.state}>
                  <Show when={day.warnings > 0}>
                    <span class={styles.warnings}>
                      <WarningIcon />
                      <span class={styles.srOnly}>確認 </span>
                      {day.warnings}
                    </span>
                  </Show>
                  <Show when={day.staffing}>
                    {(staffing) => (
                      <Show
                        when={staffing().short > 0}
                        fallback={
                          <Show
                            when={staffing().surplus > 0}
                            fallback={<Badge kind="met">充足</Badge>}
                          >
                            <Badge kind="surplus">
                              過剰 {staffing().surplus}
                            </Badge>
                          </Show>
                        }
                      >
                        <Badge kind="shortage">不足 {staffing().short}</Badge>
                      </Show>
                    )}
                  </Show>
                </span>
              </button>
            </li>
          )}
        </For>
      </ul>
    </nav>
  );
}

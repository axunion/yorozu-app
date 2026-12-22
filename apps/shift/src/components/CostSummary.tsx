import { A } from "@solidjs/router";
import {
  type LaborCost,
  type ShiftResponse,
  workedMinutes,
} from "@yorozu/core";
import { createMemo, For, Show } from "solid-js";
import { formatHours, formatWorkDate, formatYen } from "../lib/format";
import styles from "./CostSummary.module.css";
import Panel from "./Panel";

const totalMinutes = (shifts: ShiftResponse[]) =>
  shifts.reduce((sum, shift) => sum + workedMinutes(shift), 0);

/**
 * A rough total, not payroll. A member with no recorded wage is named rather
 * than counted as free, so nobody reads the total as complete when it is not.
 */
export default function CostSummary(props: {
  cost: LaborCost;
  shifts: ShiftResponse[];
  workDate: string;
  nameOf: (memberId: string) => string;
}) {
  const members = createMemo(() =>
    Object.entries(props.cost.per_member).sort((a, b) => b[1] - a[1]),
  );
  const dayMinutes = () =>
    totalMinutes(props.shifts.filter((s) => s.work_date === props.workDate));
  // No priced shift means an unknown or an empty schedule, not a cost of ¥0.
  const dayCost = () => {
    const cost = props.cost.per_date[props.workDate];
    return cost === undefined ? "—" : formatYen(cost);
  };
  const totalCost = () =>
    members().length > 0 ? formatYen(props.cost.total) : "—";

  return (
    <Panel title="人件費の目安" aside="時給 × 実働">
      <table class={styles.table}>
        <tbody>
          <tr>
            <th scope="row">{formatWorkDate(props.workDate)}</th>
            <td>{formatHours(dayMinutes())}</td>
            <td>{dayCost()}</td>
          </tr>
          <tr class={styles.total}>
            <th scope="row">期間合計</th>
            <td>{formatHours(totalMinutes(props.shifts))}</td>
            <td>{totalCost()}</td>
          </tr>
        </tbody>
      </table>
      <Show when={props.cost.unpriced_member_ids.length > 0}>
        <div class={styles.unpriced}>
          <p class={styles.unpricedText}>
            時給未登録 {props.cost.unpriced_member_ids.length}名（
            {props.cost.unpriced_member_ids.map(props.nameOf).join("、")}
            ）は金額に入っていません。
          </p>
          <A href="/settings" class={styles.link}>
            時給を登録
          </A>
        </div>
      </Show>
      <Show when={members().length > 0}>
        <details class={styles.details}>
          <summary class={styles.summary}>スタッフ別の内訳</summary>
          <ul class={styles.list}>
            <For each={members()}>
              {([memberId, amount]) => (
                <li class={styles.item}>
                  <span class={styles.name}>{props.nameOf(memberId)}</span>
                  <span class={styles.amount}>{formatYen(amount)}</span>
                </li>
              )}
            </For>
          </ul>
        </details>
      </Show>
    </Panel>
  );
}

import { A } from "@solidjs/router";
import type { SchedulePeriodResponse, ShiftResponse } from "@yorozu/core";
import { jstDayRange, todayJst, workedMinutes } from "@yorozu/core";
import { apiFetch } from "@yorozu/core/client";
import { ErrorAlert } from "@yorozu/ui";
import { createSignal, For, onMount, Show } from "solid-js";
import Badge from "../components/Badge";
import Panel from "../components/Panel";
import WorkDate from "../components/WorkDate";
import ShiftLayout from "../layouts/ShiftLayout";
import {
  formatBreak,
  formatDeadline,
  formatDuration,
  formatMinutes,
  formatWorkDate,
  PERIOD_STATUS_BADGE,
  PERIOD_STATUS_LABEL,
} from "../lib/format";
import styles from "./MySchedulePage.module.css";

type Schedule = {
  period: SchedulePeriodResponse;
  published: boolean;
  shifts: ShiftResponse[];
};

const timeRange = (shift: ShiftResponse) =>
  `${formatMinutes(shift.start_minutes)}–${formatMinutes(shift.end_minutes)}`;

/** "翌1:00まで" for an end past midnight, which 25:00 may not say to everyone. */
const nextMorning = (shift: ShiftResponse) => {
  const past = shift.end_minutes - 1440;
  return past > 0
    ? `翌${Math.floor(past / 60)}:${String(past % 60).padStart(2, "0")}まで`
    : "";
};

export default function MySchedulePage() {
  const [periods, setPeriods] = createSignal<SchedulePeriodResponse[]>([]);
  const [schedule, setSchedule] = createSignal<Schedule | null>(null);
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(true);

  onMount(async () => {
    const result =
      await apiFetch<SchedulePeriodResponse[]>("/api/shift/periods");
    if (!result.ok || !result.data) {
      setError(result.message ?? "期間の取得に失敗しました。");
      setLoading(false);
      return;
    }
    setPeriods(result.data);

    const latest = result.data[0];
    if (latest) {
      const detail = await apiFetch<Schedule>(
        `/api/shift/schedule/${latest.id}`,
      );
      if (detail.ok && detail.data) setSchedule(detail.data);
      else setError(detail.message ?? "シフトの取得に失敗しました。");
    }
    setLoading(false);
  });

  const today = todayJst();
  /** On an earlier day and over: an overnight shift may still be running. */
  const isPast = (shift: ShiftResponse) =>
    shift.work_date < today &&
    jstDayRange(shift.work_date).from + shift.end_minutes * 60_000 <=
      Date.now();
  const totalMinutes = (shifts: ShiftResponse[]) =>
    shifts.reduce((sum, shift) => sum + workedMinutes(shift), 0);

  const collecting = () => periods().filter((p) => p.status === "collecting");

  return (
    <ShiftLayout title="マイシフト">
      <Show when={error()}>
        <ErrorAlert>{error()}</ErrorAlert>
      </Show>

      <Show when={collecting().length > 0}>
        <div class={styles.section}>
          <Panel title="希望シフトの提出">
            <ul class={styles.list}>
              <For each={collecting()}>
                {(period) => (
                  <li class={styles.request}>
                    <strong
                      class={styles.requestPeriod}
                      id={`period-${period.id}`}
                    >
                      {formatWorkDate(period.start_date)}〜
                      {formatWorkDate(period.end_date)}
                    </strong>
                    <span class={styles.deadline}>
                      締切 {formatDeadline(period.submission_deadline)}
                    </span>
                    <A
                      href={`/periods/${period.id}/availability`}
                      class={styles.requestLink}
                      aria-describedby={`period-${period.id}`}
                    >
                      希望を入力する
                    </A>
                  </li>
                )}
              </For>
            </ul>
          </Panel>
        </div>
      </Show>

      <Show
        when={!loading()}
        fallback={<p class={styles.empty}>読み込み中…</p>}
      >
        <Show
          when={schedule()}
          fallback={
            <Show when={!error()}>
              <p class={styles.empty}>まだ期間がありません。</p>
            </Show>
          }
        >
          {(data) => (
            <Panel
              title={`${formatWorkDate(data().period.start_date)}〜${formatWorkDate(
                data().period.end_date,
              )}`}
              aside={
                <Badge kind={PERIOD_STATUS_BADGE[data().period.status]}>
                  {PERIOD_STATUS_LABEL[data().period.status]}
                </Badge>
              }
            >
              <Show
                when={data().published}
                fallback={
                  <div class={styles.state}>
                    <p class={styles.stateTitle}>まだ公開されていません</p>
                    <p>公開されると、ここにあなたのシフトが表示されます。</p>
                  </div>
                }
              >
                <Show
                  when={data().shifts.length > 0}
                  fallback={
                    <div class={styles.state}>
                      <p class={styles.stateTitle}>
                        割り当てられたシフトはありません
                      </p>
                      <p>
                        シフトは公開済みです。勤務の予定があるはずの場合は、店長に確認してください。
                      </p>
                    </div>
                  }
                >
                  <p class={styles.totals}>
                    {data().shifts.length}回・合計{" "}
                    {formatDuration(totalMinutes(data().shifts))}
                  </p>
                  <ul class={styles.list}>
                    <For each={data().shifts}>
                      {(shift) => (
                        <li
                          class={styles.shift}
                          classList={{
                            [`${styles.past}`]: isPast(shift),
                            [`${styles.today}`]: shift.work_date === today,
                          }}
                          aria-current={
                            shift.work_date === today ? "date" : undefined
                          }
                        >
                          <span class={styles.date}>
                            <WorkDate date={shift.work_date} />
                            <Show when={shift.work_date === today}>
                              <span class={styles.todayMark}>今日</span>
                            </Show>
                            <Show when={isPast(shift)}>
                              <span class={styles.pastMark}>終了</span>
                            </Show>
                          </span>
                          <span class={styles.time}>{timeRange(shift)}</span>
                          <span class={styles.meta}>
                            <Show when={nextMorning(shift)}>
                              {(text) => <span>{text()}</span>}
                            </Show>
                            <span>
                              実働 {formatDuration(workedMinutes(shift))}
                            </span>
                            <span>休憩 {formatBreak(shift.break_minutes)}</span>
                          </span>
                          <Show when={shift.note}>
                            {(note) => (
                              <span class={styles.note}>{note()}</span>
                            )}
                          </Show>
                        </li>
                      )}
                    </For>
                  </ul>
                </Show>
              </Show>
            </Panel>
          )}
        </Show>
      </Show>
    </ShiftLayout>
  );
}

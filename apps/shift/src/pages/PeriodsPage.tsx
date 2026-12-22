import { A } from "@solidjs/router";
import type { SchedulePeriodResponse } from "@yorozu/core";
import {
  halfMonthPeriod,
  jstDayRange,
  todayJst,
  toJstDateString,
} from "@yorozu/core";
import { apiFetch, jsonFetch } from "@yorozu/core/client";
import { Button, ErrorAlert } from "@yorozu/ui";
import { createSignal, For, onMount, Show } from "solid-js";
import Badge from "../components/Badge";
import Panel from "../components/Panel";
import WorkDate from "../components/WorkDate";
import ShiftLayout from "../layouts/ShiftLayout";
import {
  formatDeadline,
  formatWorkDate,
  PERIOD_STATUS_BADGE,
  PERIOD_STATUS_LABEL,
} from "../lib/format";
import styles from "./PeriodsPage.module.css";

const rangeLabel = (range: { start_date: string; end_date: string }) =>
  `${formatWorkDate(range.start_date)}〜${formatWorkDate(range.end_date)}`;

export default function PeriodsPage() {
  const [periods, setPeriods] = createSignal<SchedulePeriodResponse[] | null>(
    null,
  );
  const [error, setError] = createSignal("");
  const [createError, setCreateError] = createSignal("");
  const [created, setCreated] = createSignal("");
  const [loading, setLoading] = createSignal(true);
  const [creating, setCreating] = createSignal(false);
  // Schedules are built ahead of time, so the form starts on the first day
  // of the next half-month rather than the one already under way.
  const [coverDate, setCoverDate] = createSignal(
    toJstDateString(jstDayRange(halfMonthPeriod(todayJst()).end_date).to),
  );
  const [deadline, setDeadline] = createSignal(todayJst());

  const load = async () => {
    const result =
      await apiFetch<SchedulePeriodResponse[]>("/api/shift/periods");
    if (!result.ok || !result.data) {
      setError(result.message ?? "期間の取得に失敗しました。");
      // What was listed may be out of date, or wrongly say there is nothing.
      setPeriods(null);
      return;
    }
    setError("");
    setPeriods(result.data);
  };

  onMount(async () => {
    await load();
    setLoading(false);
  });

  /**
   * The API only accepts whole half-months, so the form asks for a date the
   * period should contain and derives the bounds rather than letting a manager
   * type two dates that will be rejected.
   */
  const bounds = () => {
    try {
      return halfMonthPeriod(coverDate());
    } catch {
      return null;
    }
  };

  /**
   * The deadline is the end of the chosen day, not its first moment. Null when
   * the date input is empty — a date input can be cleared, and jstDayRange()
   * throws on anything that is not a real date.
   */
  const deadlineMs = () => {
    try {
      return jstDayRange(deadline()).to;
    } catch {
      return null;
    }
  };

  /** A refusal was about the dates as they stood when it came. */
  const changeDate = (set: (value: string) => void, value: string) => {
    setCreateError("");
    set(value);
  };

  const create = async () => {
    const range = bounds();
    const submission_deadline = deadlineMs();
    if (!range || submission_deadline === null) return;
    setCreateError("");
    setCreated("");
    setCreating(true);
    try {
      const result = await jsonFetch<SchedulePeriodResponse>(
        "/api/shift/periods",
        "POST",
        { ...range, submission_deadline },
      );
      if (!result.ok) {
        setCreateError(result.message ?? "期間の作成に失敗しました。");
        return;
      }
      await load();
      setCreated(`${rangeLabel(range)} を作成しました。`);
    } finally {
      setCreating(false);
    }
  };

  return (
    <ShiftLayout title="シフト期間" wide>
      <Show when={error()}>
        <div class={styles.error}>
          <ErrorAlert>{error()}</ErrorAlert>
        </div>
      </Show>

      <div class={styles.columns}>
        <div>
          <Show
            when={!loading()}
            fallback={<p class={styles.hint}>読み込み中…</p>}
          >
            <Show when={periods()}>
              {(list) => (
                <Show
                  when={list().length > 0}
                  fallback={
                    <div class={styles.empty}>
                      <p class={styles.emptyTitle}>まだ期間がありません。</p>
                      <p>
                        最初の期間を作成すると、スタッフが希望を入力できるようになります。
                      </p>
                    </div>
                  }
                >
                  <div class={styles.tableBox}>
                    <table class={styles.table}>
                      <thead>
                        <tr>
                          <th scope="col">期間</th>
                          <th scope="col">状態</th>
                          <th scope="col">希望の締切</th>
                          <th scope="col">
                            <span class={styles.srOnly}>操作</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        <For each={list()}>
                          {(period) => (
                            <tr>
                              <th scope="row" class={styles.period}>
                                <WorkDate date={period.start_date} />〜
                                <wbr />
                                <WorkDate date={period.end_date} />
                              </th>
                              <td>
                                <Badge
                                  kind={PERIOD_STATUS_BADGE[period.status]}
                                >
                                  {PERIOD_STATUS_LABEL[period.status]}
                                </Badge>
                              </td>
                              <td class={styles.deadline}>
                                {formatDeadline(period.submission_deadline)}
                              </td>
                              <td class={styles.action}>
                                <A
                                  href={`/periods/${period.id}`}
                                  class={styles.open}
                                  aria-label={`${rangeLabel(period)}を開く`}
                                >
                                  開く
                                </A>
                              </td>
                            </tr>
                          )}
                        </For>
                      </tbody>
                    </table>
                  </div>
                </Show>
              )}
            </Show>
          </Show>
          <p class={styles.settingsRow}>
            <A href="/settings" class={styles.settingsLink}>
              ポジション・パターン・必要人数の設定
            </A>
          </p>
        </div>

        <Panel title="期間を作成">
          <div class={styles.form}>
            <label class={styles.formLabel} for="cover-date">
              期間に含まれる日
              <input
                id="cover-date"
                type="date"
                class={styles.dateInput}
                value={coverDate()}
                disabled={creating()}
                onInput={(e) => changeDate(setCoverDate, e.currentTarget.value)}
              />
            </label>
            <Show
              when={bounds()}
              fallback={<p class={styles.hint}>日付を選んでください。</p>}
            >
              {(range) => (
                <p class={styles.hint}>
                  {rangeLabel(range())} の半月分を作成します。
                </p>
              )}
            </Show>
            <label class={styles.formLabel} for="deadline-date">
              希望提出の締切
              <input
                id="deadline-date"
                type="date"
                class={styles.dateInput}
                value={deadline()}
                disabled={creating()}
                onInput={(e) => changeDate(setDeadline, e.currentTarget.value)}
              />
            </label>
            <p class={styles.hint}>
              選んだ日の終わりが締切です。作成すると、スタッフが希望を入力できるようになります。
            </p>
            <Show when={createError()}>
              <ErrorAlert>{createError()}</ErrorAlert>
            </Show>
            <Button
              disabled={creating() || !bounds() || deadlineMs() === null}
              onClick={create}
            >
              作成する
            </Button>
            {/* Always in the DOM, so that filling it is announced. */}
            <p class={styles.created} role="status">
              {created()}
            </p>
          </div>
        </Panel>
      </div>
    </ShiftLayout>
  );
}

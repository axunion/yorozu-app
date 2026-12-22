import { A, useParams } from "@solidjs/router";
import type {
  AvailabilityEntryResponse,
  AvailabilitySubmissionResponse,
  SchedulePeriodResponse,
} from "@yorozu/core";
import { periodDates } from "@yorozu/core";
import { apiFetch, jsonFetch } from "@yorozu/core/client";
import { Button, Card, ErrorAlert } from "@yorozu/ui";
import { createSignal, For, onMount, Show } from "solid-js";
import { createStore } from "solid-js/store";
import Badge from "../components/Badge";
import WorkDate from "../components/WorkDate";
import ShiftLayout from "../layouts/ShiftLayout";
import {
  formatDateTime,
  formatDeadline,
  formatMinutes,
  formatWorkDate,
  parseMinutes,
  weekdayOf,
} from "../lib/format";
import styles from "./AvailabilityPage.module.css";

type Kind = "none" | "available" | "day_off";

type DayChoice = {
  work_date: string;
  kind: Kind;
  /** Minutes from the business date's 00:00, as the API stores them. */
  start_minutes: number;
  end_minutes: number;
  /** Filled in by 前の期間からコピー and not saved or touched since. */
  copied: boolean;
};

const CHOICES = [
  ["none", "未定"],
  ["available", "勤務可"],
  ["day_off", "休み"],
] as const satisfies readonly (readonly [Kind, string])[];

/** What a submission is summed up as, unanswered days last. */
const COUNTED = [CHOICES[1], CHOICES[2], CHOICES[0]];

const DEFAULT_START = 540; // 09:00
const DEFAULT_END = 1020; // 17:00

/** An end at or past midnight cannot be typed into <input type="time">. */
const isOvernight = (day: DayChoice) => day.end_minutes >= 1440;

export default function AvailabilityPage() {
  const params = useParams<{ periodId: string }>();
  const [period, setPeriod] = createSignal<SchedulePeriodResponse | null>(null);
  const [days, setDays] = createStore<DayChoice[]>([]);
  const [error, setError] = createSignal("");
  const [message, setMessage] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [loading, setLoading] = createSignal(true);
  /** What the API holds: null until it is known, "none" before any save. */
  const [status, setStatus] = createSignal<
    AvailabilitySubmissionResponse["status"] | "none" | null
  >(null);
  /** The submission just made, while its confirmation is on screen. */
  const [receipt, setReceipt] =
    createSignal<AvailabilitySubmissionResponse | null>(null);
  const [closed, setClosed] = createSignal(false);
  const [previousPeriodId, setPreviousPeriodId] = createSignal("");
  const [copying, setCopying] = createSignal(false);

  onMount(async () => {
    const periodResult = await apiFetch<SchedulePeriodResponse>(
      `/api/shift/periods/${params.periodId}`,
    );
    if (!periodResult.ok || !periodResult.data) {
      setError(periodResult.message ?? "期間の取得に失敗しました。");
      setLoading(false);
      return;
    }
    setPeriod(periodResult.data);
    setClosed(periodResult.data.status !== "collecting");

    // The list is newest first, so the first period starting earlier than
    // this one is the one to copy from.
    const periods =
      await apiFetch<SchedulePeriodResponse[]>("/api/shift/periods");
    if (periods.ok && periods.data) {
      const start = periodResult.data.start_date;
      const previous = periods.data.find(
        (candidate) => candidate.start_date < start,
      );
      setPreviousPeriodId(previous?.id ?? "");
    }

    const submission = await apiFetch<AvailabilitySubmissionResponse>(
      `/api/shift/availability/${params.periodId}/me`,
    );
    if (!submission.ok || !submission.data) {
      // No form: saving replaces the whole submission, so an empty one here
      // would erase the answers that failed to load.
      setError(submission.message ?? "希望の取得に失敗しました。");
      setLoading(false);
      return;
    }
    const { id, entries } = submission.data;
    // The API answers with an id-less draft for a member who has saved nothing.
    setStatus(id ? submission.data.status : "none");

    setDays(
      periodDates(periodResult.data.start_date, periodResult.data.end_date).map(
        (work_date) => {
          const entry = entries.find((e) => e.work_date === work_date);
          return {
            work_date,
            kind: entry?.kind ?? "none",
            start_minutes: entry?.start_minutes ?? DEFAULT_START,
            end_minutes: entry?.end_minutes ?? DEFAULT_END,
            copied: false,
          };
        },
      ),
    );
    setLoading(false);
  });

  /**
   * Updates one field of one row in place. Replacing the whole row object
   * would make <For> — which keys by reference — tear down and rebuild that
   * row's DOM, so a time input would lose focus on every keystroke.
   */
  const update = (index: number, patch: Partial<DayChoice>) => {
    // 「保存しました」 stops being true of the form with the next change.
    setMessage("");
    setDays(index, { copied: false, ...patch });
  };

  /**
   * Prefills the form from the previous period, matched by weekday — the
   * substitute for standing weekday availability rules, which v1 does not
   * store. Nothing is saved until the member presses a save button.
   */
  const copyPrevious = async () => {
    const id = previousPeriodId();
    if (!id) return;
    setError("");
    setMessage("");
    setCopying(true);
    try {
      const result = await apiFetch<AvailabilitySubmissionResponse>(
        `/api/shift/availability/${id}/me`,
      );
      if (!result.ok) {
        setError(result.message ?? "前の期間の取得に失敗しました。");
        return;
      }

      const byWeekday = new Map<number, AvailabilityEntryResponse>();
      for (const entry of result.data?.entries ?? []) {
        const weekday = weekdayOf(entry.work_date);
        if (!byWeekday.has(weekday)) byWeekday.set(weekday, entry);
      }
      if (byWeekday.size === 0) {
        setMessage("前の期間には入力がありませんでした。");
        return;
      }

      days.forEach((day, index) => {
        const entry = byWeekday.get(weekdayOf(day.work_date));
        if (!entry) return;
        setDays(index, {
          kind: entry.kind,
          start_minutes: entry.start_minutes ?? DEFAULT_START,
          end_minutes: entry.end_minutes ?? DEFAULT_END,
          copied: true,
        });
      });
      setMessage(
        "前の期間の内容を曜日ごとに入れました。まだ保存されていません。",
      );
    } finally {
      setCopying(false);
    }
  };

  const isInvalid = (day: DayChoice) =>
    day.kind === "available" && day.end_minutes <= day.start_minutes;

  const hasInvalid = () => days.some(isInvalid);

  // A submission with every day 未定 tells the manager nothing; a draft may
  // still be empty.
  const count = (kind: Kind) => days.filter((day) => day.kind === kind).length;
  const allUndecided = () => count("none") === days.length;

  const blockedReason = () => {
    if (hasInvalid()) return "終了が開始より後になっていない日があります。";
    return allUndecided()
      ? "すべての日が未定のため提出できません。下書き保存はできます。"
      : "";
  };

  /**
   * Nothing changes under a request in flight: its outcome is told from the
   * form, which has to still be what was sent.
   */
  const locked = () => closed() || saving() || copying();

  const save = async (submit: boolean) => {
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const entries = days
        .filter((day) => day.kind !== "none")
        .map((day) =>
          day.kind === "day_off"
            ? { work_date: day.work_date, kind: "day_off" as const }
            : {
                work_date: day.work_date,
                kind: "available" as const,
                start_minutes: day.start_minutes,
                end_minutes: day.end_minutes,
              },
        );

      const result = await jsonFetch<AvailabilitySubmissionResponse>(
        `/api/shift/availability/${params.periodId}/me`,
        "PUT",
        { submit, entries },
      );
      if (!result.ok) {
        setError(result.message ?? "保存に失敗しました。");
        return;
      }
      const withdrawn = !submit && status() === "submitted";
      setStatus(submit ? "submitted" : "draft");
      setDays({ from: 0, to: days.length - 1 }, "copied", false);
      if (submit) {
        setReceipt(result.data ?? null);
        receiptHeading?.focus();
      } else {
        setMessage(
          withdrawn
            ? "下書きを保存しました。提出は取り消されました。"
            : "下書きを保存しました。",
        );
      }
    } finally {
      setSaving(false);
    }
  };

  let receiptHeading: HTMLHeadingElement | undefined;
  let periodHeading: HTMLHeadingElement | undefined;

  /** The period whose form is on screen, open or read-only. */
  const editing = () => (status() && !receipt() ? period() : null);

  const backToEditing = () => {
    setReceipt(null);
    periodHeading?.focus();
  };

  return (
    <ShiftLayout title="希望シフトの提出" backHref="/" backLabel="マイシフト">
      <Show when={error() && !editing()}>
        <ErrorAlert>{error()}</ErrorAlert>
      </Show>

      <Show when={loading()}>
        <p class={styles.loading}>読み込み中…</p>
      </Show>

      <Show when={receipt()}>
        {(done) => (
          <Card class={styles.receipt}>
            <h2
              class={styles.receiptTitle}
              tabindex="-1"
              ref={(el) => {
                receiptHeading = el;
              }}
            >
              希望を提出しました
            </h2>
            <Show when={done().submitted_at}>
              {(at) => (
                <p class={styles.receiptTime}>
                  提出日時 <strong>{formatDateTime(at())}</strong>
                </p>
              )}
            </Show>
            <ul class={styles.receiptCounts} aria-label="提出した内容">
              <For each={COUNTED}>
                {([kind, label]) => (
                  <li>
                    <span>{label}</span>
                    <strong>{count(kind)}日</strong>
                  </li>
                )}
              </For>
            </ul>
            <p class={styles.receiptHint}>
              受付中は何度でも直せます。シフトが公開されるとマイシフトに表示されます。
            </p>
            <div class={styles.receiptActions}>
              <Button variant="secondary" onClick={backToEditing}>
                内容を修正する
              </Button>
              <A href="/" class={styles.homeLink}>
                マイシフトに戻る
              </A>
            </div>
          </Card>
        )}
      </Show>

      <Show when={editing()}>
        {(current) => (
          <>
            <div class={styles.head}>
              <h2
                class={styles.period}
                tabindex="-1"
                ref={(el) => {
                  periodHeading = el;
                }}
              >
                <WorkDate date={current().start_date} />〜
                <WorkDate date={current().end_date} />
              </h2>
              <Show
                when={status() === "submitted"}
                fallback={
                  <Badge kind="missing">
                    {status() === "draft" && !closed() ? "下書き" : "未提出"}
                  </Badge>
                }
              >
                <Badge kind="published">提出済み</Badge>
              </Show>
              <p class={styles.deadline}>
                締切 {formatDeadline(current().submission_deadline)}
              </p>
            </div>

            <Show when={closed()}>
              <p class={styles.closed}>
                この期間の希望受付は締め切られています。内容は確認のみ可能です。
              </p>
            </Show>
            <Show when={!closed() && status() === "submitted"}>
              <p class={styles.submitted}>
                提出済みの希望を直しています。下書き保存すると提出が取り消されます。直し終えたら「提出する」を押してください。
              </p>
            </Show>

            <Show when={!closed() && previousPeriodId()}>
              <div class={styles.copyRow}>
                <Button
                  variant="ghost"
                  disabled={locked()}
                  onClick={copyPrevious}
                >
                  前の期間からコピー
                </Button>
                <span class={styles.copyHint}>
                  曜日ごとに前の期間の内容を写します。保存するまで確定しません。
                </span>
              </div>
            </Show>

            <div class={styles.progress}>
              <span>
                入力済み <strong>{days.length - count("none")}</strong> /{" "}
                {days.length}日
              </span>
              <span>未定 {count("none")}日</span>
            </div>

            <ul
              class={styles.dayList}
              classList={{ [`${styles.readOnly}`]: closed() }}
            >
              <For each={days}>
                {(day, index) => (
                  <li
                    class={styles.day}
                    classList={{
                      [`${styles.dayOff}`]: day.kind === "day_off",
                      [`${styles.dayCopied}`]: day.copied,
                    }}
                  >
                    <div class={styles.dayHead}>
                      <WorkDate date={day.work_date} />
                      <Show when={day.copied}>
                        <span class={styles.copied}>コピー（未保存）</span>
                      </Show>
                    </div>

                    <fieldset class={styles.choices}>
                      <legend class={styles.srOnly}>
                        {formatWorkDate(day.work_date)}の希望
                      </legend>
                      <For each={CHOICES}>
                        {([kind, label]) => (
                          <button
                            type="button"
                            class={styles.choice}
                            aria-pressed={day.kind === kind}
                            disabled={locked()}
                            onClick={() => update(index(), { kind })}
                          >
                            {label}
                          </button>
                        )}
                      </For>
                    </fieldset>

                    <Show when={day.kind === "available"}>
                      <Show
                        when={!isOvernight(day)}
                        fallback={
                          <div class={styles.times}>
                            {/* A band ending at or past midnight has no
                              <input type="time"> representation, so it is
                              shown as stored and re-entered deliberately. */}
                            <span class={styles.overnight}>
                              {formatMinutes(day.start_minutes)}–
                              {formatMinutes(day.end_minutes)}
                            </span>
                            <Show when={!closed()}>
                              <button
                                type="button"
                                class={styles.reenter}
                                disabled={locked()}
                                onClick={() =>
                                  update(index(), {
                                    start_minutes: DEFAULT_START,
                                    end_minutes: DEFAULT_END,
                                  })
                                }
                              >
                                入力し直す
                              </button>
                            </Show>
                          </div>
                        }
                      >
                        <div class={styles.times}>
                          <label class={styles.timeLabel}>
                            <span class={styles.timeName} aria-hidden="true">
                              開始
                            </span>
                            <input
                              type="time"
                              aria-label={`${formatWorkDate(day.work_date)}の開始時刻`}
                              class={styles.time}
                              value={formatMinutes(day.start_minutes)}
                              disabled={locked()}
                              onInput={(e) =>
                                update(index(), {
                                  start_minutes: parseMinutes(
                                    e.currentTarget.value,
                                  ),
                                })
                              }
                            />
                          </label>
                          <span class={styles.to} aria-hidden="true">
                            〜
                          </span>
                          <label class={styles.timeLabel}>
                            <span class={styles.timeName} aria-hidden="true">
                              終了
                            </span>
                            <input
                              type="time"
                              aria-label={`${formatWorkDate(day.work_date)}の終了時刻`}
                              class={styles.time}
                              value={formatMinutes(day.end_minutes)}
                              disabled={locked()}
                              onInput={(e) =>
                                update(index(), {
                                  end_minutes: parseMinutes(
                                    e.currentTarget.value,
                                  ),
                                })
                              }
                            />
                          </label>
                          <Show when={isInvalid(day)}>
                            <span class={styles.invalid}>
                              終了は開始より後にしてください
                            </span>
                          </Show>
                        </div>
                      </Show>
                    </Show>
                  </li>
                )}
              </For>
            </ul>

            <Show when={!closed()}>
              <div class={styles.bar}>
                {/* Here rather than on top: the buttons that cause them are
                    pressed with the top of the list scrolled away. */}
                <Show when={error()}>
                  <div class={styles.barError}>
                    <ErrorAlert>{error()}</ErrorAlert>
                  </div>
                </Show>
                {/* Always in the DOM: a live region added to the page after
                    the fact is not announced. */}
                <p class={styles.message} role="status">
                  {message()}
                </p>
                <Show when={blockedReason()}>
                  <p id="availability-blocked" class={styles.blocked}>
                    {blockedReason()}
                  </p>
                </Show>
                <div class={styles.actions}>
                  <Button
                    variant="secondary"
                    disabled={locked() || hasInvalid()}
                    onClick={() => save(false)}
                  >
                    下書き保存
                  </Button>
                  <Button
                    aria-describedby={
                      blockedReason() ? "availability-blocked" : undefined
                    }
                    disabled={locked() || Boolean(blockedReason())}
                    onClick={() => save(true)}
                  >
                    提出する
                  </Button>
                </div>
              </div>
            </Show>
          </>
        )}
      </Show>
    </ShiftLayout>
  );
}

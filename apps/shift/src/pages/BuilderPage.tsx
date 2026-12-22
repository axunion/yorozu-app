import { useParams } from "@solidjs/router";
import type {
  PositionResponse,
  ScheduleResponse,
  ShiftMemberResponse,
  ShiftPatternResponse,
  ShiftResponse,
} from "@yorozu/core";
import {
  availabilityWarnings,
  type CoverageRow,
  coverage,
  estimatedLaborCost,
  laborWarnings,
  memberLabel,
  periodDates,
  workedMinutes,
} from "@yorozu/core";
import { apiFetch, jsonFetch } from "@yorozu/core/client";
import { Button, ConfirmDialog, ErrorAlert } from "@yorozu/ui";
import {
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  onMount,
  Show,
} from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type { UpdateShift } from "../components/AssignmentRow";
import Badge from "../components/Badge";
import CostSummary from "../components/CostSummary";
import DateRail from "../components/DateRail";
import NonSubmitters from "../components/NonSubmitters";
import type { NewShift } from "../components/PositionGroup";
import ScheduleDay from "../components/ScheduleDay";
import WarningIcon from "../components/WarningIcon";
import WarningsPanel from "../components/WarningsPanel";
import ShiftLayout from "../layouts/ShiftLayout";
import { downloadCsv } from "../lib/download";
import {
  formatDeadline,
  formatMinutes,
  formatWorkDate,
  PERIOD_STATUS_LABEL,
} from "../lib/format";
import { staffingOf } from "../lib/staffing";
import styles from "./BuilderPage.module.css";

const STATUS_BADGE = {
  collecting: "accepting",
  building: "building",
  published: "published",
} as const;

export default function BuilderPage() {
  const params = useParams<{ periodId: string }>();
  // A store, so a reload updates the rows in place: replacing them would drop
  // the keyboard out of the field that was just edited.
  const [state, setState] = createStore<{ schedule: ScheduleResponse | null }>({
    schedule: null,
  });
  const schedule = () => state.schedule;
  const [members, setMembers] = createSignal<ShiftMemberResponse[]>([]);
  const [positions, setPositions] = createSignal<PositionResponse[]>([]);
  const [patterns, setPatterns] = createSignal<ShiftPatternResponse[]>([]);
  const [error, setError] = createSignal("");
  const [loadError, setLoadError] = createSignal("");
  const [positionsError, setPositionsError] = createSignal("");
  const [rosterError, setRosterError] = createSignal("");
  const [shiftError, setShiftError] = createSignal("");
  const [notice, setNotice] = createSignal("");
  const [loading, setLoading] = createSignal(true);
  const [busy, setBusy] = createSignal(false);
  const [selectedDate, setSelectedDate] = createSignal("");
  let dayHeading: HTMLHeadingElement | undefined;

  const loadSchedule = async () => {
    const result = await apiFetch<ScheduleResponse>(
      `/api/shift/schedule/${params.periodId}`,
    );
    if (!result.ok || !result.data) {
      setLoadError(result.message ?? "シフトの取得に失敗しました。");
      return;
    }
    setLoadError("");
    setState("schedule", reconcile(result.data));
  };

  onMount(async () => {
    const [roster, positionList, patternList] = await Promise.all([
      apiFetch<ShiftMemberResponse[]>("/api/shift/members"),
      apiFetch<PositionResponse[]>("/api/shift/positions"),
      apiFetch<ShiftPatternResponse[]>("/api/shift/templates/patterns"),
      loadSchedule(),
    ]);
    if (roster.ok && roster.data) setMembers(roster.data);
    else setRosterError(roster.message ?? "スタッフの取得に失敗しました。");
    if (positionList.ok && positionList.data) setPositions(positionList.data);
    else {
      setPositionsError(
        positionList.message ?? "ポジションの取得に失敗しました。",
      );
    }
    if (patternList.ok && patternList.data) setPatterns(patternList.data);
    // Once, on opening: a later reload must not move the manager off the day
    // they are filling just because it is no longer the first short one.
    setSelectedDate(
      coverageRows().find((row) => row.assigned < row.required)?.work_date ??
        dates()[0] ??
        "",
    );
    setLoading(false);
  });

  /** Offline, every request fails with the same words: say them once. */
  const errors = () =>
    [
      ...new Set([error(), loadError(), positionsError(), rosterError()]),
    ].filter(Boolean);

  const memberById = createMemo(() => new Map(members().map((m) => [m.id, m])));
  const positionById = createMemo(
    () => new Map(positions().map((p) => [p.id, p])),
  );

  const nameOf = (memberId: string) => {
    const member = memberById().get(memberId);
    return member ? memberLabel(member) : "不明なスタッフ";
  };

  const positionNameOf = (positionId: string | null) =>
    (positionId ? positionById().get(positionId)?.name : undefined) ?? "";

  const dates = createMemo(() => {
    const period = schedule()?.period;
    return period ? periodDates(period.start_date, period.end_date) : [];
  });

  const shifts = () => schedule()?.shifts ?? [];

  const coverageRows = createMemo(() =>
    coverage(shifts(), schedule()?.requirements ?? [], dates()),
  );

  const shiftsByDate = createMemo(() => {
    const grouped = new Map<string, ShiftResponse[]>();
    for (const shift of shifts()) {
      const list = grouped.get(shift.work_date);
      if (list) list.push(shift);
      else grouped.set(shift.work_date, [shift]);
    }
    return grouped;
  });

  const coverageByDate = createMemo(() => {
    const grouped = new Map<string, CoverageRow[]>();
    for (const row of coverageRows()) {
      const list = grouped.get(row.work_date);
      if (list) list.push(row);
      else grouped.set(row.work_date, [row]);
    }
    return grouped;
  });

  /** The roster keyed the way the domain functions expect it. */
  const profiles = createMemo(() =>
    members().map(({ id, hourly_wage, weekly_cap_minutes, is_minor }) => ({
      member_id: id,
      hourly_wage,
      weekly_cap_minutes,
      is_minor,
    })),
  );

  const warnings = createMemo(() => [
    ...laborWarnings(shifts(), profiles()),
    ...availabilityWarnings(shifts(), schedule()?.submissions ?? []),
  ]);

  const cost = createMemo(() => estimatedLaborCost(shifts(), profiles()));

  /** Members with no submitted submission — who the manager still needs. */
  const nonSubmitters = createMemo(() => {
    const submitted = new Set(
      (schedule()?.submissions ?? [])
        .filter((s) => s.status === "submitted")
        .map((s) => s.member_id),
    );
    return members().filter((m) => !submitted.has(m.id));
  });

  // One write at a time, each followed by its reload: a PATCH replaces the
  // whole shift, so its body has to be built on the previous write's result.
  let queue: Promise<unknown> = Promise.resolve();

  const write = (
    run: () => Promise<{ ok: boolean; message?: string }>,
    report: (message: string) => void,
  ): Promise<boolean> => {
    // On the press, not when its turn comes: a refusal that lands in between
    // has not been read yet.
    setError("");
    setShiftError("");
    setNotice("");
    const result = queue.then(async () => {
      setBusy(true);
      try {
        const result = await run();
        if (!result.ok) {
          report(result.message ?? "更新に失敗しました。");
          return false;
        }
        await loadSchedule();
        return true;
      } finally {
        setBusy(false);
      }
    });
    queue = result;
    return result;
  };

  const staffing = createMemo(() => staffingOf(coverageRows()));

  const railDays = createMemo(() => {
    const warningCounts = new Map<string, number>();
    for (const { work_date } of warnings()) {
      if (!work_date) continue;
      warningCounts.set(work_date, (warningCounts.get(work_date) ?? 0) + 1);
    }
    return dates().map((workDate) => {
      const rows = coverageByDate().get(workDate);
      return {
        workDate,
        staffing: rows ? staffingOf(rows) : null,
        warnings: warningCounts.get(workDate) ?? 0,
      };
    });
  });

  const dayWarnings = createMemo(() =>
    warnings().filter((warning) => warning.work_date === selectedDate()),
  );

  // A refusal belongs to the day it happened on.
  createEffect(on(selectedDate, () => setShiftError("")));

  const neighbour = (offset: number) =>
    dates()[dates().indexOf(selectedDate()) + offset];

  /** From the side panel, which sits below the day on a narrow screen. */
  const openDay = (workDate: string) => {
    setSelectedDate(workDate);
    dayHeading?.focus();
  };

  const stepTo = (workDate: string) => {
    setSelectedDate(workDate);
    // At either end the button just pressed is disabled, which drops focus.
    if (workDate === dates()[0] || workDate === dates().at(-1)) {
      dayHeading?.focus();
    }
  };

  const title = () => {
    const period = schedule()?.period;
    return period
      ? `${formatWorkDate(period.start_date)}〜${formatWorkDate(period.end_date)}`
      : "シフト作成";
  };

  /** Names the day when the manager has left it before the refusal came. */
  const reportOn = (workDate: string) => (message: string) =>
    setShiftError(
      message && workDate !== selectedDate()
        ? `${formatWorkDate(workDate)}：${message}`
        : message,
    );

  const addShift = (shift: NewShift) => {
    const work_date = selectedDate();
    return write(
      () =>
        jsonFetch<ShiftResponse>("/api/shift/shifts", "POST", {
          ...shift,
          period_id: params.periodId,
          work_date,
        }),
      reportOn(work_date),
    );
  };

  const updateShift: UpdateShift = (shiftId, patch) =>
    write(async () => {
      const shift = shifts().find((s) => s.id === shiftId);
      if (!shift) return { ok: false, message: "シフトが見つかりません。" };
      const { id: _, ...current } = shift;
      const saved = { ...current, ...patch(shift) };
      const result = await jsonFetch(
        `/api/shift/shifts/${shiftId}`,
        "PATCH",
        saved,
      );
      // Kept even if the reload fails, or the next edit would send the old
      // values back.
      if (result.ok) {
        setState("schedule", "shifts", (s) => s.id === shiftId, saved);
      }
      return result;
    }, reportOn(selectedDate()));

  /** The button that opened the dialog is gone, and focus with it. */
  const focusDay = () => dayHeading?.focus({ preventScroll: true });

  const deleteShift = async (shiftId: string) => {
    const deleted = await write(
      () => apiFetch(`/api/shift/shifts/${shiftId}`, { method: "DELETE" }),
      reportOn(selectedDate()),
    );
    if (deleted) setTimeout(focusDay);
  };

  const transition = async (action: "close-submissions" | "publish") => {
    const done = await write(
      () =>
        jsonFetch(
          `/api/shift/periods/${params.periodId}/${action}`,
          "POST",
          {},
        ),
      setError,
    );
    if (done) {
      setTimeout(focusDay);
      setNotice(
        action === "publish"
          ? "公開しました。スタッフの画面に表示されます。このあとの修正もすぐに反映されます。"
          : "希望の受付を締め切りました。スタッフは希望を変更できなくなりました。",
      );
    }
  };

  const closeDescription = () =>
    `${
      nonSubmitters().length > 0
        ? `未提出のスタッフが${nonSubmitters().length}名います。`
        : ""
    }締め切ると、スタッフは希望を変更できなくなります。`;

  const publishDescription = () =>
    `${
      staffing().short > 0 ? `不足が${staffing().short}人分あります。` : ""
    }公開すると、スタッフが自分のシフトを見られるようになります。公開後も修正できます。`;

  const exportCsv = () => {
    const period = schedule()?.period;
    if (!period) return;
    downloadCsv(
      [
        "日付",
        "スタッフ",
        "メールアドレス",
        "ポジション",
        "開始",
        "終了",
        "休憩(分)",
        "実働(分)",
      ],
      shifts().map((shift) => [
        shift.work_date,
        nameOf(shift.member_id),
        // Beside the name: unique when names collide or are unset.
        memberById().get(shift.member_id)?.email ?? "",
        positionNameOf(shift.position_id),
        formatMinutes(shift.start_minutes),
        formatMinutes(shift.end_minutes),
        shift.break_minutes,
        workedMinutes(shift),
      ]),
      `shifts-${period.start_date}_${period.end_date}.csv`,
    );
  };

  return (
    <ShiftLayout
      wide
      title={title()}
      titleAside={
        <Show when={!loading() && schedule()}>
          {(data) => (
            <>
              <Badge kind={STATUS_BADGE[data().period.status]}>
                {PERIOD_STATUS_LABEL[data().period.status]}
              </Badge>
              <span class={styles.submissions}>
                <Show when={members().length > 0}>
                  提出 {members().length - nonSubmitters().length} /{" "}
                  {members().length}名　
                </Show>
                締切 {formatDeadline(data().period.submission_deadline)}
              </span>
              <div class={styles.actions}>
                <Show when={staffing().short > 0}>
                  <Badge kind="shortage">{`不足 計 ${staffing().short}`}</Badge>
                </Show>
                <Show when={members().length > 0 && warnings().length > 0}>
                  <Badge kind="warning">
                    <WarningIcon />
                    確認 {warnings().length}
                  </Badge>
                </Show>
                <Button
                  variant="ghost"
                  disabled={shifts().length === 0}
                  onClick={exportCsv}
                >
                  CSV出力
                </Button>
                <Show when={data().period.status === "collecting"}>
                  <ConfirmDialog
                    triggerLabel="希望を締め切る"
                    triggerVariant="primary"
                    triggerSize="md"
                    triggerDisabled={busy()}
                    title="希望の受付を締め切りますか？"
                    description={closeDescription()}
                    confirmLabel="締め切る"
                    confirmVariant="primary"
                    onConfirm={() => transition("close-submissions")}
                  />
                </Show>
                <Show when={data().period.status === "building"}>
                  <ConfirmDialog
                    triggerLabel="公開する"
                    triggerVariant="primary"
                    triggerSize="md"
                    triggerDisabled={busy()}
                    title="シフトを公開しますか？"
                    description={publishDescription()}
                    confirmLabel="公開する"
                    confirmVariant="primary"
                    onConfirm={() => transition("publish")}
                  />
                </Show>
              </div>
            </>
          )}
        </Show>
      }
      backHref="/"
      backLabel="期間一覧"
    >
      <For each={errors()}>
        {(message) => (
          <div class={styles.error}>
            <ErrorAlert>{message}</ErrorAlert>
          </div>
        )}
      </For>
      <p class={styles.notice} role="status">
        {notice()}
      </p>

      <Show
        when={!loading()}
        fallback={<p class={styles.empty}>読み込み中…</p>}
      >
        <Show
          when={schedule()}
          fallback={
            <Show when={!loadError()}>
              <p class={styles.empty}>期間が見つかりません。</p>
            </Show>
          }
        >
          {(data) => (
            <div class={styles.panes}>
              <div class={styles.rail}>
                <DateRail
                  days={railDays()}
                  selected={selectedDate()}
                  onSelect={setSelectedDate}
                />
              </div>

              <ScheduleDay
                workDate={selectedDate()}
                headingRef={(el) => {
                  dayHeading = el;
                }}
                previous={neighbour(-1)}
                next={neighbour(1)}
                onSelectDay={stepTo}
                shifts={shiftsByDate().get(selectedDate()) ?? []}
                coverage={coverageByDate().get(selectedDate()) ?? []}
                members={members()}
                submissions={data().submissions ?? []}
                positions={positions()}
                positionsKnown={!positionsError()}
                patterns={patterns()}
                nameOf={nameOf}
                warnings={dayWarnings()}
                error={shiftError()}
                onAdd={addShift}
                onUpdate={updateShift}
                onDelete={deleteShift}
                busy={busy()}
              />

              {/* Every panel reads the roster: without it they would call
                  everyone submitted and every shift unpriced. */}
              <Show when={members().length > 0}>
                <div class={styles.side}>
                  <WarningsPanel
                    warnings={warnings()}
                    nameOf={nameOf}
                    onOpenDay={openDay}
                  />
                  <NonSubmitters
                    names={nonSubmitters().map(memberLabel)}
                    collecting={data().period.status === "collecting"}
                  />
                  <CostSummary
                    cost={cost()}
                    shifts={shifts()}
                    workDate={selectedDate()}
                    nameOf={nameOf}
                  />
                </div>
              </Show>
            </div>
          )}
        </Show>
      </Show>
    </ShiftLayout>
  );
}

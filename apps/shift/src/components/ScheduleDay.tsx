import {
  type AvailabilitySubmissionLike,
  type CoverageRow,
  type DayAvailability,
  dayAvailability,
  type PositionResponse,
  type ShiftMemberResponse,
  type ShiftPatternResponse,
  type ShiftResponse,
} from "@yorozu/core";
import { Button, ErrorAlert } from "@yorozu/ui";
import {
  type ComponentProps,
  createEffect,
  createMemo,
  createSignal,
  For,
  on,
  Show,
} from "solid-js";
import { formatHours } from "../lib/format";
import { staffingOf, totalMinutes } from "../lib/staffing";
import type { ShiftWarning } from "../lib/warnings";
import type { NewShift } from "./AddShiftForm";
import type { UpdateShift } from "./AssignmentRow";
import Badge from "./Badge";
import CoverageTimeline from "./CoverageTimeline";
import PositionGroup from "./PositionGroup";
import styles from "./ScheduleDay.module.css";
import WorkDate from "./WorkDate";

/**
 * One business date: what the day needs, then who is on it, position by
 * position. Coverage and warnings come in already computed — this component
 * only decides how they read.
 */
export default function ScheduleDay(props: {
  workDate: string;
  headingRef: (el: HTMLHeadingElement) => void;
  /** The neighbouring days, undefined at either end of the period. */
  previous: string | undefined;
  next: string | undefined;
  onSelectDay: (workDate: string) => void;
  shifts: ShiftResponse[];
  coverage: CoverageRow[];
  warnings: ShiftWarning[];
  members: ShiftMemberResponse[];
  submissions: AvailabilitySubmissionLike[];
  positions: PositionResponse[];
  /** False when they failed to load, which is not the same as having none. */
  positionsKnown: boolean;
  patterns: ShiftPatternResponse[];
  nameOf: (memberId: string) => string;
  error: string;
  onAdd: (shift: NewShift) => Promise<boolean>;
  onUpdate: UpdateShift;
  onDelete: (shiftId: string) => void;
  busy: boolean;
}) {
  const [requested, setRequested] = createSignal<CoverageRow>();
  createEffect(
    on(
      () => props.workDate,
      () => setRequested(undefined),
      { defer: true },
    ),
  );
  const staffSelects = new Map<string, HTMLSelectElement>();

  const staffing = () => staffingOf(props.coverage);

  /** What each member asked for on this date. */
  const availability = createMemo(
    () =>
      new Map(
        props.members.map((member) => [
          member.id,
          dayAvailability(props.submissions, member.id, props.workDate),
        ]),
      ),
  );
  const dayOf = (memberId: string): DayAvailability =>
    availability().get(memberId) ??
    dayAvailability(props.submissions, memberId, props.workDate);

  const warningsOf = (memberId: string) =>
    props.warnings.filter((warning) => warning.member_id === memberId);

  const positionIds = createMemo(
    () => new Set(props.positions.map((p) => p.id)),
  );
  const positionNameOf = (positionId: string) =>
    props.positions.find((p) => p.id === positionId)?.name ??
    (props.positionsKnown ? "使っていないポジション" : "ポジション不明");

  /** No position, or one that has since been retired. */
  const others = createMemo(() =>
    props.shifts.filter(
      (shift) => !shift.position_id || !positionIds().has(shift.position_id),
    ),
  );

  const fill = (row: CoverageRow) => {
    // A copy, so pressing the same band again counts as a new request.
    setRequested({ ...row });
    staffSelects.get(row.position_id)?.focus();
  };

  // A function: a conditional written in the prop itself would be compiled to
  // a memo, created anew by every read from an event handler.
  const requestedIn = (positionId: string | null) => {
    const row = requested();
    return row?.position_id === positionId ? row : undefined;
  };

  /** A position's group: its own props, and what every group is given. */
  const Group = (
    own: Pick<
      ComponentProps<typeof PositionGroup>,
      "title" | "addLabel" | "tone" | "canAdd" | "positionId" | "shifts"
    >,
  ) => (
    <PositionGroup
      {...own}
      workDate={props.workDate}
      coverage={props.coverage.filter(
        (row) => row.position_id === own.positionId,
      )}
      members={props.members}
      patterns={props.patterns}
      warningsOf={warningsOf}
      dayOf={dayOf}
      nameOf={props.nameOf}
      requested={requestedIn(own.positionId)}
      onRequestDone={() => setRequested(undefined)}
      staffRef={(el) => {
        if (own.positionId) staffSelects.set(own.positionId, el);
      }}
      onAdd={props.onAdd}
      onUpdate={props.onUpdate}
      onDelete={props.onDelete}
      busy={props.busy}
    />
  );

  return (
    <section class={styles.day} aria-label="割り当て">
      <div class={styles.head}>
        <Button
          variant="ghost"
          size="sm"
          class={styles.step}
          aria-label="前の日"
          disabled={!props.previous}
          onClick={() => props.previous && props.onSelectDay(props.previous)}
        >
          ‹
        </Button>
        <h2
          class={styles.date}
          tabindex="-1"
          aria-live="polite"
          aria-atomic="true"
          ref={props.headingRef}
        >
          <WorkDate date={props.workDate} />
          の割り当て
        </h2>
        <Button
          variant="ghost"
          size="sm"
          class={styles.step}
          aria-label="次の日"
          disabled={!props.next}
          onClick={() => props.next && props.onSelectDay(props.next)}
        >
          ›
        </Button>
        <span class={styles.totals}>
          <Show when={staffing().short > 0}>
            <Badge kind="shortage">不足 {staffing().short}</Badge>
          </Show>
          <Show when={staffing().surplus > 0}>
            <Badge kind="surplus">過剰 {staffing().surplus}</Badge>
          </Show>
          実働 計 {formatHours(totalMinutes(props.shifts))}
        </span>
      </div>

      <Show when={props.error}>
        <div class={styles.error}>
          <ErrorAlert>{props.error}</ErrorAlert>
        </div>
      </Show>

      <Show
        when={props.coverage.length > 0}
        fallback={
          <p class={styles.hint}>この曜日の必要人数は設定されていません。</p>
        }
      >
        <CoverageTimeline
          rows={props.coverage}
          positionNameOf={positionNameOf}
          canFill={(id) => positionIds().has(id)}
          onFill={fill}
        />
      </Show>
      <Show when={props.patterns.length === 0}>
        <p class={styles.hint}>
          設定画面でシフトパターンを登録すると、1回の操作で追加できます。
        </p>
      </Show>

      <For each={props.positions}>
        {(position, index) => (
          <Group
            title={position.name}
            addLabel={position.name}
            tone={index()}
            canAdd
            positionId={position.id}
            shifts={props.shifts.filter((s) => s.position_id === position.id)}
          />
        )}
      </For>
      <Show when={props.positions.length === 0 || others().length > 0}>
        <Group
          title={props.positions.length === 0 ? "シフト" : "その他のポジション"}
          addLabel="シフト"
          canAdd={props.positionsKnown && props.positions.length === 0}
          positionId={null}
          shifts={others()}
        />
      </Show>
    </section>
  );
}

import type {
  CoverageRow,
  DayAvailability,
  ShiftMemberResponse,
  ShiftPatternResponse,
  ShiftResponse,
} from "@yorozu/core";
import { createUniqueId, For, Show } from "solid-js";
import { formatBand } from "../lib/format";
import type { ShiftWarning } from "../lib/warnings";
import AddShiftForm, { type Band, type NewShift } from "./AddShiftForm";
import AssignmentRow, { type UpdateShift } from "./AssignmentRow";
import styles from "./PositionGroup.module.css";

/** One position's assignments on the day, and the form that adds another. */
export default function PositionGroup(props: {
  title: string;
  /** What the add form's labels call this group. */
  addLabel: string;
  positionId: string | null;
  workDate: string;
  /** False for leftovers of retired positions, which take no new shifts. */
  canAdd: boolean;
  /** Picks the dot's colour; the name beside it carries the meaning. */
  tone?: number;
  coverage: CoverageRow[];
  shifts: ShiftResponse[];
  members: ShiftMemberResponse[];
  patterns: ShiftPatternResponse[];
  warningsOf: (memberId: string) => ShiftWarning[];
  dayOf: (memberId: string) => DayAvailability;
  nameOf: (memberId: string) => string;
  /** The band pressed on the timeline, to be filled next. */
  requested: Band | undefined;
  onRequestDone: () => void;
  staffRef: (el: HTMLSelectElement) => void;
  onAdd: (shift: NewShift) => Promise<boolean>;
  onUpdate: UpdateShift;
  onDelete: (shiftId: string) => void;
  busy: boolean;
}) {
  const id = createUniqueId();
  return (
    <section class={styles.group} aria-labelledby={id}>
      <div class={styles.head}>
        <h3 id={id} class={styles.title} data-tone={props.tone}>
          {props.title}
        </h3>
        <Show when={props.coverage.length > 0}>
          <span class={styles.required}>
            必要{" "}
            {props.coverage
              .map((row) => `${formatBand(row)} ${row.required}人`)
              .join(" ／ ")}
          </span>
        </Show>
      </div>

      <Show
        when={props.shifts.length > 0}
        fallback={<p class={styles.empty}>まだ誰も入っていません。</p>}
      >
        <div class={styles.columns} aria-hidden="true">
          <span>スタッフ</span>
          <span>時間</span>
          <span>休憩</span>
          <span class={styles.right}>実働</span>
          <span>本人の希望</span>
          <span>確認</span>
          <span />
        </div>
        <ul class={styles.rows}>
          <For each={props.shifts}>
            {(shift) => (
              <AssignmentRow
                shift={shift}
                members={props.members}
                warnings={props.warningsOf(shift.member_id)}
                dayOf={props.dayOf}
                nameOf={props.nameOf}
                onUpdate={props.onUpdate}
                onDelete={props.onDelete}
                busy={props.busy}
              />
            )}
          </For>
        </ul>
      </Show>

      {/* A form per day: a half-made choice does not follow the manager. */}
      <Show when={props.canAdd && props.workDate} keyed>
        <AddShiftForm
          addLabel={props.addLabel}
          positionId={props.positionId}
          coverage={props.coverage}
          members={props.members}
          patterns={props.patterns}
          dayOf={props.dayOf}
          nameOf={props.nameOf}
          requested={props.requested}
          onRequestDone={props.onRequestDone}
          staffRef={props.staffRef}
          onAdd={props.onAdd}
          busy={props.busy}
        />
      </Show>
    </section>
  );
}

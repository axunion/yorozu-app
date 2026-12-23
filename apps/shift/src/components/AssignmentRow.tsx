import {
  type DayAvailability,
  type ShiftMemberResponse,
  type ShiftResponse,
  workedMinutes,
} from "@yorozu/core";
import { ConfirmDialog } from "@yorozu/ui";
import { For, Show } from "solid-js";
import { availabilityLabel } from "../lib/availability";
import {
  formatBreak,
  formatHours,
  formatMinutes,
  formatWorkDate,
} from "../lib/format";
import {
  breakChoices,
  endChoices,
  startChoices,
  withStart,
} from "../lib/timeChoices";
import { type ShiftWarning, WARNING_LABEL } from "../lib/warnings";
import styles from "./AssignmentRow.module.css";
import CommitSelect, { MinuteOptions } from "./CommitSelect";
import StaffOptions from "./StaffOptions";
import WarningIcon from "./WarningIcon";

export type ShiftPatch = Partial<
  Pick<
    ShiftResponse,
    "member_id" | "start_minutes" | "end_minutes" | "break_minutes"
  >
>;

/**
 * Takes the change as a function of the shift, because an earlier edit may
 * still be saving: it runs on the shift as that edit leaves it.
 */
export type UpdateShift = (
  shiftId: string,
  patch: (shift: ShiftResponse) => ShiftPatch,
) => Promise<boolean>;

/** One person's shift, saved field by field as it is changed. */
export default function AssignmentRow(props: {
  shift: ShiftResponse;
  members: ShiftMemberResponse[];
  /** The member's for the day; the domain does not say which shift. */
  warnings: ShiftWarning[];
  dayOf: (memberId: string) => DayAvailability;
  nameOf: (memberId: string) => string;
  onUpdate: UpdateShift;
  onDelete: (shiftId: string) => void;
  busy: boolean;
}) {
  const name = () => props.nameOf(props.shift.member_id);
  const day = () => props.dayOf(props.shift.member_id);
  const update = (patch: (shift: ShiftResponse) => ShiftPatch) =>
    props.onUpdate(props.shift.id, patch);

  return (
    <li
      class={styles.row}
      aria-label={`${name()} ${formatMinutes(props.shift.start_minutes)}–${formatMinutes(
        props.shift.end_minutes,
      )}`}
    >
      <span class={styles.staff}>
        <CommitSelect
          pauseKeys
          aria-label={`${name()}の担当スタッフ`}
          value={props.shift.member_id}
          onCommit={(member_id) => update(() => ({ member_id }))}
        >
          <Show
            when={!props.members.some((m) => m.id === props.shift.member_id)}
          >
            <option value={props.shift.member_id}>{name()}</option>
          </Show>
          <StaffOptions
            members={props.members}
            selected={props.shift.member_id}
            dayOf={props.dayOf}
            nameOf={props.nameOf}
          />
        </CommitSelect>
      </span>
      <span class={styles.time}>
        <CommitSelect
          pauseKeys
          aria-label={`${name()}の開始時刻`}
          value={String(props.shift.start_minutes)}
          onCommit={(value) =>
            update((shift) => withStart(Number(value), shift))
          }
        >
          <MinuteOptions
            choices={startChoices(props.shift.start_minutes)}
            value={props.shift.start_minutes}
            format={formatMinutes}
          />
        </CommitSelect>
        <span aria-hidden="true">〜</span>
        <CommitSelect
          pauseKeys
          aria-label={`${name()}の終了時刻`}
          value={String(props.shift.end_minutes)}
          onCommit={(value) => update(() => ({ end_minutes: Number(value) }))}
        >
          <MinuteOptions
            choices={endChoices(
              props.shift.start_minutes,
              props.shift.end_minutes,
            )}
            value={props.shift.end_minutes}
            format={formatMinutes}
          />
        </CommitSelect>
      </span>
      <span class={styles.break}>
        <span class={styles.fieldName} aria-hidden="true">
          休憩
        </span>
        <CommitSelect
          pauseKeys
          aria-label={`${name()}の休憩`}
          value={String(props.shift.break_minutes)}
          onCommit={(value) => update(() => ({ break_minutes: Number(value) }))}
        >
          <MinuteOptions
            choices={breakChoices(props.shift.break_minutes)}
            value={props.shift.break_minutes}
            format={formatBreak}
          />
        </CommitSelect>
      </span>
      <span class={styles.worked}>
        <span class={styles.fieldName}>実働</span>
        {formatHours(workedMinutes(props.shift))}
      </span>
      <span
        class={styles.wish}
        classList={{ [`${styles.off}`]: day().kind === "day_off" }}
      >
        <span class={styles.fieldName}>希望</span>
        <For each={availabilityLabel(day()).split(" ")}>
          {(part) => <span class={styles.wishPart}>{part} </span>}
        </For>
      </span>
      <span class={styles.warnings}>
        <For each={[...new Set(props.warnings.map((w) => w.code))]}>
          {(code) => (
            <span class={styles.warning}>
              <WarningIcon />
              <span>{WARNING_LABEL[code]}</span>
            </span>
          )}
        </For>
        <Show when={props.shift.note}>
          {(note) => <span class={styles.note}>{note()}</span>}
        </Show>
      </span>
      <span class={styles.delete}>
        <ConfirmDialog
          triggerLabel="削除"
          triggerVariant="ghost"
          triggerDisabled={props.busy}
          aria-label={`${formatWorkDate(props.shift.work_date)}の${name()}のシフトを削除`}
          title="シフトの削除"
          description={`${formatWorkDate(props.shift.work_date)}の${name()}のシフトを削除しますか？`}
          confirmLabel="削除する"
          onConfirm={() => props.onDelete(props.shift.id)}
        />
      </span>
    </li>
  );
}

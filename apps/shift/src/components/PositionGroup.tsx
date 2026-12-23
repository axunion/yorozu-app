import type {
  CoverageRow,
  DayAvailability,
  ShiftMemberResponse,
  ShiftPatternResponse,
  ShiftResponse,
} from "@yorozu/core";
import { Button } from "@yorozu/ui";
import {
  createEffect,
  createSignal,
  createUniqueId,
  For,
  on,
  Show,
} from "solid-js";
import { formatBreak, formatMinutes } from "../lib/format";
import {
  breakChoices,
  endChoices,
  startChoices,
  withStart,
} from "../lib/timeChoices";
import type { ShiftWarning } from "../lib/warnings";
import AssignmentRow, { type UpdateShift } from "./AssignmentRow";
import CommitSelect, { MinuteOptions } from "./CommitSelect";
import styles from "./PositionGroup.module.css";
import StaffOptions from "./StaffOptions";

export type NewShift = {
  member_id: string;
  position_id: string | null;
  start_minutes: number;
  end_minutes: number;
  break_minutes: number;
};

type Band = { start_minutes: number; end_minutes: number };

const DEFAULT_BAND: Band = { start_minutes: 540, end_minutes: 1020 };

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
  const [memberId, setMemberId] = createSignal("");
  const [custom, setCustom] = createSignal<Band>();
  const [breakMinutes, setBreakMinutes] = createSignal(0);
  let staff: HTMLSelectElement | undefined;

  const reset = () => {
    setMemberId("");
    setCustom(undefined);
    setBreakMinutes(0);
  };
  // A half-made choice does not follow the manager to the next day.
  createEffect(on(() => props.workDate, reset, { defer: true }));

  /** The time being added: chosen, pressed, or else the first gap to fill. */
  const band = (): Band =>
    custom() ??
    props.requested ??
    props.coverage.find((row) => row.assigned < row.required) ??
    props.patterns[0] ??
    DEFAULT_BAND;

  const setStart = (start_minutes: number) => {
    setCustom(withStart(start_minutes, band()));
  };
  const setEnd = (end_minutes: number) => {
    setCustom({ start_minutes: band().start_minutes, end_minutes });
  };

  // Pressing a band is the newer word on what time to add.
  createEffect(
    on(
      () => props.requested,
      (requested) => {
        if (requested) setCustom(undefined);
      },
    ),
  );

  const add = async ({ start_minutes, end_minutes }: Band) => {
    const member = memberId();
    const date = props.workDate;
    const time = custom();
    const rest = breakMinutes();
    const request = props.requested;
    const focused = document.activeElement;
    const added = await props.onAdd({
      member_id: member,
      position_id: props.positionId,
      start_minutes,
      end_minutes,
      break_minutes: breakMinutes(),
    });
    // The manager may have moved on to the next one meanwhile.
    const untouched =
      memberId() === member &&
      props.workDate === date &&
      custom() === time &&
      breakMinutes() === rest;
    if (!added || !untouched) return;
    reset();
    // Only the band this add filled: one pressed since, or one waiting in
    // another position, is still to fill.
    if (request && props.requested === request) props.onRequestDone();
    // The pressed button is disabled again; the next person starts here, unless
    // the manager has already gone somewhere else.
    const active = document.activeElement;
    if (active === focused || active === document.body) staff?.focus();
  };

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
              .map(
                (row) =>
                  `${formatMinutes(row.start_minutes)}–${formatMinutes(row.end_minutes)} ${row.required}人`,
              )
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

      <Show when={props.canAdd}>
        <div class={styles.adder}>
          <div class={styles.fields}>
            <span class={styles.staff}>
              <CommitSelect
                aria-label={`${props.addLabel}に追加するスタッフ`}
                value={memberId()}
                ref={(el) => {
                  staff = el;
                  props.staffRef(el);
                }}
                onCommit={(value) => {
                  setMemberId(value);
                }}
              >
                <option value="" selected={memberId() === ""}>
                  スタッフを選ぶ
                </option>
                <StaffOptions
                  members={props.members}
                  selected={memberId()}
                  dayOf={props.dayOf}
                  nameOf={props.nameOf}
                />
              </CommitSelect>
            </span>
            <span class={styles.time}>
              <CommitSelect
                aria-label={`${props.addLabel}に追加する開始時刻`}
                value={String(band().start_minutes)}
                onCommit={(value) => setStart(Number(value))}
              >
                <MinuteOptions
                  choices={startChoices(band().start_minutes)}
                  value={band().start_minutes}
                  format={formatMinutes}
                />
              </CommitSelect>
              <span aria-hidden="true">〜</span>
              <CommitSelect
                aria-label={`${props.addLabel}に追加する終了時刻`}
                value={String(band().end_minutes)}
                onCommit={(value) => setEnd(Number(value))}
              >
                <MinuteOptions
                  choices={endChoices(band().start_minutes, band().end_minutes)}
                  value={band().end_minutes}
                  format={formatMinutes}
                />
              </CommitSelect>
            </span>
            <span class={styles.break}>
              <span aria-hidden="true">休憩</span>
              <CommitSelect
                aria-label={`${props.addLabel}に追加する休憩`}
                value={String(breakMinutes())}
                onCommit={(value) => {
                  setBreakMinutes(Number(value));
                }}
              >
                <MinuteOptions
                  choices={breakChoices(breakMinutes())}
                  value={breakMinutes()}
                  format={formatBreak}
                />
              </CommitSelect>
            </span>
            <Button
              variant="secondary"
              size="sm"
              aria-label={`${props.addLabel}に追加`}
              disabled={props.busy || !memberId()}
              onClick={() => add(band())}
            >
              この時間で追加
            </Button>
          </div>
          <Show when={props.patterns.length > 0}>
            <div class={styles.patterns}>
              <span class={styles.hint}>パターンで追加</span>
              <For each={props.patterns}>
                {(pattern) => (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${props.addLabel}に${pattern.name}で追加`}
                    disabled={props.busy || !memberId()}
                    onClick={() => add(pattern)}
                  >
                    {pattern.name} {formatMinutes(pattern.start_minutes)}–
                    {formatMinutes(pattern.end_minutes)}
                  </Button>
                )}
              </For>
            </div>
          </Show>
        </div>
      </Show>
    </section>
  );
}

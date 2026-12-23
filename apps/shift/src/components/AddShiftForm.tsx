import type {
  CoverageRow,
  DayAvailability,
  ShiftMemberResponse,
  ShiftPatternResponse,
} from "@yorozu/core";
import { Button } from "@yorozu/ui";
import { createEffect, createSignal, For, on, Show } from "solid-js";
import { formatBand, formatBreak, formatMinutes } from "../lib/format";
import { isShort } from "../lib/staffing";
import {
  breakChoices,
  endChoices,
  startChoices,
  withStart,
} from "../lib/timeChoices";
import CommitSelect, { MinuteSelect } from "./CommitSelect";
import styles from "./PositionGroup.module.css";
import StaffOptions from "./StaffOptions";

export type NewShift = {
  member_id: string;
  position_id: string | null;
  start_minutes: number;
  end_minutes: number;
  break_minutes: number;
};

export type Band = { start_minutes: number; end_minutes: number };

const DEFAULT_BAND: Band = { start_minutes: 540, end_minutes: 1020 };

/** Adds a shift to one position on one day. Holds the choices made so far. */
export default function AddShiftForm(props: {
  /** What the labels call the position. */
  addLabel: string;
  positionId: string | null;
  coverage: CoverageRow[];
  members: ShiftMemberResponse[];
  patterns: ShiftPatternResponse[];
  dayOf: (memberId: string) => DayAvailability;
  nameOf: (memberId: string) => string;
  /** The band pressed on the timeline, to be filled next. */
  requested: Band | undefined;
  onRequestDone: () => void;
  staffRef: (el: HTMLSelectElement) => void;
  onAdd: (shift: NewShift) => Promise<boolean>;
  busy: boolean;
}) {
  const [memberId, setMemberId] = createSignal("");
  const [custom, setCustom] = createSignal<Band>();
  const [breakMinutes, setBreakMinutes] = createSignal(0);
  let staff: HTMLSelectElement | undefined;

  const reset = () => {
    setMemberId("");
    setCustom(undefined);
    setBreakMinutes(0);
  };

  /** The time being added: chosen, pressed, or else the first gap to fill. */
  const band = (): Band =>
    custom() ??
    props.requested ??
    props.coverage.find(isShort) ??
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
      memberId() === member && custom() === time && breakMinutes() === rest;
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
          <MinuteSelect
            aria-label={`${props.addLabel}に追加する開始時刻`}
            value={band().start_minutes}
            choices={startChoices(band().start_minutes)}
            format={formatMinutes}
            onCommit={setStart}
          />
          <span aria-hidden="true">〜</span>
          <MinuteSelect
            aria-label={`${props.addLabel}に追加する終了時刻`}
            value={band().end_minutes}
            choices={endChoices(band().start_minutes, band().end_minutes)}
            format={formatMinutes}
            onCommit={setEnd}
          />
        </span>
        <span class={styles.break}>
          <span aria-hidden="true">休憩</span>
          <MinuteSelect
            aria-label={`${props.addLabel}に追加する休憩`}
            value={breakMinutes()}
            choices={breakChoices(breakMinutes())}
            format={formatBreak}
            onCommit={(minutes) => {
              setBreakMinutes(minutes);
            }}
          />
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
                {pattern.name} {formatBand(pattern)}
              </Button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

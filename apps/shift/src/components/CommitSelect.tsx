import { createEffect, For, type JSX, onCleanup, untrack } from "solid-js";
import styles from "./CommitSelect.module.css";

/** How long the arrow keys have to rest before their choice counts as made. */
const KEY_PAUSE_MS = 700;

/**
 * A native select that hands each choice to the caller at once, then settles
 * on the value the caller holds: after a refusal that is the old one, which
 * the browser has already moved away from.
 *
 * Many browsers change a closed select on every arrow press. Where a choice is
 * saved, `pauseKeys` makes one from the keyboard wait for a pause or for the
 * focus to leave: the values passed on the way are not choices.
 */
export default function CommitSelect(props: {
  "aria-label": string;
  value: string;
  onCommit: (value: string) => unknown;
  pauseKeys?: boolean;
  ref?: (el: HTMLSelectElement) => void;
  children: JSX.Element;
}) {
  let select: HTMLSelectElement | undefined;
  let pending = 0;
  let byKeyboard = false;
  let waiting: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  // A choice still on its way is newer than whatever the page holds, so an
  // earlier one landing or being refused must not pull the select back.
  const show = (value: string) => {
    if (select && pending === 0 && waiting === undefined) select.value = value;
  };

  // After the options exist: they are built one by one, and the browser picks
  // among a partial list as it goes.
  createEffect(() => {
    show(props.value);
  });

  const commit = async (value: string) => {
    pending += 1;
    try {
      await props.onCommit(value);
    } finally {
      pending -= 1;
      show(props.value);
    }
  };

  const flush = () => {
    clearTimeout(timer);
    const value = waiting;
    waiting = undefined;
    if (value === undefined) return;
    // Back where it started, with nothing on its way that says otherwise.
    if (pending === 0 && value === props.value) return;
    commit(value);
  };

  const choose = (value: string) => {
    clearTimeout(timer);
    if (props.pauseKeys && byKeyboard) {
      waiting = value;
      timer = setTimeout(flush, KEY_PAUSE_MS);
    } else {
      waiting = undefined;
      commit(value);
    }
  };

  onCleanup(flush);

  return (
    <select
      class={styles.select}
      aria-label={props["aria-label"]}
      ref={(el) => {
        select = el;
        props.ref?.(el);
      }}
      onKeyDown={() => {
        byKeyboard = true;
      }}
      onPointerDown={() => {
        byKeyboard = false;
      }}
      onChange={(e) => choose(e.currentTarget.value)}
      onBlur={flush}
    >
      {props.children}
    </select>
  );
}

/**
 * Options for a value held in minutes. `selected` only seeds a new option:
 * CommitSelect owns the choice from then on.
 */
function MinuteOptions(props: {
  choices: number[];
  value: number;
  format: (minutes: number) => string;
}) {
  return (
    <For each={props.choices}>
      {(minutes) => (
        <option
          value={minutes}
          selected={untrack(() => minutes === props.value)}
        >
          {props.format(minutes)}
        </option>
      )}
    </For>
  );
}

/** A CommitSelect over times or lengths, held in minutes. */
export function MinuteSelect(props: {
  "aria-label": string;
  value: number;
  choices: number[];
  format: (minutes: number) => string;
  onCommit: (minutes: number) => unknown;
  pauseKeys?: boolean;
}) {
  return (
    <CommitSelect
      aria-label={props["aria-label"]}
      value={String(props.value)}
      onCommit={(value) => props.onCommit(Number(value))}
      pauseKeys={props.pauseKeys}
    >
      <MinuteOptions
        choices={props.choices}
        value={props.value}
        format={props.format}
      />
    </CommitSelect>
  );
}

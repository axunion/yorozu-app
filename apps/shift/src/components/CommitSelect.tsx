import { createEffect, For, type JSX, untrack } from "solid-js";
import styles from "./CommitSelect.module.css";

/**
 * A native select that hands each choice to the caller at once, then settles
 * on the value the caller holds: after a refusal that is the old one, which
 * the browser has already moved away from.
 */
export default function CommitSelect(props: {
  "aria-label": string;
  value: string;
  onCommit: (value: string) => unknown;
  ref?: (el: HTMLSelectElement) => void;
  children: JSX.Element;
}) {
  let select: HTMLSelectElement | undefined;
  let pending = 0;

  // A choice still on its way is newer than whatever the page holds, so an
  // earlier one landing or being refused must not pull the select back.
  const show = (value: string) => {
    if (select && pending === 0) select.value = value;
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

  return (
    <select
      class={styles.select}
      aria-label={props["aria-label"]}
      ref={(el) => {
        select = el;
        props.ref?.(el);
      }}
      onChange={(e) => commit(e.currentTarget.value)}
    >
      {props.children}
    </select>
  );
}

/**
 * Options for a value held in minutes. `selected` only seeds a new option:
 * CommitSelect owns the choice from then on.
 */
export function MinuteOptions(props: {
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

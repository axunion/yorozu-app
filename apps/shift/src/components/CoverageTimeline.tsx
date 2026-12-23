import type { CoverageRow } from "@yorozu/core";
import { createMemo, For, Index, Show } from "solid-js";
import { formatBand } from "../lib/format";
import { isShort } from "../lib/staffing";
import a11y from "../styles/a11y.module.css";
import styles from "./CoverageTimeline.module.css";

const TICK = 120;

/** The share of the axis that 「不足 1」 takes up on a phone. */
const LABEL_SHARE = 0.21;

type Axis = { from: number; to: number };

/**
 * Bands of one position on as few lines as keep their labels apart. A worded
 * band counts as at least its label's width, so a short one next to another
 * gets a line of its own instead of covering it.
 */
function stack(rows: CoverageRow[], axis: Axis): CoverageRow[][] {
  const label = (axis.to - axis.from) * LABEL_SHARE;
  const isMet = (row: CoverageRow) => row.assigned === row.required;
  const lines: { rows: CoverageRow[]; end: number }[] = [];
  const worded = rows
    .filter((row) => !isMet(row))
    .sort((a, b) => a.start_minutes - b.start_minutes);
  for (const row of worded) {
    const start = Math.min(row.start_minutes, axis.to - label);
    const end = Math.max(row.end_minutes, start + label);
    const free = lines.find((line) => line.end <= start);
    if (free) {
      free.rows.push(row);
      free.end = end;
    } else {
      lines.push({ rows: [row], end });
    }
  }
  // Met bands paint nothing, so they can share the first line with anything.
  const [first = [], ...rest] = lines.map((line) => line.rows);
  const shared = [...first, ...rows.filter(isMet)].sort(
    (a, b) => a.start_minutes - b.start_minutes,
  );
  return [shared, ...rest];
}

const stateOf = (row: CoverageRow) =>
  isShort(row) ? "shortage" : row.assigned > row.required ? "surplus" : "met";

const difference = (row: CoverageRow) => {
  const count = row.assigned - row.required;
  if (count === 0) return "";
  return count < 0 ? `不足 ${-count}` : `過剰 ${count}`;
};

/**
 * The day's required bands against the clock, one lane per position. Only a
 * gap is painted: an empty lane is what "enough people" looks like.
 */
export default function CoverageTimeline(props: {
  rows: CoverageRow[];
  positionNameOf: (positionId: string) => string;
  /** Whether the day has a form for this position; retired ones do not. */
  canFill: (positionId: string) => boolean;
  onFill: (row: CoverageRow) => void;
}) {
  const from = () =>
    Math.floor(Math.min(...props.rows.map((r) => r.start_minutes)) / TICK) *
    TICK;
  const to = () =>
    Math.ceil(Math.max(...props.rows.map((r) => r.end_minutes)) / TICK) * TICK;
  const percent = (minutes: number) =>
    `${((minutes - from()) / (to() - from())) * 100}%`;
  const ticks = () =>
    Array.from(
      { length: (to() - from()) / TICK + 1 },
      (_, i) => from() + i * TICK,
    );

  const lines = createMemo(() =>
    [...new Set(props.rows.map((r) => r.position_id))].flatMap((positionId) =>
      stack(
        props.rows.filter((r) => r.position_id === positionId),
        { from: from(), to: to() },
      ).map((rows, index) => ({ rows, name: index === 0 ? positionId : null })),
    ),
  );

  const label = (row: CoverageRow) =>
    `${props.positionNameOf(row.position_id)} ${formatBand(row)} 必要${row.required}人・配置${row.assigned}人`;

  const extent = (row: CoverageRow) => ({
    // Kept inside the day even when its label is wider than its hours.
    left: `min(${percent(row.start_minutes)}, 100% - var(--label-width))`,
    width: `calc(${percent(row.end_minutes)} - ${percent(row.start_minutes)})`,
  });

  return (
    <div class={styles.timeline}>
      <div class={styles.axis} aria-hidden="true">
        <For each={ticks()}>
          {(minutes) => (
            <span class={styles.tick} style={{ left: percent(minutes) }}>
              {minutes / 60}
            </span>
          )}
        </For>
      </div>
      <ul class={styles.lanes} aria-label="人員の過不足">
        {/* Keyed by index: each save makes new rows, and the bars should stay. */}
        <Index each={lines()}>
          {(line) => (
            <Index each={line().rows}>
              {(row, index) => (
                <li
                  class={index === 0 ? styles.lane : styles.sameLane}
                  classList={{
                    [`${styles.firstLane}`]: index === 0 && !!line().name,
                  }}
                >
                  <Show when={index === 0 && line().name}>
                    {(id) => (
                      <span class={styles.name} aria-hidden="true">
                        <span>{props.positionNameOf(id())}</span>
                      </span>
                    )}
                  </Show>
                  <span class={styles.track}>
                    <Show
                      when={isShort(row()) && props.canFill(row().position_id)}
                      fallback={
                        <span
                          class={styles[stateOf(row())]}
                          style={extent(row())}
                        >
                          <span class={a11y.srOnly}>{label(row())} </span>
                          {difference(row())}
                        </span>
                      }
                    >
                      <button
                        type="button"
                        class={`${styles.shortage} ${styles.fill}`}
                        style={extent(row())}
                        onClick={() => props.onFill(row())}
                      >
                        <span class={a11y.srOnly}>{label(row())} </span>
                        {difference(row())}
                      </button>
                    </Show>
                  </span>
                </li>
              )}
            </Index>
          )}
        </Index>
      </ul>
    </div>
  );
}

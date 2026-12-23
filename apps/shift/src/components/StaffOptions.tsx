import type { DayAvailability, ShiftMemberResponse } from "@yorozu/core";
import { createMemo, For, Show, untrack } from "solid-js";
import { AVAILABILITY_KINDS, bandsLabel } from "../lib/availability";

/**
 * Members grouped by what they asked for that day, best fit first. Nobody is
 * left out: a day-off request is shown last, not hidden, because a manager
 * may have agreed the change with the member.
 */
export default function StaffOptions(props: {
  members: ShiftMemberResponse[];
  selected: string;
  dayOf: (memberId: string) => DayAvailability;
  nameOf: (memberId: string) => string;
}) {
  // The chosen option drops its hours: it is what the closed select shows,
  // and a row already prints the request beside it.
  const label = (id: string) => {
    const bands = id === props.selected ? "" : bandsLabel(props.dayOf(id));
    return bands ? `${props.nameOf(id)}（${bands}）` : props.nameOf(id);
  };

  return (
    <For each={AVAILABILITY_KINDS}>
      {([kind, title]) => {
        const group = createMemo(() =>
          props.members.filter((m) => props.dayOf(m.id).kind === kind),
        );
        return (
          <Show when={group().length > 0}>
            <optgroup label={`${title}（${group().length}名）`}>
              <For each={group()}>
                {(member) => (
                  <option
                    value={member.id}
                    selected={untrack(() => member.id === props.selected)}
                  >
                    {label(member.id)}
                  </option>
                )}
              </For>
            </optgroup>
          </Show>
        );
      }}
    </For>
  );
}

import { fireEvent, render, screen } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CommitSelect from "./CommitSelect";

const renderSelect = (
  onCommit: (value: string) => unknown,
  pauseKeys = true,
) => {
  const view = render(() => (
    <CommitSelect
      aria-label="終了"
      value="a"
      onCommit={onCommit}
      pauseKeys={pauseKeys}
    >
      <option value="a">A</option>
      <option value="b">B</option>
      <option value="c">C</option>
    </CommitSelect>
  ));
  return {
    ...view,
    select: screen.getByLabelText("終了") as HTMLSelectElement,
  };
};

/** What a browser does for an arrow press on a closed select. */
const arrowTo = (select: HTMLSelectElement, value: string) => {
  fireEvent.keyDown(select, { key: "ArrowDown" });
  fireEvent.change(select, { target: { value } });
};

describe("CommitSelect", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hands over only the value the arrow keys rest on", () => {
    const onCommit = vi.fn();
    const { select } = renderSelect(onCommit);

    arrowTo(select, "b");
    vi.advanceTimersByTime(300);
    arrowTo(select, "c");
    vi.advanceTimersByTime(300);
    expect(onCommit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    fireEvent.blur(select);

    expect(onCommit.mock.calls).toEqual([["c"]]);
  });

  it("hands over nothing when the keys come back to where they started", () => {
    const onCommit = vi.fn();
    const { select } = renderSelect(onCommit);

    arrowTo(select, "b");
    arrowTo(select, "a");
    fireEvent.blur(select);

    expect(onCommit).not.toHaveBeenCalled();
  });

  it("takes a pointer's choice at once, even after the keyboard", () => {
    const onCommit = vi.fn();
    const { select } = renderSelect(onCommit);

    arrowTo(select, "b");
    fireEvent.pointerDown(select);
    fireEvent.change(select, { target: { value: "c" } });
    expect(onCommit.mock.calls).toEqual([["c"]]);

    vi.advanceTimersByTime(1000);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("goes back to the held value when a keyboard choice is refused", async () => {
    const { select } = renderSelect(async () => false);

    arrowTo(select, "b");
    expect(select.value).toBe("b");
    await vi.advanceTimersByTimeAsync(1000);

    expect(select.value).toBe("a");
  });

  it("does not lose a waiting choice when it goes away", () => {
    const onCommit = vi.fn();
    const { select, unmount } = renderSelect(onCommit);

    arrowTo(select, "b");
    unmount();

    expect(onCommit.mock.calls).toEqual([["b"]]);
  });

  it("does not wait where nothing is saved", () => {
    const onCommit = vi.fn();
    const { select } = renderSelect(onCommit, false);

    arrowTo(select, "b");

    expect(onCommit.mock.calls).toEqual([["b"]]);
  });
});

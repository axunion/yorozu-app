# apps/shift — Design

Design language for the shift-management SPA. Same section shape as
[apps/admin/DESIGN.md](../admin/DESIGN.md) and
[apps/order/DESIGN.md](../order/DESIGN.md), plus a Screens section.

Tokens live in `src/styles/shift-tokens.css`, imported **only** from
`src/main.tsx`. Everything not overridden there comes from
`@yorozu/ui/styles/tokens.css`.

## 1. Visual Theme & Atmosphere

A back-of-house tool, not a customer surface. Two very different sittings share
it: a staff member tapping through a fortnight of days on a phone between
shifts, and a manager building a schedule on a laptop with a spreadsheet's worth
of information on screen.

The register is therefore admin's — calm, dense, businesslike — rather than
the order app's warm hospitality. What separates it from admin is hue: indigo
on a faintly warm grey ground instead of admin's blue on cool slate, so a person
with both open in tabs never mistakes one for the other.

Nothing here is decorative. A shift grid earns its screen by being scannable:
the eye should land on what is *missing* (an unstaffed band, an unsubmitted
member) before it reads anything else.

## 2. Color Palette & Roles

| Role | Token | Value | Use |
|---|---|---|---|
| Primary | `--color-primary` | `#3f37b8` | Primary action, links, selected choice, focus ring |
| Primary hover / active | `--color-primary-hover` / `-active` | `#2f2894` / `#241e75` | Interaction states; hover is also the text on primary subtle |
| Primary subtle | `--color-primary-subtle` | `#ecebfa` | Selected choice or day background |
| Background | `--color-background` | `#f5f5f2` | Page ground |
| Surface / sunken | `--color-surface` / `--color-surface-sunken` | `#ffffff` / `#ebebe6` | Panels, inputs / table headings, days off |
| Foreground | `--color-foreground` | `#1c1c1a` | Primary text |
| Muted / subtle | `--color-muted-foreground` / `--color-subtle-foreground` | `#595953` / `#85857d` | Secondary text / placeholders |
| Border / input | `--color-border` / `--color-input` | `#e0e0da` / `#85857d` | Dividers and quiet buttons / field outlines (3:1 on every ground) |

**Net-new roles** (not in the shared base). Each colour has one job:

| Role | Tokens | Meaning |
|---|---|---|
| Shortage | `--color-shortage-solid` / `-solid-foreground` / `-bg` / `-fg` / `-border` | Fewer people scheduled than required |
| Surplus | `--color-surplus-bg` / `-fg` / `-border` | More people than required |
| Warning triangle | `--color-warning-mark` | The `WarningIcon` fill, never text |
| Position dot | `--color-position-first` / `-second` / `-other` | Marks the builder's first and second position; the rest share the third. Always beside the name |
| Weekend | `--color-saturday` / `--color-sunday` | The weekday initial of a date, nothing else |

A solid red fill means shortage and only shortage: it is the strongest mark on
the builder, so nothing else may compete with it. Surplus is a blue-grey rather
than green: a surplus is *information*, not success, and colouring it green
would tell a manager they had done something right by overstaffing. Green
(the shared success role) announces a finished action and nothing else. Every
state is worded as well as coloured: 不足 2, 過剰 1, 充足, 未提出.

Labour-law warnings use the shared warning role. They are advisory — never
render them as errors, and never let one block a save.

## 3. Typography Rules

Inherited from the base scale. Three rules specific to this app:

- **Times and dates are tabular.** Any element showing `09:00–17:00`, worked
  hours, a headcount, or a yen figure sets `font-variant-numeric: tabular-nums`,
  so columns of them line up down a grid. That includes the secondary line, not
  just the band itself.
- **A member's own time is the largest text in its row** (`--text-xl`). It is
  what they open マイシフト for; the date, hours and break stay smaller.
- **A date is never bare.** Always render through `formatWorkDate` so the
  weekday is present: `9/1(火)`. Half the errors in scheduling are somebody
  reading the wrong day of the week.

## 4. Component Stylings

- **Choice buttons** (未定 / 勤務可 / 休み) — a `fieldset` of `aria-pressed`
  buttons, not a radiogroup: a real ARIA radiogroup needs roving tabindex that
  adds nothing here.
  The cost is that every button is its own tab stop, so a keyboard user pays
  three stops per day rather than one — acceptable at three choices, and the
  reason not to grow the group. Selected state is a border and background
  change, never colour alone.
- **Time inputs** — native `<input type="time">`, min 44px tall. The platform
  picker beats anything hand-rolled on a phone.
- **Coverage timeline** — the builder's required bands against the clock, one
  lane per position. Shortage is a solid red bar and a button that starts
  filling it (not a button when the position is retired); surplus is a dashed
  blue-grey outline; a met band paints nothing.
  The whole day is always in view: a band too short for its words gets a line
  of its own rather than a wider, scrolling axis.
- **Assignment rows** — grouped by position, each field saved as soon as it is
  chosen (with the arrow keys, once they rest or the focus leaves) and put back
  if the API refuses it. Times are native selects in
  15-minute steps running to `29:00`, so an overnight end is picked like any
  other. The member's own request sits beside the assignment on every row.
- **Staff choice** — one `<optgroup>` per answer, 勤務可 → 未定 → 未提出 →
  休み希望. Days off come last but are never hidden.
- **Dropdowns** — native `<select>`, the same exception and for the same
  reason: on a phone the OS wheel picker beats a custom listbox. This is the only app in the
  monorepo that does not use `@yorozu/ui`'s Kobalte `Select`; use `Select`
  for anything that needs styling, grouping or a placeholder beyond what a
  native option list gives.
- **Copy from the previous period** — a `ghost` Button above the day list
  with a one-line hint beside it. It prefills the form by weekday and saves
  nothing; the hint has to say so, because a button that silently wrote a
  fortnight of availability would be the worst button in the app. Each day it
  filled carries a dashed border and 「コピー（未保存）」 until it is changed or
  saved.
- **Day cards** — one card per day in the availability form, with the choice at
  full width and the times under it. A day off sinks to the grey ground.
- **Bottom bar** — the availability form's two buttons, sticky at the bottom of
  the screen, with the outcome of a save, an error, or the reason 提出する is
  disabled right above them. Sticky, so it takes its own room after the last
  day instead of covering it.
- **Panels** — the builder, マイシフト and the period list use this app's `Panel`: a
  heading strip over dense content, and a landmark named by its heading.
  Everywhere else, `@yorozu/ui`'s `Card`, one per logical group.
- **Period list** — a real `<table>`: 期間, 状態, 希望の締切, and an outlined 開く
  per row, so 作成する stays the one filled button. What came of creating a
  period is said in the form, next to the button.
- **Own shifts** — date on the left, time large on the right, with 実働 and 休憩
  under it. Today's row is tinted and says 今日; shifts of earlier days say 終了, once
  an overnight one has really ended, with their date and time in grey. An end past midnight adds 「翌1:00まで」 to `25:00`.
- **Badges** — `Badge`, one or two words per state. The day rail shows one
  staffing badge per day, shortage first; a day with no staffing requirement
  shows none, because nothing was measured.
- **Dates that head a row or a pane** — `WorkDate`, which colours the weekday
  initial at the weekend.
- **Confirmation** — `ConfirmDialog` before 希望を締め切る and 公開する, naming
  what is still open (未提出, 不足) without blocking on it.
- **Buttons** — `@yorozu/ui`'s `Button`. Draft saves are `secondary`, the
  submit action is the default primary.
- **Errors** — `@yorozu/ui`'s `ErrorAlert`, wrapped in `<Show>`.

## 5. Layout Principles

- One column at phone width. The two screens a manager works from go wide
  (`--container-wide`, 90rem, through `ShiftLayout`'s `wide`): the builder, with
  date rail, selected day, and a side panel with warnings, non-submitters and
  cost; and the period list, with the form that creates one at its right.
- Everything else is capped at `--container-content` (60rem) and centred. A
  schedule read edge-to-edge on a wide monitor is unreadable.
- The title row carries the page's state and its actions. A working screen has
  one filled primary button: in the builder it is 希望を締め切る while collecting
  and 公開する while building. (Settings is a stack of small forms, each with
  its own.)
- Rows are separated by a 1px border, not by cards: a fortnight of cards is
  visual noise. The availability form is the exception, because each day there
  is a small form of its own.
- Every interactive element is at least `--touch-target-min` high: 44px, lowered to 36px
  only inside the builder's panes on a wide screen with a mouse
  (`min-width: 1200px` and `pointer: fine`).

## 6. Depth & Elevation

Flat. The header is white over a 1px line, and `--shadow-md` is overridden to a
1px outline, so `@yorozu/ui`'s Card reads as bordered rather than raised.

## 7. Do's and Don'ts

**Do**

- Show an overnight end time as `25:00`, never `01:00` (`formatMinutes`). A
  band ending at or past midnight therefore has no `<input type="time">`
  representation: show it read-only with a way to re-enter it, rather than
  silently wrapping it to the small hours.
- Say *why* a screen is empty — "not published yet" and "no shifts assigned"
  are different states and read differently.
- Keep warnings advisory in wording as well as behaviour: "確認してください",
  not "エラー".

**Don't**

- Don't put a wage or a minor flag on any screen a staff session can reach.
  The API keeps those owner-only; the UI must not imply otherwise.
- Don't block a save on a labour warning.
- Don't add a colour outside the tokens above; add a token instead.
- Don't reach for `@yorozu/ui` for a shift-specific component — see § 10.

## 8. Responsive Behavior

One breakpoint, `1200px`, for the two wide screens. Narrower than that, the
period list puts its form below the table, and the builder turns its three
panes into one column: the date rail (a strip that scrolls sideways in its own
container), then the day, then the side panel. Opening a day from the side
panel moves focus to the day's heading, which also scrolls it into view when
stacked. The day pane is a size container: its assignment rows are one line
each from 47rem of pane width and stack into short cards below that. Adding
another breakpoint should be a deliberate decision rather than a reflex.

The staff screens have one layout at every width, drawn for a phone: that is
where availability actually gets entered. The builder is laptop-first but stays
usable on a phone.

## 9. Agent Prompt Guide

When adding a screen here, state:

1. Which role sees it (owner or staff) — the API enforces this, but the UI
   should not offer what will 403.
2. Which existing `@yorozu/ui` primitives it uses.
3. Which tokens it needs, and whether any are net-new.
4. What its empty, loading and error states say.

Example: "Add an owner-only settings page for shift patterns. Use Card, Field
and Button from @yorozu/ui, existing tokens only. Empty state: 'パターンが未登録です'.
Errors through ErrorAlert."

## 10. Component Ownership Policy

`apps/shift` owns its domain components. Promote something to `@yorozu/ui` only
when **three** apps need the identical thing — the same rule admin and order
follow.

Concretely: the choice-button group, the day row, the date rail, the coverage timeline and
the assignment rows are this
app's, even though admin has visually similar controls. They encode shift
semantics, and merging them would make `@yorozu/ui` a component library, which
it deliberately is not.

Token overrides belong in `src/styles/shift-tokens.css`, imported only from
`src/main.tsx`; that file is the canonical token list. The shared policy is in
[apps/admin/DESIGN.md § 9](../admin/DESIGN.md#9-component-ownership-policy).

## 11. Screens

| Route | Role | What it is |
|---|---|---|
| `/login` | — | Passcode request and entry, posting `app: "shift"` |
| `/` | owner | Period list and the create form |
| `/` | staff | Own published shifts, plus a link to submit |
| `/periods/:id` | owner | The builder: date rail, one day's assignments, warnings, non-submitters, cost, CSV |
| `/periods/:id/availability` | staff | The submission form |
| `/settings` | owner | Positions, patterns, requirements, staff |

The owner and staff `/` are one component that branches on role. The API is
the guard — every builder endpoint is owner-only — so this split is UX, not
security, and must never be the only thing standing between a staff session
and a wage.

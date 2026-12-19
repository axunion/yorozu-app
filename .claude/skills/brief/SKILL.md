---
name: brief
description: Turns a task into a plan that can run autonomously — agrees the goal and checkable done-conditions with the user, splits the work into milestones that fit one session, and hands back a ready-to-paste /goal condition that runs test → implement → review → commit for each milestone.
disable-model-invocation: true
argument-hint: "[task]"
---

# Brief

Prepare a task so this session can carry it through to the end on its own. This skill
plans and asks; it writes no implementation code. The plan lives in the `/goal`
condition itself, not in a file: the task is sized to finish in one session, so nothing
needs to outlive it.

## 1. Understand

If no task was given, ask for one. Read `.claude/rules/project-facts.md`,
`.claude/rules/workflow.md`, and `git status`/`git log`. Then, in parallel, run the
built-in `Explore` agent on the code the task touches and, when it leans on an external
API listed in the project facts, the `researcher` agent, giving it what the workflow rule
says to pass. Where the workflow rule names another agent for research or review, use
that one here and in the steps below.

## 2. Agree the brief

Draft it and ask with AskUserQuestion only where the answer changes the work materially:

- **Goal**: what exists or is better afterwards.
- **Non-goals and constraints**: what not to touch, what must stay consistent.
- **Done**: conditions, each marked with how it is checked: a test, a command, or a
  `/run` observation of the rendered UI. For look and feel, agree concrete visual
  criteria drawn from `.claude/rules/product-character.md` and the screens, states, and
  viewports to capture; reviewer judges them from screenshots. What still can't be
  stated as a criterion becomes a human checkpoint listed separately, not a
  done-condition.
- **Open decisions**: anything you'd otherwise have to guess.

Revise until the user approves. The approved brief is the contract for the run.

## 3. Split into milestones

Each milestone is one feature, made as one commit, with its own done-conditions, ordered
so each builds on the last and the project passes its checks after every one. A task
that fits in one milestone is fine; don't split for its own sake. If the milestones
clearly won't fit in one session, say so and propose a smaller first scope instead.

## 4. Prepare the run

- Work on a branch, never the default branch.
- Run the test, typecheck, and lint commands once. If the baseline already fails, report
  it and stop; the run would otherwise chase failures it didn't cause.
- If a done-condition needs `/run`, confirm the app launches as the project facts say.

## 5. Hand off

- **One small milestone**: offer to implement it now in this conversation, following
  the workflow rule.
- **Otherwise**: give the user a `/goal` condition to paste, in English and within its
  4,000-character limit. It carries the goal, the constraints, and each milestone with
  its done-conditions, followed by the loop. The evaluator reads only the conversation,
  so the loop makes each result visible there:

  > For each milestone in order: write tests for its test-checked done-conditions
  > first, implement, capture the agreed screenshots with /run if it has visual
  > criteria, then run the checks .claude/rules/workflow.md requires and the reviewer
  > agent (given what that file says to pass, with this milestone's done-conditions), and
  > fix until, on the final code, every check passes and reviewer reports no blocking
  > findings (a finding judged wrong is answered with the reason instead); commit; then
  > print
  > `Milestone <n> done: checks pass, reviewer no blocking findings, commit <sha>`.
  > Done when every milestone has printed that line. If a decision would change the goal
  > or constraints, stop and ask.

- **After the run**, to take it to a merged PR: `/ship`.

End with the human checkpoints the user will need to look at once the run finishes.

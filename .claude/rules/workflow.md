# Workflow

- Commit only when the checks in `.claude/rules/project-facts.md` pass, including E2E
  when the change touches a flow it covers; never weaken a check or a test to get there.
- Before any non-trivial commit, run the `reviewer` agent without asking and resolve its
  blocking findings. Pass it the task, the risk areas, the convention files, and any
  done-conditions.
- Check rendered UI changes with `/run`, and pass `reviewer` the screenshots (saved
  outside the repository), the visual criteria, and `.claude/rules/product-character.md`.
- Propose `/brief` for long or multi-step tasks.
- Look up the external APIs in the project facts with the `researcher` agent, passing it
  the task, the libraries, and the manifest that pins them.

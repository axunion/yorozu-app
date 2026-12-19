# Developer Documentation

Developer docs — product specs, roadmap, auth design, deploy
runbooks, monorepo operations.

## Structure

- `roadmap.md` — what is not built yet: the demand-driven backlog and the
  engineering track. The entry point for "what's next".
- `specs/` — product specs: what the product does and why. Describes
  *current, shipped behavior* plus known limitations; treat as source of
  truth alongside the code. `specs/features/` holds one spec per feature
  area.
- `reference/` — technical specs: how the system is built and operated
  (auth architecture, deploy runbook, monorepo ops, browser E2E, manual
  smoke test). Treat as source of truth; keep in sync with the code (see
  *Which doc owns what* below).

The boundary between `specs/` and `reference/` is audience of the
decision: product behavior (visible to users) goes in `specs/`;
implementation and operations go in `reference/`.

## What belongs here

Only what is decided and current. There are no proposal or design-in-progress
docs: settle a design in conversation, then write the outcome into `specs/` or
`reference/` together with the code. What was built, when and why it changed
is git history (`git log`, `git blame`), not prose here — don't narrate
history in a spec ("used to", "since Phase N").

- `specs/` state gaps as **facts** ("no cancellation exists") under a
  *Known limitations* heading — never solution designs.
- `roadmap.md` owns **priority**, at one-to-three sentences per item —
  never schema/API detail.

## Which doc owns what

A change to the source on the left updates the doc on the right in the same commit.

| Source area | Owning doc |
|---|---|
| `apps/api/src/routes/*` endpoint behavior visible to users (endpoints, guards, status codes, flows) | `specs/features/*.md` (one per feature area) |
| `packages/db/src/schema.ts` (entities, state machines, DB-enforced invariants) | `specs/domain-model.md` |
| A backlog or engineering-track item that is now built | `roadmap.md` (remove the item; its behavior goes in `specs/`) |
| `apps/api/src/middleware.ts`, `apps/api/src/auth.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/stores.ts` (auth flows, session/token lifecycle, cookies, CORS) | `reference/auth.md` |
| `apps/*/wrangler.jsonc`, `apps/api/.dev.vars.example`, secrets, D1 config, migrations workflow | `reference/deploy.md` |
| Workspace layout, `pnpm-workspace.yaml` (catalog), root scripts | `reference/monorepo.md`, `README.md` |
| Root `package.json` scripts, tooling conventions | `CLAUDE.md` |
| `.github/workflows/ci.yml`, `lefthook.yml`, `biome.json`, `tsconfig.base.json`, `devEngines` | `CLAUDE.md` (Tooling), `README.md`, `reference/monorepo.md`, `reference/deploy.md` |
| Commands, dev ports, `lefthook.yml`, CI, test locations, risk areas | `.claude/rules/project-facts.md` |
| App UI components, tokens, ownership policy | `apps/order/DESIGN.md`, `apps/admin/DESIGN.md`, `apps/shift/DESIGN.md` |
| `apps/e2e/**` (Playwright specs, config, ports) | `reference/browser-e2e.md`, `reference/manual-smoke-test.md` |

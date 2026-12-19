# yorozu-app

pnpm + Cloudflare Workers monorepo. SolidJS SPA frontends + a Hono API Worker
on D1, with shared logic in `packages/*`.

Bias toward caution over speed; on trivial tasks, use judgment.

## Tooling

- **Linting/formatting:** Biome only — no ESLint, no Prettier.
- **Hooks:** never bypass the lefthook pre-commit hook (`--no-verify`).
- **Dependencies:** shared versions are pinned once in the `pnpm-workspace.yaml`
  catalog and referenced as `"catalog:"` — see `docs/reference/monorepo.md`.
- **TypeScript:** every workspace extends `tsconfig.base.json` (strict,
  `noUncheckedIndexedAccess`, `verbatimModuleSyntax`). Import across packages
  by their `@yorozu/*` package names.
- **Deploy:** manual — see `docs/reference/deploy.md`.

Commands, hooks, CI and test locations are in `.claude/rules/project-facts.md`.

## Testing

Persist a new automated regression test only for a durable flow worth protecting,
ideally one with evidence it can break — not for a one-off "let me verify this" check.

## Layout

- `packages/ui` (`@yorozu/ui`) — design tokens (CSS variables) and minimal
  primitives (Button, Field, Select, …). **Not a shared component library.**
  Each app owns its domain components; move to `@yorozu/ui` only when 3+ apps
  need identical logic. See `§ Component Ownership Policy` in `apps/order/DESIGN.md`,
  `apps/admin/DESIGN.md` and `apps/shift/DESIGN.md`.
- `docs/` — developer docs, decided and current only (history is in git). See
  `docs/README.md` for the layout.

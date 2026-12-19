# Project facts

- Test: `pnpm test` (all workspaces; `apps/api` on the Workers runtime against a migrated local D1)
- Typecheck + lint: `pnpm check` (Biome, then `tsc --noEmit` in every workspace); `pnpm fix` applies Biome fixes
- E2E: `pnpm e2e` — the business cycle (signup → menu → seat/QR → customer order → order board → checkout), staff call, and shift login; `pnpm e2e:cross-origin` for a CORS or API-base change. Prerequisites in `docs/reference/browser-e2e.md`.
- Enforced by: lefthook pre-commit (`biome check --write` on staged files; `pnpm test` when TS/TSX is staged) and `.github/workflows/ci.yml` (`check`, `test`, `build` on pushes to `main` and PRs). Neither runs E2E or a secret scan.
- Tests live next to their source as `*.test.ts` / `*.test.tsx` (API routes in `apps/api/src/routes/`), E2E specs in `apps/e2e/tests/*.spec.ts`; new tests follow the neighbouring files.
- Risk areas:
  - `apps/api/src/routes/order.ts`, `apps/api/src/routes/payments.ts`, `apps/api/src/order-item.ts`, `apps/api/src/seat-order.ts` — the order/payment state machine and money; concurrent writes from customers and staff
  - `packages/core/src/domain` — tax, order totals, time and auth logic shared by the API and every SPA
  - `apps/api/src/auth.ts`, `apps/api/src/middleware.ts`, `apps/api/src/routes/auth.ts`, `apps/api/src/routes/stores.ts` — sessions, passcodes, CORS, owner and entitlement gates
  - `packages/db/src/schema.ts` and every tenant-scoped query — a missing `store_id` filter leaks one store's data to another
- Conventions: CLAUDE.md (Tooling, Layout), `.claude/rules/` (`conventions.md`, `testing.md`; path-scoped `api-routes.md`, `frontend.md`, `test-conventions.md`), `apps/{order,admin,shift}/DESIGN.md`, `docs/README.md`, `docs/reference/monorepo.md` (dependency boundaries), `biome.json`
- External APIs to look up rather than recall: Hono, Cloudflare Workers / Wrangler / D1 / R2, Drizzle ORM, SolidJS and `@solidjs/router`, Kobalte, Vitest with `@cloudflare/vitest-plugin`, Zod 4, Playwright (versions pinned in the `pnpm-workspace.yaml` catalog and workspace `package.json` files)
- Running the app: `pnpm dev:api` serves http://localhost:8787, plus `pnpm dev:admin` (5173), `dev:order` (5174), `dev:signup` (5175), `dev:shift` (5176); reuse a server already listening on its port rather than stopping it. First run needs `apps/api/.dev.vars` (check it exists, never print it) and `pnpm db:migrate`; sign in with the `[DEV]` passcode — see `docs/reference/manual-smoke-test.md`.

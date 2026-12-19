---
paths:
  - "apps/api/src/routes/**"
  - "apps/api/src/middleware.ts"
  - "apps/api/src/auth.ts"
---

# API route conventions

## Router setup

- Type the router by its auth: `new Hono<AuthEnv>()` for session-cookie routes,
  `new Hono<SeatEnv>()` for `:seatToken` routes (both from `../middleware`), and
  `new Hono<{ Bindings: Env }>()` only for a router whose every route is public
- After creating a new router file, mount it in `apps/api/src/app.ts` under the appropriate path

## Request validation

- Validate request bodies with `bodyValidator(ZodSchema)` from `../validator`
- Access validated data via `c.req.valid("json")`

## Database access

- Always create the DB client inline per handler: `const db = createDb(c.env.DB)` from `@yorozu/db`

## Response shape

- Success: `c.json({ data: ... }, status)`
- Error: `errorResponse(code, message, status)` from `@yorozu/core`
- Error `message`s are shown to users as-is, so write them as Japanese
  display text ending in 「。」 (e.g. "座席が見つかりません。"), never English.
  Zod messages come from the Japanese error map in
  `packages/core/src/types/zod-ja.ts`; give a `.refine()` a Japanese message.

## Authentication patterns

| Route type | Auth mechanism |
|---|---|
| Admin (menu, seats, orders, payments) | `session_token` HttpOnly cookie — enforced by `requireStore` middleware; owner-only routes (menu, seats, staff) add `.use(requireOwner)` |
| Shift (`/api/shift/*`) | Same cookie, plus `.use(requireEntitlement("shift"))` right after `requireStore`; shift configuration routes add `requireOwner` |
| Customer order API | `qr_token` URL **path** parameter (`:seatToken`) — enforced by `requireSeat` middleware, applied inline per-route (not global `.use()`) |
| Public (`POST /api/stores`, the `/api/auth` login/verify/logout routes, `GET /api/menu/images/*`) | No auth |

`stores.ts` and `auth.ts` mix public routes with session routes (`/me`, `/logout-all`),
so they apply `requireStore` (and `requireOwner`) per route instead of with `.use()`.
Any other router uses one pattern for all its routes; check `apps/api/src/app.ts` mount
order to confirm which middleware applies.

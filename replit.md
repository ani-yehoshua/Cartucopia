# Cartucopia

Cartucopia helps a household plan meals, shop from its pantry, and waste less food.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (managed workflow port 8080)
- `pnpm --filter @workspace/pantry-pal run dev` — run the web app (managed workflow port 25193)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/pantry-pal/src/App.tsx` — main web app and shared household state flow
- `artifacts/pantry-pal/src/components/household-access-screen.tsx` — sign-in, household setup, and safe local-data choices
- `artifacts/api-server/src/routes/household.ts` — household membership, invites, and shared state API
- `artifacts/api-server/src/routes/auth.ts` and `src/middlewares/authMiddleware.ts` — account sessions
- `lib/db/src/schema/household.ts` and `lib/db/src/schema/auth.ts` — PostgreSQL schema
- `lib/api-spec/openapi.yaml` — source contract for generated API clients
- `artifacts/pantry-pal/src/index.css` — app theme and visual tokens

## Architecture decisions

- Each household member signs in with their own account; household membership shares kitchen data, never credentials.
- One account can belong to one household. Invite codes are single-use, expire after seven days, and are stored as hashes.
- Pantry, meals, grocery choices, budget, and recap history share one household-scoped JSONB document with revision checks to detect simultaneous edits.
- Household points and levels are calculated from that shared purchase and food-use history, so both members see the same progress.
- Existing device data is never copied into a household without an explicit import choice.

## Product

The app includes pantry scanning and freshness tracking, meal suggestions and recipe-photo import, swipe-based grocery planning with store and budget estimates, receipt-scanned and manual grocery spending history, food-use and waste tracking, weekly recap cards, household-wide level progression, and shared kitchen data across separate accounts. Friends can share private meal posts, recipes, and challenges.

## User preferences

- Keep the app warm, playful, and easy to read with Yellow Sun #E5C48A, Salmon Pink #F08C5B, Coral Reef #D87163, Ocean Waters #3E6778, Denim Blue #1E2F4F, and warm cream #FFF8EE. Use rounded shapes, playful game-like progress, and encouraging, non-guilt-tripping copy. Make it feel intentionally human-crafted rather than like a generic AI template; use specific, natural copy and distinctive details.

## Gotchas

- Development schema changes use `pnpm --filter @workspace/db run push`; the publish flow handles production schema changes.
- The Cartucopia build needs the artifact's `PORT` and `BASE_PATH` environment values when run directly from the shell.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

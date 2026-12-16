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
- Savings come only from recorded estimates (budget headroom, cheaper swaps, food used before it faded). Demo-week data is flagged `isDemo`, excluded from every total and streak, and removable from Home.
- Celebrations are stored in shared state with a stable key and a `seenBy` list of member ids; merges union `seenBy`, so each event shows once per member and a partner sees it on their next open. Level and goal milestones are compared against the last values seen on this device, so loading the app never replays old milestones.
- Savings goals (max 3, one active) are motivational only: no bank is connected and no money moves. The recap card shows goal percent, and the dollar target only when the user opts in. It never shows the budget or grocery list.
- Receipt scans read line items, then match each one to a pantry item, a line on the estimated trip being updated, a new pantry item, or "price only". A receipt that belongs to an estimated trip updates that trip's `actualTotal` in place, so the trip is never counted twice. Real prices are stored as `paidPrice` (pantry) and `actualPrice` (trip items).
- `priceHistory` in shared state keeps one entry per item (newest price first, up to 6 points). Grocery estimates prefer it and are labelled "based on your receipts". Merges keep the newest entry and union price points.
- Receipt images are dropped after reading unless someone ticks "Keep a copy". Kept copies are stored privately in App Storage, recorded in `receipt_uploads`, and served only to members of the same household.
- Starter dinner photos live in App Storage under `cartucopia/starter-recipes/` and are served by `GET /api/storage/public-objects/*`.
- Pasted lists ("Paste a list" on Shop and Pantry, or text shared to the installed app) are parsed on the device: bullets and checkboxes are stripped, quantities read, duplicates combined, and rows that match an existing grocery or pantry item add to it instead of duplicating.
- Recipe links (`POST /api/meals/import-link`) are fetched server-side with SSRF guards: http(s) on default ports only, private/internal addresses refused both in the URL and at DNS connect time, every redirect re-checked, 8s timeout, 2.5 MB cap. Reading order: schema.org Recipe JSON-LD, then TikTok/YouTube oEmbed or Open Graph caption read by Gemini. No social sign-in, video download, or transcription. The endpoint answers `complete`, `partial` or `unreadable`, and the app always opens an editable form with the link attached.
- Imported recipe photos are copied into App Storage under `cartucopia/imported-recipes/`, never hot-linked; if copying fails, the original photo is offered only as a link. Saved meals keep `source` (url, platform, creator) for the "Recipe by @creator · View original" credit.
- People can add their own photo to any meal they saved (`POST /api/meals/photo`): the phone shrinks it to a 1200px JPEG, the server checks the file bytes, and stores it under `cartucopia/meal-photos/`. Meals without a photo show the course illustration.
- The PWA share target uses GET `/share?title&text&url`: a lone link opens the recipe link import on Meals, anything else opens the list review on Shop.

## Product

The phone-first app opens on a savings home ("You've saved $"), with five bottom tabs (Home, Swipe, Pantry, Meals, Friends), a fridge-first swipe deck that adds only missing groceries on a match, savings goals, a shareable 9:16 recap card, optional confetti celebrations, a 3-screen intro, a setup flow (invite, store and budget, goal), 20 hideable starter dinners, and PWA install support. It also includes pantry scanning and freshness tracking, meal suggestions and recipe-photo import, swipe-based grocery planning with store and budget estimates, receipt-scanned and manual grocery spending history, food-use and waste tracking, weekly recap cards, household-wide level progression, and shared kitchen data across separate accounts. Friends can share private meal posts, recipes, and challenges.

## User preferences

- Keep the app warm, playful, and easy to read with Yellow Sun #E5C48A, Salmon Pink #F08C5B, Coral Reef #D87163, Ocean Waters #3E6778, Denim Blue #1E2F4F, and warm cream #FFF8EE. Use rounded shapes, playful game-like progress, and encouraging, non-guilt-tripping copy. Make it feel intentionally human-crafted rather than like a generic AI template; use specific, natural copy and distinctive details.

## Gotchas

- Development schema changes use `pnpm --filter @workspace/db run push`; the publish flow handles production schema changes.
- API link-reader tests: `pnpm --filter @workspace/api-server run test:recipe-links` (saved HTML fixtures in `src/lib/__fixtures__`).
- Web unit tests: `pnpm --filter @workspace/pantry-pal run test` (Node's built-in runner; runtime imports between `src/lib` files must use the `.ts` extension).
- The Cartucopia build needs the artifact's `PORT` and `BASE_PATH` environment values when run directly from the shell.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

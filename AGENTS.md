<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Cartucopia

A household-first kitchen app: pantry tracking, meal planning, shared grocery lists, spending, weekly recaps, and friends-only sharing. Originally built by Lauren on Replit; now Next.js + Supabase on Vercel.

## Where things live

- `app/(kitchen)/` — the app pages. `layout.tsx` wraps them in `KitchenShell`, which handles sign-in, household setup, and syncing the shared kitchen.
- `components/kitchen/kitchen-app.tsx` — the shell, shared state, and the Pantry/Meals/Shop/Recap pages (formerly `App.tsx`).
- `components/household-access-screen.tsx` — welcome, email-code sign-in, household setup, local-data import.
- `app/api/**/route.ts` — one-line Route Handlers that re-export handlers from `lib/server/routes/*`.
- `lib/server/http.ts` — the small `req`/`res` adapter those handlers use (they were Express handlers).
- `lib/server/db/schema/` — Drizzle schema. `supabase/migrations/` — SQL migrations.
- `lib/api/openapi.yaml` — the API contract. `npm run codegen` regenerates `lib/api/client` (React Query hooks) and `lib/api/zod` (server validators). Don't edit generated files by hand.
- `app/globals.css` — theme tokens and the few custom classes. Tailwind v4 via `@tailwindcss/postcss`.

## Architecture decisions

- Each household member signs in with their own Supabase account (email code). Household membership shares kitchen data, never credentials.
- One account belongs to one household. Invite codes are single-use, expire after seven days, and are stored as hashes.
- Pantry, meals, grocery choices, budget, and recap history live in one household-scoped JSONB document (`household_state`) with revision checks to detect simultaneous edits.
- Household points and levels are calculated from that shared purchase and food-use history, so all members see the same progress.
- Existing device data is never copied into a household without an explicit import choice.
- The server reaches Postgres directly via `DATABASE_URL`; all tables have RLS on with no policies, so the public Supabase API can't read app data.
- Meal photos live in the private `meal-photos` bucket. Upload = one-time signed upload URL; view = `/api/friends/posts/:id/photo`, which checks friendship then redirects to a 60-second signed URL.
- See `docs/household-sharing.md` and `docs/waste-stats-honesty.md` for the sharing model and how waste/savings stats must be counted.

## Design rules

- The design must not drift. Keep the existing look exactly; style with Tailwind utilities and the existing tokens.
- Keep the app warm, playful, and easy to read with Yellow Sun #E5C48A, Salmon Pink #F08C5B, Coral Reef #D87163, Ocean Waters #3E6778, Denim Blue #1E2F4F, and warm cream #FFF8EE. Rounded shapes, playful game-like progress, encouraging non-guilt-tripping copy. It should feel human-crafted, not like a generic AI template.

## Commands

- `npm run dev` · `npm run build` · `npm run typecheck` · `npm test` · `npm run lint`
- `npm run codegen` — after editing `lib/api/openapi.yaml`
- `npm run db:generate` — after editing the Drizzle schema; writes a new SQL file to `supabase/migrations/`

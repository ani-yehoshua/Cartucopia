# Cartucopia

Cartucopia is a playful, household-first kitchen app for planning meals, shopping from the pantry, and wasting less food. Household members sign in separately while sharing pantry items, recipes, plans, grocery lists, budget, and progress.

## What’s in the app

- Pantry photo scanning, freshness reminders, and “used it” / “tossed it” tracking
- Saved meals, recipe-photo import, and weekly dinner planning
- Shared dinner and grocery swipe matching
- Store-aware grocery lists, weekly budgets, and receipt or manual spending history
- Weekly recaps, household levels, and friends-only meal and recipe sharing

## Stack

- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- Supabase: Auth (email sign-in codes), Postgres (via Drizzle ORM), Storage (meal photos)
- Google Gemini for photo reading and meal ideas
- Deployed on Vercel

## Setup

### 1. Supabase

1. Create a Supabase project.
2. Run the `.sql` files in `supabase/migrations/` in filename order (SQL editor, or `supabase db push` with the Supabase CLI). They create the tables, turn on RLS, and create the storage buckets: `meal-photos` and `receipt-photos` (private) and `recipe-photos` (public).
3. **Authentication → Email:** keep email sign-in on. To get a typeable code, edit the **Magic Link** email template to include `{{ .Token }}` (the link in the default template also works: it lands on `/auth/callback`).
4. **Authentication → URL Configuration:** set the Site URL to `https://cartucopia.vercel.app` and add these redirect URLs (the sign-in email links to `/auth/callback?next=…`, so each needs `/**`):
   - `https://cartucopia.vercel.app/**`
   - `https://cartucopia-*-yeshua-hineni.vercel.app/**` (Vercel previews and branch URLs; `*` stays inside that one name)
   - `http://localhost:3000/**`

   Avoid `https://*.vercel.app/**`: it would let any vercel.app site receive this project's sign-in links.

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill it in. Add the same variables in the Vercel project settings.

If the Supabase project was created through the Vercel integration, Vercel already has `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `POSTGRES_URL`. The app accepts those names as stand-ins for the publishable key, secret key and `DATABASE_URL`, so only `GEMINI_API_KEY` needs adding. Run `vercel env pull .env.local` to get them locally.

| Variable | Where to find it |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase → Settings → API keys |
| `SUPABASE_SECRET_KEY` | Supabase → Settings → API keys (server only) |
| `DATABASE_URL` | Supabase → Connect → **Transaction pooler** (port 6543) |
| `GEMINI_API_KEY` | Google AI Studio |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Your support address, shown on /support and /privacy |
| `APP_REVIEW_EMAIL`, `APP_REVIEW_CODE` | Optional: Apple's review sign-in (see docs/app-store.md) |

### 3. Run it

```sh
npm install
npm run dev
```

### 4. Deploy

Import the GitHub repo into Vercel (framework preset: Next.js), add the environment variables, and deploy.

### 5. iPhone app

The App Store app wraps the same screens with Capacitor (`native/`, `ios/`). `npm run ios:sync` builds it; GitHub Actions builds and uploads it to TestFlight. Setup, release steps, and what to enter in App Store Connect are in [docs/app-store.md](docs/app-store.md).

## Checks

```sh
npm run typecheck
npm test
npm run build
```

## Notes

- Changing the API: edit `lib/api/openapi.yaml`, then `npm run codegen`.
- Changing the database: edit `lib/server/db/schema/`, then `npm run db:generate` and apply the new file in `supabase/migrations/`.
- Never commit `.env.local` or other secret values.

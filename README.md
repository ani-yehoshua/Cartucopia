# Cartucopia

Cartucopia is a playful, household-first kitchen app for planning meals, shopping from the pantry, and wasting less food. Household members sign in separately while sharing pantry items, recipes, plans, grocery lists, budget, and progress.

## What’s in the app

- Pantry photo scanning, freshness reminders, and “used it” / “tossed it” tracking
- Saved meals, recipe-photo import, and weekly dinner planning
- Shared dinner and grocery swipe matching
- Store-aware grocery lists, weekly budgets, and receipt or manual spending history
- Weekly recaps, household levels, and friends-only meal and recipe sharing

## Stack

- Node.js 24, TypeScript, and pnpm workspaces
- React and Vite web app
- Express API and PostgreSQL with Drizzle ORM

## Run in Replit

1. Import this repository into Replit.
2. Add a PostgreSQL database and set `DATABASE_URL` using Replit Secrets.
3. Configure Replit’s Gemini integration for AI-powered pantry scans, meal suggestions, and recipe import. The app reads `AI_INTEGRATIONS_GEMINI_API_KEY` and `AI_INTEGRATIONS_GEMINI_BASE_URL`.
4. Create an Object Storage bucket and configure `PUBLIC_OBJECT_SEARCH_PATHS` and `PRIVATE_OBJECT_DIR` for uploaded photos.
5. Install dependencies and start the configured API Server and web workflows:

   ```sh
   pnpm install
   pnpm --filter @workspace/api-server run dev
   pnpm --filter @workspace/pantry-pal run dev
   ```

   Run the two commands in separate terminals if starting them manually. The API uses port `8080`; the web app uses port `25193`.

Replit supplies `REPL_ID` for the app’s Replit OpenID Connect sign-in. Running the app outside Replit requires a compatible OIDC setup and matching callback configuration. The web workflow also supplies `PORT` and `BASE_PATH`; set those when running the web build directly.

## Database and checks

For a new **development** database, apply the current schema with:

```sh
pnpm --filter @workspace/db run push
```

Do not run this against production. Check the workspace with:

```sh
pnpm run typecheck
```

## Handoff notes

This repository contains the app source, not Replit’s secret values, database contents, Object Storage files, or deployment configuration. Set up those resources separately in Josh’s Replit before running or publishing the app. Never commit secret values or a local `.env` file.

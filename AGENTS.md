<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Cartucopia

A household-first kitchen app: pantry tracking, meal planning, shared grocery lists, spending, weekly recaps, and friends-only sharing. Originally built by Lauren on Replit; now Next.js + Supabase on Vercel.

## Where things live

- `app/(kitchen)/` — one empty page per kitchen address (`/`, `/pantry`, `/meals`, `/shop` (now only redirects to Pantry's lists), `/spending`, `/together`, `/friends`, `/share`, `/recap`). `layout.tsx` renders `KitchenShell`, whose `<Switch>` picks the screen, so shell state survives tab changes.
- `components/kitchen/kitchen-app.tsx` — the shell (sign-in, intro, household setup, shared-kitchen sync), shared state, and the Home/Pantry/Meals/Shop/Recap screens (formerly `App.tsx`).
- `lib/router.tsx` — `Link`, `Route`, `Switch` and `useLocation` (the wouter API the app was written against) on top of Next's router.
- `components/household-access-screen.tsx` — welcome, email-code sign-in, household setup, local-data import.
- `app/api/**/route.ts` — one-line Route Handlers that re-export handlers from `lib/server/routes/*`.
- `lib/server/http.ts` — the small `req`/`res` adapter those handlers use (they were Express handlers).
- `lib/server/db/schema/` — Drizzle schema. `supabase/migrations/` — SQL migrations.
- `lib/api/openapi.yaml` — the API contract. `npm run codegen` regenerates `lib/api/client` (React Query hooks) and `lib/api/zod` (server validators). Don't edit generated files by hand.
- `app/globals.css` — theme tokens and the few custom classes. Tailwind v4 via `@tailwindcss/postcss`.
- `app/privacy`, `app/support` — the website pages App Store Connect links to (`components/site-page.tsx`).
- `native/` — the App Store app's entry (`main.tsx`), its Vite build (`vite.config.ts`), and the two swaps it makes: `@/lib/router` → wouter, `@/lib/supabase/client` → a phone-stored session. `native-bridges.ts` answers `navigator.vibrate`/`navigator.share` with native Haptics and Share; `ai-consent.tsx` asks before anything goes to Gemini.
- `ios/` — the Capacitor Xcode project (iPhone only, portrait). `capacitor.config.ts` holds the bundle id `app.cartucopia`. `.github/workflows/ios-testflight.yml` builds and uploads it. See `docs/app-store.md`.
- `lib/platform.ts` — the only place web and app differ at runtime (`isNativeApp`, `apiUrl`, `webOrigin`, `usePrivatePhoto`, AI consent). On the website every helper is a no-op.

## Architecture decisions

- Each household member signs in with their own Supabase account (email code). Household membership shares kitchen data, never credentials.
- One account belongs to one household. Invite codes are single-use, expire after seven days, and are stored as hashes.
- Pantry, meals, grocery choices, budget, and recap history live in one household-scoped JSONB document (`household_state`) with revision checks to detect simultaneous edits.
- Household points and levels are calculated from that shared purchase and food-use history, so all members see the same progress.
- Existing device data is never copied into a household without an explicit import choice.
- The server reaches Postgres directly via `DATABASE_URL`; all tables have RLS on with no policies, so the public Supabase API can't read app data.
- Storage buckets: `meal-photos` (private, friends' meal posts), `receipt-photos` (private, kept receipts), `recipe-photos` (public, imported recipe photos and people's own meal photos under random names). Private uploads use one-time signed upload URLs; private reads go through an API route that checks access (friendship or household membership) and then redirects to a 60-second signed URL, because Vercel Functions can't stream large bodies.
- Savings come only from recorded estimates (budget headroom, cheaper swaps, food used before it faded). Demo-week data is flagged `isDemo`, excluded from every total and streak, and removable from Home.
- Celebrations are stored in shared state with a stable key and a `seenBy` list of member ids; merges union `seenBy`, so each event shows once per member and a partner sees it on their next open. Level and goal milestones are compared against the last values seen on this device, so loading the app never replays old milestones.
- Savings goals (max 3, one active) are motivational only: no bank is connected and no money moves. The recap card shows goal percent, and the dollar target only when the user opts in. It never shows the budget or grocery list.
- Receipt scans read line items, then match each one to a pantry item, a line on the estimated trip being updated, a new pantry item, or "price only". A receipt that belongs to an estimated trip updates that trip's `actualTotal` in place, so the trip is never counted twice. Real prices are stored as `paidPrice` (pantry) and `actualPrice` (trip items).
- `priceHistory` in shared state keeps one entry per item (newest price first, up to 6 points). Grocery estimates prefer it and are labelled "based on your receipts". Merges keep the newest entry and union price points.
- Receipt scans also return each line's printed text and item number (e.g. Target's DPCI). When someone renames a line, `receiptNames` in shared state remembers it for that store by item number, then printed text (`lib/receipt-names.ts`); later receipts from that store come in already named. Merges keep the newest fix per key. Target lines link to a target.com search for their item number; nothing is fetched from Target.
- Receipt images are dropped after reading unless someone ticks "Keep a copy". Kept copies go to the private `receipt-photos` bucket, are recorded in `receipt_uploads`, and are served only to members of the same household.
- Starter dinner photos ship in `public/starter-recipes/`. Saved meals link them as `/api/storage/public-objects/cartucopia/starter-recipes/*`, which redirects there; other public photo paths redirect to the `recipe-photos` bucket.
- Grocery lists and decks show a price only when a receipt backs it (`knownCost` in `groceryPricing`); totals are "known so far" and the budget is compared only once every item is priced. A trip recorded without a receipt total still keeps a rough estimate for Spending.
- Pasted lists ("Paste a list" on Pantry (its grocery lists or its shelves), or text shared to the installed app) are parsed on the device: bullets and checkboxes are stripped, quantities read, duplicates combined, and rows that match an existing grocery or pantry item add to it instead of duplicating.
- Recipe links (`POST /api/meals/import-link`) are fetched server-side with SSRF guards: http(s) on default ports only, private/internal addresses refused both in the URL and at DNS connect time, every redirect re-checked, 8s timeout, 2.5 MB cap. Reading order: schema.org Recipe JSON-LD, then TikTok/YouTube oEmbed or Open Graph caption read by Gemini. No social sign-in, video download, or transcription. The endpoint answers `complete`, `partial` or `unreadable`, and the app always opens an editable form with the link attached.
- Imported recipe photos are copied into `recipe-photos` under `cartucopia/imported-recipes/`, never hot-linked; if copying fails, the original photo is offered only as a link. Saved meals keep `source` (url, platform, creator) for the "Recipe by @creator · View original" credit.
- People can add their own photo to any meal they saved (`POST /api/meals/photo`): the phone shrinks it to a 1200px JPEG, the server checks the file bytes, and stores it under `cartucopia/meal-photos/` in `recipe-photos`. Meals without a photo show the course illustration.
- The App Store app is Capacitor around the same components, built by Vite and shipped inside the app; it talks to the API on Vercel. It sends the Supabase session as `Authorization: Bearer`, which `getAuthUser` verifies with `getClaims(token)`; `proxy.ts` answers CORS only for `capacitor://localhost` and `https://localhost`. Private photos (friend posts, receipts) are fetched with the token into blob URLs (`components/private-photo.tsx`). Links people share or open from email always use the web address (`webOrigin()`).
- The app is free with nothing to buy, so Apple's in-app purchase rules don't apply. Adding paid features later means following App Store guideline 3.1 (outside the US, an app can't link to or mention outside payment for digital features).
- Account deletion (`DELETE /api/account`, Household → Account) is required by the App Store: it removes the sign-in and everything only that person owns. A shared household passes to the longest-standing member; the last member out deletes the household and its stored files.
- Apple's reviewers sign in with `APP_REVIEW_EMAIL` and the fixed 10-digit `APP_REVIEW_CODE` (`/api/auth/review-sign-in`); with either unset the route answers 404 for everything.
- The installed web app (PWA) uses `public/manifest.webmanifest` and `public/sw.js`. Its share target is GET `/share?title&text&url`: a lone link opens the recipe link import on Meals, anything else opens the list review on Pantry's grocery lists.
- Households shop at several stores: `prefs.stores` is their errand-route order (at most 12; the list and the decks follow it), `prefs.store` is the main grocery store, and `prefs.storeRoles` gives the others a job (`bulk`, `household`, `backup`, `other`; `lib/grocery-stores.ts`). Pasted items with no store chosen go to the main store, household goods to the household store; a backup store joins the swipe decks only once something is on its list. "Paste a list" can also send the whole list to one store. Each grocery has a `store` ('usual' or a name).
- One list per store, and it lives only on Pantry → Your grocery lists (`StoreLists` in `kitchen-app.tsx`); Home's "Grocery lists" shortcut, the Swipe deck's "See list" and shared text all go there (`/shop` redirects to `/pantry?view=lists`). A store's list is every grocery the household entered for it (`onStoreList`). Like a checklist note, unticked means still needed (`isNeeded`: `selected && !checked`); ticked (struck through, greyed) means in the basket (`selected && checked`) or not needed this week (`!selected`). Rows drag into any order by the grip (a lifted copy follows the finger over a dashed slot, the others slide, with a haptic on pick-up, each passed row and drop; the page scrolls near the edges; arrow keys too), names are fixed in place, and "Done at <store>" records that store's basket as a trip (`recordTrip`). The store, route and budget settings sit at the bottom of the lists. The grocery swipe deck (the Swipe tab's default) goes through exactly that list in that order: yes unticks it, "not this trip" ticks it. Dinners keep the all-members match. Pasted lists join the store's list ticked unless "We need all of these this week" is on; a bare count of one is never added to a name.
- Leaving a household (`POST /api/household/leave`, Account → Your household) passes it to the longest-standing member; the last member out deletes it and its stored files. With `inviteCode`, the invite is checked and joined in the same transaction, which is how opening an invite while already in a household switches households.
- Invites can be emailed through Resend (`lib/server/email.ts`, `RESEND_API_KEY`, sender `SUPPORT_FROM_EMAIL`). Only `emailed_at` is stored, never the invitee's address; at most 10 emailed invites per household per day. Without the key the app falls back to the copyable link.
- Friend profiles: usernames are unique ignoring case (`users_username_case_insensitive_unique`); a username is freed only when its owner changes it or deletes their account. People can set a display name on Account, above Email (`users.display_name`, max 40; empty falls back to first/last name, then username, `displayNameFor`). Friend requests notify the recipient in the app (a count badge on the Friends tab and sidebar, from `GET /api/friends`, refreshed every minute) and by email via Resend (`friendRequestEmail`), each switchable under Account → Friend requests (`friend_requests_in_app`, `friend_requests_email`, both on by default, saved through `PUT /api/friends/profile`). At most one request email per recipient per 12 hours (`friend_request_emailed_at`, claimed before sending). No push notifications. On the Friends screen each card shows its own success or error notice, and a meal post's recipe is optional ("No recipe").
- Friends safety (App Store guideline 1.2): tapping a friend, the ⋯ on a post or shared recipe, or the flag on a comment opens report / remove / block. A block (`friend_blocks`) ends any friendship or request and hides each person from the other: search answers "not found", requests and invites fail as if the account didn't exist, and the blocked person's comments drop out of the feed. Reports (`content_reports`) keep a snapshot of what was reported and email `REPORTS_EMAIL` (or `NEXT_PUBLIC_SUPPORT_EMAIL`); set `resolved_at` once handled. Comments can be deleted by their author or the post's author. Choosing a friend username means agreeing to the Friends rules on `/support#friends-rules`.
- Receipt lines carry `isFood` (from the scan, changeable per line): non-food lines land on the Household shelf, which has no freshness tracking. The pantry photo scan takes `scene`: `haul` (just bought) or `shelves` (fridge or cupboard; items come in with no added date, so "Age unknown"). Photo reads get up to 75s per try at low thinking (`PHOTO_READ`, `PHOTO_THINKING`; the scan routes allow 120s).
- Built-in starter groceries count as part of a list only once someone has put one on a list, so an empty kitchen starts with empty lists.
- The shelves ("On your shelves") and the store lists are one set of items: anything that lands on the shelves (receipt, photo scan, typed, pasted, a finished trip) also becomes a line on its store's list, ticked because it's on hand (`listShelfItems` in `kitchen-app.tsx`, run by `updateAppData` for new pantry items and once per household per phone for older shelves). The shelves add the freshness details. The swipe deck asks about every line ("need it this week?"), shelf items included, with an "On your shelves now" hint and no blocking prompt. Used up or tossed, an item stays on its list (`rememberProduct`). A built-in starter grocery becomes the household's own (new id, `ownGrocery`) once it's on a list. Trips can be removed from Spending: receipt-added pantry rows carry `fromPurchaseId` and can go with the trip, and a kept receipt copy is deleted (`DELETE /api/receipts/uploads/{id}`). Receipts read at medium thinking (`RECEIPT_THINKING`) so names say what the product is; other photos stay at low.
- Swipe cards (grocery deck and dinner votes) follow the finger via `lib/swipe-card.ts` (`useSwipeCard`): drag past about a third of the card or flick to decide, otherwise it springs back; `--swipe` drives the "Need it" / "Not this trip" stamps. A store's grocery deck remembers where it stopped on this phone (localStorage, up to 7 days). "Used it" / "Tossed it" on a counted item (`lib/pantry-count.ts`) asks how many and keeps the rest.
- `.page-enter` and `.swipe-card` animations use `backwards` fill so a finished animation leaves no transform (which would break `position:fixed` overlays and the drag).
- Meal cards flip (CSS `.flip-card`) to show ingredients and directions on the back. Bottom sheets close when pulled down (`lib/sheet-drag.ts`). In the App Store app, `--keyboard-inset` lifts sheets above the keyboard when iOS doesn't shrink the view, and the focused field is scrolled into view (`native/native-bridges.ts`).
- `button,input,select,textarea { font: inherit }` is unlayered, as in the original CSS, so buttons take their parent's size whatever text-* class they have; `.field` boxes are excluded and keep 13px (or their own text-*). Size a button's label with a `<span>` inside it.
- The App Store age rating is overridden to 18+ because the Gemini API terms bar apps likely to be used by under-18s; the privacy policy says 18+ too.
- See `docs/household-sharing.md` and `docs/waste-stats-honesty.md` for the sharing model and how waste/savings stats must be counted.

## Product

The phone-first app opens on Home (shortcuts, then household level, savings ("You've saved $"), goals and the recap card), with five bottom tabs (Home, Swipe, Pantry, Meals, Friends), a fridge-first swipe deck that adds only missing groceries on a match, savings goals, a shareable 9:16 recap card, optional confetti celebrations, a 3-screen intro, a setup flow (invite, store and budget, goal), 20 hideable starter dinners, and install-as-app support. It also includes pantry scanning and freshness tracking, meal suggestions and recipe-photo import, swipe-based grocery planning with store and budget estimates, receipt-scanned and manual grocery spending history, food-use and waste tracking, weekly recap cards, household-wide level progression, and shared kitchen data across separate accounts. Friends can share private meal posts, recipes, and challenges.

## Design rules

- The design must not drift. Keep the existing look exactly; style with Tailwind utilities and the existing tokens.
- Keep the app warm, playful, and easy to read with Yellow Sun #E5C48A, Salmon Pink #F08C5B, Coral Reef #D87163, Ocean Waters #3E6778, Denim Blue #1E2F4F, and warm cream #FFF8EE. Rounded shapes, playful game-like progress, encouraging non-guilt-tripping copy. It should feel human-crafted, not like a generic AI template.

## Commands

- `npm run dev` · `npm run build` · `npm run typecheck` · `npm test` · `npm run lint`
- `npm run codegen` — after editing `lib/api/openapi.yaml`
- `npm run native:build` — the App Store app's screens into `native/dist`. `npm run ios:sync` builds them and copies them into `ios/`; run it after changing anything the app shows. `npm run native:dev` serves them locally.
- `npm run db:generate` — after editing the Drizzle schema; writes a new SQL file to `supabase/migrations/`. RLS and storage buckets go in a hand-written migration beside it.
- Tests use Node's built-in runner; runtime imports between `lib/` files must use the `.ts` extension. The recipe-link reader's tests use saved HTML in `lib/server/__fixtures__/`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

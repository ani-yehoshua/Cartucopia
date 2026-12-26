# Cartucopia on the App Store

The iPhone app is the same kitchen as the website, wrapped with Capacitor. Its screens are bundled inside the app; it signs in with email codes and talks to the API at `https://www.cartucopiaapp.com`. It is free with nothing to buy, so Apple's in-app purchase system never applies.

Builds run on GitHub's Macs, so no Mac is needed.

## One-time setup

1. **Apple Developer Program** ($99/year) at developer.apple.com.
2. **App Store Connect → Apps → +** a new iOS app:
   - Name: Cartucopia · Primary language: English (U.S.)
   - Bundle ID: `app.cartucopia` (register it under Certificates, IDs & Profiles → Identifiers first if it isn't offered). It can't change after the first upload; to use another, change `appId` in `capacitor.config.ts` and `PRODUCT_BUNDLE_IDENTIFIER` in `ios/App/App.xcodeproj/project.pbxproj`.
   - SKU: anything, e.g. `cartucopia-ios`
3. **App Store Connect → Users and Access → Integrations → App Store Connect API → +** a key with the **App Manager** role. Download the `.p8` file (only offered once).
4. **GitHub → repo → Settings → Secrets and variables → Actions**:
   - Secrets: `APPLE_TEAM_ID`, `APP_STORE_CONNECT_KEY_ID`, `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_KEY_P8` (the whole `.p8` text).
   - Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (the same public values Vercel has).
5. **Vercel → Environment Variables** (Production):
   - `NEXT_PUBLIC_SUPPORT_EMAIL`: the address shown on /support and /privacy. Apple requires a way to reach you.
   - `APP_REVIEW_EMAIL` and `APP_REVIEW_CODE` (Sensitive): a review-only address you make up (e.g. `review@` your domain) and a random 10-digit code. Apple's reviewers sign in with these.
   - Redeploy.
6. **Supabase → Authentication → Sign In / Providers → Email**: Email OTP Length **6**.
7. **Google AI Studio**: turn on billing for the Gemini key. On the free tier Google may use what's sent to improve its products, which the consent screen and privacy page don't promise against.

## Each release

1. GitHub → **Actions → iOS → TestFlight → Run workflow**, with the version (e.g. `1.0`). The build number is the run number.
2. About 15 minutes later it appears in App Store Connect → TestFlight. Install it on your phone with the TestFlight app and try it.
3. When it's good: App Store Connect → the app → the version → choose the build → **Add for Review**.

Changing what the app shows needs a new build. Server-only changes (API, database) go live with a Vercel deploy and need none.

## What to enter in App Store Connect

- **Privacy Policy URL:** `https://www.cartucopiaapp.com/privacy` · **Support URL:** `https://www.cartucopiaapp.com/support`
- **Category:** Food & Drink · **Price:** Free · **Age rating:** 18+ (override). Questionnaire: Messaging and Chat = Yes (comments on friends' posts), Contests = Infrequent (friend challenges), everything else None/No. The calculated rating is 4+, but Google's Gemini API terms bar apps "directed towards or likely to be accessed by individuals under the age of 18", so it's overridden to 18+. Contests makes Apple skip Afghanistan and Morocco.
- **App Privacy** ("nutrition label"). Data is not used for tracking. Collected and linked to the user, for App Functionality only:
  - Contact Info → Email Address
  - User Content → Photos or Videos; Other User Content (meals, lists, comments)
  - Financial Info → Other Financial Info (grocery spending they record)
  - Identifiers → User ID
- **App Review Information → Sign-in required:** user name = `APP_REVIEW_EMAIL`, password = `APP_REVIEW_CODE`, and in Notes:

  > Cartucopia signs in with a code sent by email. For review, tap Sign in, enter the email above, tap "Email me a sign-in code", then type the 10-digit code given as the password and tap "Sign in to Cartucopia". Photo and link reading uses Google Gemini; the app asks permission the first time (Account → Photo and link reading turns it off). Account deletion: Household (top of any screen) → Account → Delete account. Friends (bottom tab): tap a friend's name to report, remove or block them; the ⋯ on a post or shared recipe and the flag on a comment report it or block its author; people delete their own comments and any comment on their own posts. Reports go to our support inbox and are reviewed within 24 hours. Choosing a friend username means agreeing to the Friends rules (www.cartucopiaapp.com/support#friends-rules). The app sells nothing.

- **Screenshots:** 6.9" iPhone (1320 × 2868) is the one size required. Take them in the Simulator or on a phone from TestFlight.

## How the review rules are met

| Guideline | Where |
| --- | --- |
| 3.1 payments | Nothing to buy; no links to outside purchases. |
| 4.2 minimum functionality | Bundled screens (works offline to open), native haptics, native share sheet with the recap image, camera and photo permissions, splash screen. |
| 5.1.1(v) account deletion | Household → Account → Delete account (`DELETE /api/account`). |
| 5.1.2(i) third-party AI | `native/ai-consent.tsx` asks before the first request to Gemini; Account has the off switch. |
| 1.2 user-generated content | Friends rules agreed when choosing a username (`/support#friends-rules`); report a post, comment, recipe or account (`POST /api/friends/reports` → `content_reports` + email to `REPORTS_EMAIL` or `NEXT_PUBLIC_SUPPORT_EMAIL`); block (`friend_blocks`); remove friend; delete comments. Contact info on `/support`. |
| 2.1 demo account | `APP_REVIEW_EMAIL` + `APP_REVIEW_CODE` (`/api/auth/review-sign-in`). |
| Privacy permission strings | `ios/App/App/Info.plist` (camera, photo library, save to Photos). |

## Not in the app yet

- The website's share target (sharing a link or list into Cartucopia from another app) needs an iOS Share Extension.
- Fonts load from Google Fonts like the website, so the very first open without internet shows fallback fonts.
- An Android build: `npx cap add android` would add one; the API already allows the Android origin.

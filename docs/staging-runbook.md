# The test copy of the site (staging)

Staging runs the same code as almstins.com with its own empty database and Stripe in test mode. Stripe's test cards go through checkout, plan changes and cancellations there, and no real money moves.

It runs at Render's free address for the service, such as `https://almstins-staging.onrender.com`. If that name is taken, Render adds a suffix; use the address Render shows. Below, `STAGING` means that address.

What the code does when `SITE_MODE=staging` (src/lib/siteMode.ts, src/middleware/staging.ts):

- Every page shows an orange strip at the top: "Test site. Stripe test mode: no real charges."
- Every response carries `X-Robots-Tag: noindex, nofollow`, so search engines leave it out.
- Billing stops with an error if the Stripe key is a live key. The live site likewise stops if it is given a test key.

## Setting it up (once)

### 1. Database (Render)

1. Create a new Postgres database for staging. Never point staging at the live database.
2. Copy the live database's tables into it, with no data. On your own computer, with both connection strings from Render's database pages (the "External Database URL"):

   ```bash
   pg_dump --schema-only --no-owner --no-privileges "LIVE_URL" | psql "STAGING_URL"
   ```

   Replace `LIVE_URL` and `STAGING_URL` with the two strings. They are passwords; don't paste them into a chat. If psql prints errors, save them and ask before going on.

### 2. Web service (Render)

Create a second web service from the same GitHub repository:

| Field | Value |
|---|---|
| Name | `almstins-staging` |
| Branch | `production` |
| Build command | the same as the live service |
| Start command | the same as the live service |
| Auto-deploy | On. Every merge reaches staging first; the live site still waits for Manual Deploy. |

### 3. Stripe test mode

1. In the Stripe dashboard, switch on **Test mode** and copy the test secret key (`sk_test_...`) from Developers, API keys.
2. On your own computer, in the AlmsTins folder, run:

   ```bash
   STRIPE_TEST_KEY=sk_test_PASTE_HERE node src/scripts/stagingTestPrices.mjs --webhook STAGING
   ```

   It makes the 15 test prices (wallet tracking 6, Verify 4, Agentics 4, Receivables 1) and the webhook, then prints the lines to paste into Render. It refuses a live key. Every product gets Stripe's tax code for business software (`txcd_10103001`), which checkout needs: Stripe Managed Payments refuses a product without one ("the product tax code is missing"). Running it again adds the code to products made before it was set, and reuses the prices; the webhook is made only the first time, so keep the `STRIPE_WEBHOOK_SECRET` line it prints.

### 4. Settings on the staging service (Render, Environment)

**Set new for staging:**

| Setting | Value |
|---|---|
| `SITE_MODE` | `staging` |
| `DATABASE_URL` | the staging database's Internal Database URL |
| `AUTH_URL` | `STAGING` |
| `AUTH_SECRET` | a new random value, not the live one |
| `STRIPE_SECRET_KEY` | the `sk_test_...` key |
| `STRIPE_WEBHOOK_SECRET` and the 15 `STRIPE_PRICE_...` lines | from the script |
| `VERIFY_BILLING_TESTERS`, `AGENTICS_BILLING_TESTERS` | your staging account ids, after you sign up (step 6) |

**Leave out:**

| Setting | Why |
|---|---|
| `CRON_SECRET` | No scheduled jobs run on staging (no price alerts, no notice emails). |
| `PUBLIC_GA_ID`, `GA4_...` | Test visits stay out of Google Analytics. |
| `STRIPE_COUPON_VERIFY_FOUNDING` | Unless you make a test coupon to try the founding price. |
| `GITHUB_ID`, `GITHUB_SECRET` | A GitHub sign-in app allows one callback address; staging would need its own app. |

**Copy from the live service:** everything else (email sending, the blockchain and lookup API keys, the admin emails). Staging then shares those API quotas with the live site, and it sends real emails, but only to the accounts you make on it.

### 5. Google sign-in (optional)

In Google Cloud, Credentials, the OAuth client the live site uses: add `STAGING/api/auth/callback/google` to the authorized redirect URIs. Without it, sign in on staging with an email link or a password.

### 6. First sign-in

1. Open `STAGING`, check the orange strip is there, and sign up.
2. Your account id is in the Account menu at the top right, with a copy button. Put it in `VERIFY_BILLING_TESTERS` and `AGENTICS_BILLING_TESTERS`, then save; Render restarts the service. Receivables is open to every account already.

## Testing a purchase

- Card `4242 4242 4242 4242`, any future date, any CVC, any postcode: the payment succeeds.
- Card `4000 0025 0000 3155`: asks for the bank's extra check (3D Secure) first.
- Card `4000 0000 0000 9995`: declined (insufficient funds).

Every step shows in the Stripe dashboard with Test mode on. Nothing appears in live mode.

To see a renewal or a plan ending without waiting a month, use Stripe's test clocks (Billing, Subscriptions, Test clocks): make a customer on a clock, subscribe it, and move the clock forward.

## Things to know

- Render's free plans have limits: a free service sleeps when nobody uses it, so the first visit after a while is slow, and the free database may expire. Check what Render shows when you create them.
- Staging's database starts empty: no wallets, no Verify records, no customers.
- `/robots.txt` is the same file as the live site's; the `noindex` header is what keeps staging out of search.

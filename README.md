# KlubMoney DealLink

Bulk buyer/supplier marketplace prototype. The front end lets suppliers list bulk inventory, buyers post purchasing needs, and the matching logic ranks possible offers using product keyword overlap, available quantity, unit price and estimated freight per unit.

## What is in this repository

- `index.html`: responsive marketplace, buyer request form, supplier bulk listing form, search/filter, indicative matching, and 15% / 85% commission calculator.
- `backend/worker.js`: Cloudflare Worker API for submitting listings, public approved listings, supplier matching, and secret-protected review endpoints.
- `backend/schema.sql`: Cloudflare D1 base database schema.
- `backend/migrations/0002_stripe_connect_marketplace.sql`: seller connected-account and order tables for Stripe Connect.
- `wrangler.toml`: Cloudflare Worker deployment configuration template.

## Current state and important limits

The website front end is committed to GitHub. Until the Cloudflare backend is deployed and configured in `index.html` (`API_BASE`), forms use browser-local demo storage and do not share submissions across devices.

The API stores new submissions as `pending`. They are not public until an administrator approves them. Public listing responses never include supplier or buyer email addresses. The admin review endpoints require the `ADMIN_TOKEN` Worker secret.

The 15% platform / 85% supplier split is a proposed commercial arrangement only. Define the exact fee basis, when it is earned, refunds, cancellations, taxes, disputes and who collects payment in a written agreement accepted by the relevant parties. Do not represent the fee as automatically owed or charge anyone without that agreement.

Stripe Connect marketplace checkout is implemented as a test-mode scaffold. Sellers must complete Stripe Express onboarding and accept the 15% commission terms. Buyer checkout uses destination charges and a 15% application fee on the merchandise subtotal; freight is passed through to the seller and excluded from the commission basis. Stripe processing fees are charged to the platform for destination charges, so they reduce KlubMoney's net commission. No live payment is enabled. Do not paste payment secrets into this repository or browser code.

This is an early MVP scaffold, not a production-ready brokerage. Before collecting real leads, add Cloudflare Turnstile or equivalent anti-abuse protection, request rate limiting, admin review UI, verified business onboarding, terms/privacy/consent flows, data deletion/export, audit logging, backups and security review. Matching is a keyword/price heuristic, not an AI guarantee or verified lowest-market-price claim. Confirm product equivalence, stock, freight, taxes, delivery and supplier credentials directly.

## Deploy the shared API on Cloudflare

A deployment workflow is included at **Actions → Deploy DealLink API to Cloudflare → Run workflow**. It applies the versioned D1 migrations, stores the private admin token as a Worker secret, deploys the Worker, updates the storefront API URL, and verifies the health endpoint. It keeps live payments disabled.

One-time Cloudflare setup:

1. Create or sign in to a Cloudflare account.
2. Create a D1 database named `klubmoney-deallink` and copy its database ID.
3. Create a Cloudflare API token scoped to the account with **Workers Scripts: Edit** and **D1: Edit** permissions.
4. In the GitHub repository, open **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `CLOUDFLARE_D1_DATABASE_ID`
   - `DEALLINK_ADMIN_TOKEN` (generate a private random value of at least 32 characters; never paste it into chat or commit it)
5. Optional, for Stripe test-mode seller onboarding and checkout only, add `STRIPE_TEST_SECRET_KEY` (must begin with `sk_test_`) and `STRIPE_TEST_WEBHOOK_SECRET` (must begin with `whsec_`). Do not add live keys.
6. Run the Cloudflare deployment workflow from the Actions tab. It will set the storefront API URL automatically after deployment.

The Pages workflow also exists, but GitHub's Actions integration cannot create the Pages site in this repository. One-time owner action: **Settings → Pages → Build and deployment → Source: GitHub Actions → Save**. After that, pushes deploy the storefront automatically.

Cloudflare free-plan limits apply. A free software license does not guarantee free hosting or payment processing.

## Shareable deal links and owner dashboard

- After the shared API is deployed, approved listings have stable public URLs using `?listing=LISTING_ID`. The marketplace card's **Copy deal link** button copies the URL for manual sharing.
- Private owner dashboard: `/admin.html`. Enter the `ADMIN_TOKEN` Worker secret to review pending buyer/supplier leads and inspect order status and commission amounts. The token is held in page memory only and is not written to browser storage.
- Only webhook-confirmed `paid` orders count as gross recorded commission. Pending checkout amounts are estimates, not earnings. Refunded and disputed orders require manual reconciliation.
- The 15% application fee is only the proposed private-marketplace configuration. It is not automatically applicable to public procurement, tenders, referrals, or transactions where parties have not expressly accepted the fee terms. Stripe processing fees, refunds, disputes, taxes and payout timing affect net proceeds.

## Admin review API

Use a private HTTP client such as curl. Never expose the token in the public website.

- List pending submissions: `GET /api/admin/pending` with header `Authorization: Bearer YOUR_ADMIN_TOKEN`.
- Approve: `POST /api/admin/review` with JSON `{"id":"LISTING_ID","status":"active"}`.
- Reject: same endpoint with `{"id":"LISTING_ID","status":"rejected"}`.

The API accepts buyer and supplier submissions at `POST /api/listings`. Public approved listings are available at `GET /api/listings`. Matching is available at `GET /api/matches?product=...&quantity=...&unit=...&target=...`.

## Stripe Connect test checkout

Global buyer and supplier listing locations are accepted, but the current Express onboarding code creates US connected accounts only. Treat DealLink as global lead intake, not global payout infrastructure, until country eligibility, cross-border capabilities, local compliance and payout support are implemented and tested.


- Seller onboarding: `POST /api/connect/onboard`; sellers must affirmatively accept the 15% commission terms before Stripe Express onboarding.
- Seller status: `GET /api/connect/status?seller_id=...`.
- Create a test buyer checkout: `POST /api/checkout/create` with `listingId`, `quantity`, and optional `buyerEmail`.
- Buyer checkout is available only for approved supplier listings whose seller has completed onboarding and has the Transfers capability active.
- DealLink takes 15% of merchandise subtotal using `application_fee_amount`; freight is excluded. Supplier receives the remaining merchandise amount plus freight, before any applicable adjustments.
- Destination charges make the platform responsible for Stripe processing fees, refunds and disputes. Account for those costs; the 15% is gross commission, not guaranteed net profit.
- Webhooks verify Stripe signatures and update order status. Webhook endpoint: `POST /api/stripe/webhook`.
- This scaffold is not production-ready: add inventory reservation/stock decrement, idempotency keys, tax treatment, full refund and transfer-reversal handling, dispute operations, seller verification, rate limits, privacy/terms and security review before real transactions.
- Never enable live payments until legal/payment responsibilities are confirmed and the owner explicitly authorizes activation.


## Local checks

This repository includes a zero-dependency Node smoke test suite. With Node.js 22 or newer installed, run:

    npm test

The GitHub Actions workflow runs these checks on pushes and pull requests. It verifies storefront JavaScript syntax, the Worker health response, public listing privacy, product matching, buyer-request moderation, and CORS preflight behavior.

## Commerce engine evaluation

See [docs/ENGINE-ARCHITECTURE.md](docs/ENGINE-ARCHITECTURE.md) for the Spree Commerce 6 versus Mercur / Medusa decision. Both are useful open-source projects, but they overlap in seller, order, commission and payout ownership. DealLink must use one authoritative commerce engine for live orders; the current Cloudflare Worker is an MVP intake/matching prototype, not a deployed Spree or Mercur runtime.

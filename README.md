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

## Deploy the shared API on Cloudflare (free tier subject to Cloudflare limits)

1. Create a Cloudflare account and open Workers & Pages.
2. Create a D1 database named `klubmoney-deallink`.
3. In D1, open the database console and execute the contents of `backend/schema.sql`.
4. Execute `backend/migrations/0002_stripe_connect_marketplace.sql` once after the base schema. Do not run the migration twice.
5. Create a Worker named `klubmoney-deallink-api` and deploy the contents of `backend/worker.js`.
6. Add a D1 binding named `DB` pointing to the database you created.
7. Add Worker secrets: `ADMIN_TOKEN` (random and private), `STRIPE_SECRET_KEY` (Stripe test secret beginning `sk_test_`), and `STRIPE_WEBHOOK_SECRET` (test webhook signing secret beginning `whsec_`). Never put these in GitHub or the browser.
8. Set Worker variables: `SITE_URL` to the exact published site origin, `ALLOWED_ORIGIN` to that same origin, and `LIVE_PAYMENTS_ENABLED` to `false`. The Worker intentionally refuses live secret keys and keeps live payments disabled.
9. In Stripe test mode, create a webhook endpoint at `https://YOUR-WORKER-URL/api/stripe/webhook` and subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `charge.refunded`, and `charge.dispute.created`. Save its test signing secret as `STRIPE_WEBHOOK_SECRET` in Cloudflare.
10. Test `GET https://YOUR-WORKER-URL/api/health`.
11. In `index.html`, set `API_BASE` to your Worker origin, without a trailing slash, and commit the change.
12. Publish the front end with GitHub Pages: repository Settings → Pages → Build and deployment → GitHub Actions.

## Admin review API

Use a private HTTP client such as curl. Never expose the token in the public website.

- List pending submissions: `GET /api/admin/pending` with header `Authorization: Bearer YOUR_ADMIN_TOKEN`.
- Approve: `POST /api/admin/review` with JSON `{"id":"LISTING_ID","status":"active"}`.
- Reject: same endpoint with `{"id":"LISTING_ID","status":"rejected"}`.

The API accepts buyer and supplier submissions at `POST /api/listings`. Public approved listings are available at `GET /api/listings`. Matching is available at `GET /api/matches?product=...&quantity=...&unit=...&target=...`.

## Stripe Connect test checkout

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

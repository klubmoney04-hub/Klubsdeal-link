# DealLink commerce engine plan

## Goal

DealLink is a B2B bulk-sourcing marketplace: buyers publish purchase requirements; suppliers publish offers; the platform compares product fit, volume, unit price, freight and delivery constraints; accepted orders produce an agreed, disclosed platform commission.

## The two engines are not safe to run as equal sources of truth

Spree and Mercur both own overlapping commerce domains: seller identity, product/offer records, carts, orders, commissions and payout state. Running both as live commerce engines for the same listings would create duplicate inventory, conflicting order status, inconsistent refunds and two financial ledgers.

Use both projects in the engineering process, but select one authoritative engine for production:

- **Spree Commerce 6:** preferred production foundation for DealLink's B2B/wholesale direction. Its current open-source core includes marketplace seller onboarding, seller panels, split orders, commissions and payout ledger features. Its B2B/wholesale capabilities also fit bulk buyers, price tiers and company accounts. The core is BSD-3-Clause. Check the license of each additional package and any Enterprise-only feature before adopting it.
- **Mercur 2 / Medusa:** maintain as the TypeScript marketplace reference and alternative. Its MIT-licensed open-source core adds sellers, offers, commissions, order groups, workflows and admin/vendor panels to Medusa. It is a strong option if the project prioritizes a TypeScript-first plugin architecture. Verify which payment, payout, compliance and enterprise integrations are included in the exact open-source release before relying on them.

## Integration boundary

1. Keep the current DealLink storefront and matching logic as the product requirements baseline.
2. Build the production commerce backend around one selected engine. Spree is the current recommendation because bulk procurement and wholesale are central, not incidental.
3. Use Mercur's documented module/workflow patterns as a design reference for custom buyer RFQs, supplier offer matching, approval queues and audit trails. Do not connect a second live order or payout ledger.
4. Before migrating data, define one canonical mapping for buyers, suppliers, catalog items, offers, RFQs, order groups, commission lines, refunds and payouts.
5. Keep Stripe test mode only during development. Live payments require a separate launch checklist, verified seller agreements, refund/dispute/tax handling and explicit activation.

## Runtime reality

The current backend/worker.js is a Cloudflare Worker with D1 bindings. It cannot host a Rails application or a full Medusa/Mercur Node/PostgreSQL application. Spree requires its supported Docker/Rails runtime. Mercur requires its supported Node/Bun/PostgreSQL runtime (and any additional services required by the selected release). These runtimes need a separate compatible host and database; open-source software does not make hosting, domains, email, storage or payment processing automatically free.

## Current phase

The repository remains an MVP until the selected engine is installed, database-backed, integrated with the storefront, and tested end-to-end. The existing Worker/D1 API is a temporary prototype, not a claim that Spree or Mercur is already deployed.

# KlubMoney DealLink

A mobile-friendly, free-first prototype for connecting business buyers with suppliers.

## Current prototype
- Responsive marketplace landing page.
- Buyer request and supplier offer forms.
- Search and listing filters.
- 15% / 85% illustrative commission estimator.
- Sample listings to demonstrate the flow.
- Browser-local demo storage using localStorage.

## Important limitations
This first version is a front-end prototype. Submissions are saved only in the browser/device that created them. They are not sent to a shared database and cannot be seen by other visitors. Contact emails are not displayed on public listing cards. No accounts, identity verification, messaging, payments, commission collection, or automated scraping are enabled. Do not enter confidential or sensitive business information.

The 15% platform / 85% supplier split is a proposed commercial model, not an automatic charge. Before any live deal, the platform role, fee basis, timing, refunds, taxes, dispute handling, and supplier agreement must be clearly disclosed and accepted in writing. Obtain legal review for the operating jurisdictions and business model.

## Free static deployment (GitHub Pages)
1. Open the repository Settings.
2. Open Pages.
3. Under Build and deployment, choose Deploy from a branch.
4. Select the `main` branch and `/(root)`, then Save.
5. Wait for GitHub Pages to publish. The Pages URL will appear in Settings > Pages.

No custom domain or paid plan is required for the GitHub Pages URL. Deployment is not performed automatically by this repository commit.

## Next production milestone
Add a shared backend (for example Cloudflare Workers + D1) with server-side validation, abuse protection, admin review, verified business contacts, consent records, deletion/export flows, and access controls before collecting real business leads. Keep payments disabled until separately approved and legally reviewed.

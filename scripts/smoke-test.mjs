import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import worker from "../backend/worker.js";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const adminHtml = await readFile(new URL("../admin.html", import.meta.url), "utf8");
const workerSource = await readFile(new URL("../backend/worker.js", import.meta.url), "utf8");
const inlineScripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
assert.ok(inlineScripts.length, "index.html must contain its application script");
for (const [, source] of inlineScripts) new vm.Script(source, { filename: "index.inline.js" });
assert.match(html, /id="buyerForm"/, "buyer intake form exists");
assert.match(html, /id="sellerForm"/, "supplier intake form exists");
assert.match(html, /data-share=/, "live listings can expose copyable deal links");
assert.match(html, /listing=/, "listing links support direct listing views");
assert.match(adminHtml, /\/api\/admin\/pending/, "owner dashboard reads pending leads");
assert.match(adminHtml, /\/api\/admin\/orders/, "owner dashboard reads commission ledger");
assert.match(adminHtml, /not saved/, "owner token is not persisted");
const adminScripts = [...adminHtml.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
for (const [, source] of adminScripts) new vm.Script(source, { filename: "admin.inline.js" });
assert.match(html, /const API_BASE='';/, "frontend stays in demo mode until a real API URL is configured");

const sample = {
  id: "test-supplier-1", kind: "supply", company: "Test Wholesale",
  product: "Corrugated shipping boxes", quantity: 10000, unit: "cases",
  unit_price: 0.4, target_price: null, freight: 100, freight_budget: null,
  location: "Indianapolis, IN", details: "Test inventory only",
  contact_email: "private@example.test", status: "active",
  created_at: "2026-12-23T00:00:00.000Z", stripe_account_id: null,
  seller_status: null
};
const db = {
  prepare(sql) {
    return {
      sql, values: [],
      bind(...values) { this.values = values; return this; },
      async all() { return { results: [sample] }; },
      async first() { return null; },
      async run() { return { meta: { changes: 1 } }; }
    };
  }
};
const env = { DB: db, LIVE_PAYMENTS_ENABLED: "false" };
const call = (path, init = {}) => worker.fetch(new Request("https://deallink.test" + path, init), env);

{
  const res = await call("/api/health");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.payments, "test-mode-prepared-live-disabled");
}
{
  const res = await call("/api/listings");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.listings.length, 1);
  assert.equal(body.listings[0].product, sample.product);
  assert.equal("contact_email" in body.listings[0], false, "public listings must not expose contact email");
}
{
  const res = await call("/api/matches?product=corrugated%20shipping%20boxes&quantity=100&unit=cases&target=0.5");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.matches.length, 1);
  assert.equal(body.matches[0].matchScore, 1);
  assert.ok(body.matches[0].estimatedDeliveredUnit < 0.5);
}
{
  const res = await call("/api/listings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      kind: "demand", company: "Test Buyer",
      product: "Corrugated shipping boxes", quantity: 500, unit: "cases",
      target: 0.5, location: "Indianapolis, IN",
      contactEmail: "buyer@example.test", details: "Automated smoke test"
    })
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.status, "pending", "new submissions must not auto-publish");
}
{
  const res = await call("/api/stripe/webhook", { method: "OPTIONS" });
  assert.equal(res.status, 204);
}
console.log("DealLink smoke tests passed: frontend syntax, health, public privacy, matching, moderated buyer intake, and CORS.");

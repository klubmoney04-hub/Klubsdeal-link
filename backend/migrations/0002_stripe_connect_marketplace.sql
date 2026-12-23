ALTER TABLE listings ADD COLUMN seller_id TEXT;

CREATE TABLE IF NOT EXISTS sellers (
  id TEXT PRIMARY KEY,
  company TEXT NOT NULL,
  email TEXT NOT NULL,
  stripe_account_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'onboarding' CHECK (status IN ('onboarding','active','restricted','disabled')),
  commission_rate INTEGER NOT NULL DEFAULT 15 CHECK (commission_rate = 15),
  terms_version TEXT NOT NULL,
  terms_accepted_at TEXT NOT NULL,
  details_submitted INTEGER NOT NULL DEFAULT 0,
  transfers_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_sellers_status ON sellers(status);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  seller_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  subtotal_cents INTEGER NOT NULL,
  freight_cents INTEGER NOT NULL DEFAULT 0,
  commission_cents INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','expired','refunded','disputed')),
  connected_account_id TEXT NOT NULL,
  stripe_session_id TEXT,
  stripe_payment_intent_id TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_seller ON orders(seller_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_checkout_session ON orders(stripe_session_id) WHERE stripe_session_id IS NOT NULL;

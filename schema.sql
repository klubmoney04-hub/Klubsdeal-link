PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS listings (
 id TEXT PRIMARY KEY,
 seller TEXT NOT NULL,
 product TEXT NOT NULL,
 category TEXT NOT NULL DEFAULT '',
 quantity TEXT NOT NULL,
 price REAL NOT NULL CHECK(price > 0),
 location TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','closed')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_listings_status_created ON listings(status,created_at DESC);
CREATE TABLE IF NOT EXISTS buyer_requests (
 id TEXT PRIMARY KEY,
 buyer TEXT NOT NULL,
 product TEXT NOT NULL,
 quantity TEXT NOT NULL,
 target_price REAL,
 location TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','matched','closed')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_requests_status_created ON buyer_requests(status,created_at DESC);
-- No payment credentials, bank data, card data, or live payment tables are stored here.

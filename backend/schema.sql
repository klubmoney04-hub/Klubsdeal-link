CREATE TABLE IF NOT EXISTS listings (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('supply','demand')),
  company TEXT NOT NULL,
  product TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  unit_price REAL,
  target_price REAL,
  freight REAL NOT NULL DEFAULT 0,
  freight_budget REAL,
  location TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','rejected','closed')),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listings_status_kind ON listings(status, kind);
CREATE INDEX IF NOT EXISTS idx_listings_product ON listings(product);

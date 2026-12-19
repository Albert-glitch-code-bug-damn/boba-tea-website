-- The shop's shared data. Applied with:  npm run db:migrate   (see docs/maintenance-v1.md, "The database")
-- Times are Vietnam wall-clock time as text, "YYYY-MM-DDTHH:MM:SS", like everywhere else on the site.
-- Money is in whole dong.

-- One row per order. Demo orders (demo = 1) come from data/demo-orders.json through tools/seed-demo.cjs.
-- name, phone, address and note are the only personal details. Only a full admin ever gets them back, and the
-- Worker erases them 7 days after the order and deletes the whole order after 30 days (demo orders excepted).
CREATE TABLE orders (
  code         TEXT PRIMARY KEY,             -- PL + 8 random characters (demo orders: PL + 4 digits)
  created_at   TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('new', 'preparing', 'ready', 'done', 'cancelled')),
  demo         INTEGER NOT NULL DEFAULT 0,
  mode         TEXT NOT NULL CHECK (mode IN ('pickup', 'delivery')),
  payment      TEXT NOT NULL CHECK (payment IN ('cash', 'bank')),
  promo        TEXT NOT NULL DEFAULT '',
  subtotal     INTEGER NOT NULL,
  discount     INTEGER NOT NULL,
  delivery_fee INTEGER NOT NULL,
  total        INTEGER NOT NULL,
  ready_at     TEXT NOT NULL DEFAULT '',
  slot         TEXT NOT NULL DEFAULT '',
  lines        TEXT NOT NULL,                -- JSON: [{ id, size, sugar, ice, toppings, qty, unit, note }]
  name         TEXT NOT NULL DEFAULT '',
  phone        TEXT NOT NULL DEFAULT '',
  address      TEXT NOT NULL DEFAULT '',
  note         TEXT NOT NULL DEFAULT ''
);
CREATE INDEX orders_by_time ON orders (created_at);
CREATE INDEX orders_by_status ON orders (status, created_at);

-- Admin changes to a drink of data/menu.js: price, hidden. One row per changed drink.
CREATE TABLE menu_edits (
  id         TEXT PRIMARY KEY,
  price      INTEGER,                        -- NULL = the price in data/menu.js
  hidden     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- Drinks added on the admin page. item is the drink as JSON, in the same shape as data/menu.js.
CREATE TABLE added_items (
  id         TEXT PRIMARY KEY,
  item       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Photos uploaded on the admin page: one 400 x 400 JPEG per drink, at most 150 KB.
CREATE TABLE photos (
  id         TEXT PRIMARY KEY,
  data       BLOB NOT NULL,
  updated_at TEXT NOT NULL
);

-- Promo codes. Filled from data/menu.js by the seed; the admin page changes and adds them.
CREATE TABLE promos (
  code         TEXT PRIMARY KEY,
  kind         TEXT NOT NULL CHECK (kind IN ('percent', 'fixed')),
  value        INTEGER NOT NULL,
  min_subtotal INTEGER NOT NULL DEFAULT 0,
  active       INTEGER NOT NULL DEFAULT 1,
  updated_at   TEXT NOT NULL
);

-- Small settings: demo_newest (the newest demo order's date in data/demo-orders.json) and demo_shift (how many
-- days the demo orders have been moved forward since the seed).
CREATE TABLE meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

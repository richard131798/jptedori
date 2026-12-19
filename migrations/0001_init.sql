-- MoneyFactory Standard Single-Site D1 Schema (Minimal Indexes to Protect Write Quota)

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  path TEXT NOT NULL DEFAULT '/',
  meta TEXT NOT NULL DEFAULT '',
  referrer TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  sid TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id TEXT UNIQUE NOT NULL,
  buyer_email TEXT NOT NULL,
  unlock_code TEXT NOT NULL,
  amount_usd REAL NOT NULL DEFAULT 0,
  provider TEXT NOT NULL DEFAULT 'creem',
  status TEXT NOT NULL DEFAULT 'paid',
  referrer TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS published_guides (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  seo_title TEXT DEFAULT '',
  description TEXT DEFAULT '',
  category TEXT DEFAULT 'Guide',
  read_time TEXT DEFAULT '5 min read',
  intro TEXT DEFAULT '',
  sections_json TEXT DEFAULT '[]',
  comparison_table_json TEXT DEFAULT '',
  step_checklist_json TEXT DEFAULT '[]',
  copyable_box_json TEXT DEFAULT '',
  faqs_json TEXT DEFAULT '[]',
  cta_label TEXT DEFAULT '',
  cta_href TEXT DEFAULT '/editor/',
  cover_image TEXT DEFAULT '',
  cover_alt TEXT DEFAULT '',
  status TEXT DEFAULT 'draft',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS photo_drops (
  token TEXT PRIMARY KEY,
  data_url TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

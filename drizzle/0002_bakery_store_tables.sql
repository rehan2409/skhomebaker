DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  badge TEXT NOT NULL DEFAULT '',
  image_key TEXT,
  price_per_kg INTEGER,
  flat_price INTEGER,
  unit TEXT NOT NULL DEFAULT 'kg',
  kg_options_json TEXT NOT NULL DEFAULT '[0.5,1,1.5,2,3]',
  flavours_json TEXT NOT NULL DEFAULT '[]',
  stock INTEGER,
  visible INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  value INTEGER NOT NULL,
  cap INTEGER,
  min_order INTEGER NOT NULL DEFAULT 0,
  expiry TEXT,
  usage_limit INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'order',
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  fulfilment TEXT NOT NULL DEFAULT 'pickup',
  needed_date TEXT NOT NULL DEFAULT '',
  needed_time TEXT NOT NULL DEFAULT '',
  occasion TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  estimate INTEGER,
  discount INTEGER NOT NULL DEFAULT 0,
  coupon_code TEXT,
  urgent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'New enquiry',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  kg REAL,
  qty INTEGER NOT NULL DEFAULT 1,
  flavour TEXT NOT NULL DEFAULT '',
  cake_message TEXT NOT NULL DEFAULT '',
  unit_estimate INTEGER
);
--> statement-breakpoint
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  product_id INTEGER,
  created_at INTEGER NOT NULL
);

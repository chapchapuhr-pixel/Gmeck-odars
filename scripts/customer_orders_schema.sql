-- Customer & Admin Orders Schema (Cloudflare D1 / SQLite)
-- Matches the exact column style and conventions of `products`

-- 1. Customer details (remembers returning customers by phone number)
CREATE TABLE IF NOT EXISTS order_customers (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL UNIQUE,
  customer_location TEXT,
  default_notes TEXT,
  total_orders INTEGER NOT NULL DEFAULT 0,
  last_order_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_synced_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_order_customers_phone
  ON order_customers (customer_phone);

-- 2. Customer & Admin orders header table
-- status: 'PENDING' | 'CONFIRMED' | 'READY' | 'COMPLETED' | 'CANCELLED'
-- source: 'CATALOG' | 'AI_CHAT'
-- stock_deducted: 0 = not deducted (always 0 while PENDING), 1 = deducted on admin confirmation
CREATE TABLE IF NOT EXISTS customer_orders (
  id TEXT PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_id TEXT,
  shop_id TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_location TEXT,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'CATALOG',
  status TEXT NOT NULL DEFAULT 'PENDING',
  subtotal REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  currency_symbol TEXT NOT NULL DEFAULT 'TSh',
  created_by_user_id TEXT,
  created_by_name TEXT,
  confirmed_at TEXT,
  confirmed_by_name TEXT,
  stock_deducted INTEGER NOT NULL DEFAULT 0,
  stock_deducted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_synced_at TEXT,
  FOREIGN KEY (customer_id) REFERENCES order_customers(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_customer_orders_shop_id
  ON customer_orders (shop_id);

CREATE INDEX IF NOT EXISTS idx_customer_orders_status
  ON customer_orders (status);

CREATE INDEX IF NOT EXISTS idx_customer_orders_customer_phone
  ON customer_orders (customer_phone);

CREATE INDEX IF NOT EXISTS idx_customer_orders_created_at
  ON customer_orders (created_at DESC);

-- 3. Order line items (strictly selling_price only — never stores purchase_price)
CREATE TABLE IF NOT EXISTS customer_order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  variation TEXT,
  sku TEXT,
  unit TEXT NOT NULL DEFAULT 'pcs',
  selling_price REAL NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 1,
  line_total REAL NOT NULL DEFAULT 0,
  shop_id TEXT NOT NULL,
  shop_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_synced_at TEXT,
  FOREIGN KEY (order_id) REFERENCES customer_orders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_customer_order_items_order_id
  ON customer_order_items (order_id);

CREATE INDEX IF NOT EXISTS idx_customer_order_items_product_id
  ON customer_order_items (product_id);

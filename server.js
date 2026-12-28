import express from 'express';
import { createServer } from 'node:http';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzip } from 'node:zlib';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { Server } from 'socket.io';
import { ensureDietaryTagsSeeded, ensureIstanbulCatalogSeeded, ensureSupplyCostsSeeded, ensureTurkishCatalogSeeded } from './catalog-seed.js';

const { DATABASE_URL, STAFF_KEY } = process.env;
if (!DATABASE_URL || !STAFF_KEY) {
  throw new Error('Set DATABASE_URL and STAFF_KEY in .env');
}

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 5 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_CACHE_MAX = 2000;
const STAFF_ROLES = new Set(['kitchen', 'cashier', 'admin', 'administration']);
const STAFF_DEPARTMENTS = new Set(['kitchen', 'service', 'management']);
const PAY_TYPES = new Set(['monthly', 'hourly']);
const EXPENSE_CATEGORIES = new Set(['rent', 'utilities', 'marketing', 'maintenance', 'cleaning', 'other']);
const EXPENSE_RECURRENCES = new Set(['monthly', 'one_time']);
const DEFAULT_PNL_SETTINGS = {
  deductKdv: true,
  includeWaste: true,
  includePayroll: true,
  includeOperatingExpenses: true,
  prorateMonthly: true,
  includeOpenShifts: false
};
const PAYROLL_SECTIONS = [
  { key: 'kitchen', label: 'Kitchen Team', subtitle: 'Chef & Assistant Chef' },
  { key: 'service', label: 'Service Team', subtitle: 'Waiters & Cashier' },
  { key: 'management', label: 'Management', subtitle: 'Admin & Administration' }
];

function defaultStaffProfileForRole(role) {
  if (role === 'kitchen') return { department: 'kitchen', jobTitle: 'Kitchen Staff', payType: 'hourly' };
  if (role === 'cashier') return { department: 'service', jobTitle: 'Cashier', payType: 'hourly' };
  if (role === 'admin') return { department: 'management', jobTitle: 'Admin Manager', payType: 'monthly' };
  return { department: 'management', jobTitle: 'Administration Director', payType: 'monthly' };
}

function normalizePnlSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    deductKdv: typeof src.deductKdv === 'boolean' ? src.deductKdv : DEFAULT_PNL_SETTINGS.deductKdv,
    includeWaste: typeof src.includeWaste === 'boolean' ? src.includeWaste : DEFAULT_PNL_SETTINGS.includeWaste,
    includePayroll: typeof src.includePayroll === 'boolean' ? src.includePayroll : DEFAULT_PNL_SETTINGS.includePayroll,
    includeOperatingExpenses: typeof src.includeOperatingExpenses === 'boolean' ? src.includeOperatingExpenses : DEFAULT_PNL_SETTINGS.includeOperatingExpenses,
    prorateMonthly: typeof src.prorateMonthly === 'boolean' ? src.prorateMonthly : DEFAULT_PNL_SETTINGS.prorateMonthly,
    includeOpenShifts: typeof src.includeOpenShifts === 'boolean' ? src.includeOpenShifts : DEFAULT_PNL_SETTINGS.includeOpenShifts
  };
}
const RESERVED_USERNAMES = new Set(['system', 'root', 'guest', 'customer', 'table', 'staff', 'null', 'undefined', 'all']);
const RESERVED_TABLE_SLUGS = new Set(['admin', 'administration', 'cashier', 'kitchen', 'api', 'ipad', 'table', 'assets', 'attendance']);
const MEAL_ROLES = new Set(['main', 'side', 'drink', 'extra']);
const TAXONOMY_KINDS = new Set(['menu_category', 'craft_base', 'addon_section', 'product_type']);
const DIETARY_TAGS = new Set(['vegetarian', 'vegan', 'gluten_free', 'spicy', 'halal', 'contains_nuts', 'contains_dairy']);
const COURSE_KINDS = new Set(['immediate', 'starter', 'main', 'dessert']);
const WASTE_CATEGORIES = new Set(['spoiled', 'overcooked', 'dropped', 'guest_return', 'prep_trim', 'end_of_day', 'other']);
const DEFAULT_TOP_DISH_KEYS = ['margherita-pizza', 'chicken-sandwich', 'crispy-fries', 'mint-lemonade', 'halloumi-bites'];
const PAYMENT_METHODS = new Set(['cash', 'card', 'mobile', 'apple_pay']);
const APPLE_PAY_ENABLED = process.env.ENABLE_APPLE_PAY !== 'false';
const APPLE_PAY_DEMO = process.env.APPLE_PAY_DEMO !== 'false';

const SCHEMA_COLUMNS_SQL = `
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 1;
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS department text NOT NULL DEFAULT 'service';
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS job_title text NOT NULL DEFAULT '';
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS pay_type text NOT NULL DEFAULT 'hourly';
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS monthly_salary_minor bigint NOT NULL DEFAULT 0;
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS hourly_rate_minor integer NOT NULL DEFAULT 0;
  ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS bonus_minor bigint NOT NULL DEFAULT 0;
  CREATE TABLE IF NOT EXISTS operating_expenses (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL,
    category text NOT NULL DEFAULT 'other' CHECK (category IN ('rent', 'utilities', 'marketing', 'maintenance', 'cleaning', 'other')),
    amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
    recurrence text NOT NULL DEFAULT 'monthly' CHECK (recurrence IN ('monthly', 'one_time')),
    expense_date date NOT NULL DEFAULT CURRENT_DATE,
    include_in_pnl boolean NOT NULL DEFAULT true,
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  );
  ALTER TABLE menu_variants ADD COLUMN IF NOT EXISTS dietary_tags text[] NOT NULL DEFAULT '{}';
  ALTER TABLE menu_variants ADD COLUMN IF NOT EXISTS name_tr text NOT NULL DEFAULT '';
  ALTER TABLE menu_variants ADD COLUMN IF NOT EXISTS description_tr text NOT NULL DEFAULT '';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS course text NOT NULL DEFAULT 'immediate';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS held_until_fired boolean NOT NULL DEFAULT false;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS fired_at timestamptz;
  ALTER TABLE order_items ADD COLUMN IF NOT EXISTS voided_at timestamptz;
  ALTER TABLE order_items ADD COLUMN IF NOT EXISTS voided_by text;
  ALTER TABLE order_items ADD COLUMN IF NOT EXISTS void_type text;
  ALTER TABLE order_items ADD COLUMN IF NOT EXISTS void_reason text NOT NULL DEFAULT '';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS tip_minor bigint NOT NULL DEFAULT 0;
  ALTER TABLE menu_addons ADD COLUMN IF NOT EXISTS section text NOT NULL DEFAULT 'extra';
  ALTER TABLE menu_addons ADD COLUMN IF NOT EXISTS unit_cost_minor integer NOT NULL DEFAULT 0;
  ALTER TABLE menu_addons ADD COLUMN IF NOT EXISTS minutes integer NOT NULL DEFAULT 0;
  ALTER TABLE menu_addons ADD COLUMN IF NOT EXISTS craft_bases text[] NOT NULL DEFAULT '{}';
  ALTER TABLE menu_addons ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  ALTER TABLE menu_addons ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  ALTER TABLE menu_variants DROP CONSTRAINT IF EXISTS menu_variants_category_check;
  ALTER TABLE menu_variants ADD COLUMN IF NOT EXISTS craft_base text;
  ALTER TABLE menu_variants ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  ALTER TABLE menu_variants ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS product_type text NOT NULL DEFAULT 'General';
  ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
  ALTER TABLE inventory_items ALTER COLUMN storage_quantity TYPE numeric(14,3);
  ALTER TABLE inventory_items ALTER COLUMN reorder_level TYPE numeric(14,3);
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS acknowledged_at timestamptz;
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS waste_category text NOT NULL DEFAULT '';
  ALTER TABLE stock_movements ADD COLUMN IF NOT EXISTS waste_cost_minor bigint NOT NULL DEFAULT 0;
  ALTER TABLE stock_movements ALTER COLUMN storage_delta TYPE numeric(14,3);
  CREATE TABLE IF NOT EXISTS recipe_lines (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    variant_id integer REFERENCES menu_variants(id) ON DELETE CASCADE,
    addon_id integer REFERENCES menu_addons(id) ON DELETE CASCADE,
    inventory_item_id bigint NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
    quantity numeric(12,3) NOT NULL CHECK (quantity > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((variant_id IS NOT NULL AND addon_id IS NULL) OR (variant_id IS NULL AND addon_id IS NOT NULL))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS recipe_lines_variant_supply_idx ON recipe_lines (variant_id, inventory_item_id) WHERE variant_id IS NOT NULL;
  CREATE UNIQUE INDEX IF NOT EXISTS recipe_lines_addon_supply_idx ON recipe_lines (addon_id, inventory_item_id) WHERE addon_id IS NOT NULL;
  CREATE TABLE IF NOT EXISTS order_item_addons (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_item_id bigint NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
    addon_id integer NOT NULL REFERENCES menu_addons(id),
    grams integer NOT NULL CHECK (grams > 0)
  );
  CREATE INDEX IF NOT EXISTS order_item_addons_by_item ON order_item_addons (order_item_id);
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS tax_mode text NOT NULL DEFAULT 'tax_free';
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS tax_label text NOT NULL DEFAULT 'KDV';
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS tax_rate_pct numeric(6,2) NOT NULL DEFAULT 0;
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS service_label text NOT NULL DEFAULT 'Service charge';
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS service_charge_pct numeric(6,2) NOT NULL DEFAULT 0;
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS cover_fee_minor integer NOT NULL DEFAULT 0;
  ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS unit_cost_minor integer NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS kitchen_note text NOT NULL DEFAULT '';
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS discount_minor integer NOT NULL DEFAULT 0;
  ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS billing_override boolean NOT NULL DEFAULT false;
  CREATE TABLE IF NOT EXISTS session_bill_requests (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id bigint NOT NULL REFERENCES dining_sessions(id) ON DELETE CASCADE,
    device_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('shared', 'individual')),
    note text NOT NULL DEFAULT '',
    amount_minor bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (session_id, device_id, scope)
  );
  ALTER TABLE session_bill_requests ADD COLUMN IF NOT EXISTS settled_at timestamptz;
  ALTER TABLE session_bill_requests ADD COLUMN IF NOT EXISTS payment_id bigint;
  CREATE INDEX IF NOT EXISTS session_bill_requests_by_session ON session_bill_requests (session_id);
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'completed';
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_at timestamptz;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS refunded_by text;
  ALTER TABLE payments ADD COLUMN IF NOT EXISTS refund_reason text NOT NULL DEFAULT '';
  CREATE TABLE IF NOT EXISTS table_service_requests (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    table_id bigint NOT NULL REFERENCES dining_tables(id) ON DELETE CASCADE,
    session_id bigint REFERENCES dining_sessions(id) ON DELETE SET NULL,
    kind text NOT NULL DEFAULT 'Assistance',
    note text NOT NULL DEFAULT '',
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by text
  );
  CREATE INDEX IF NOT EXISTS table_service_requests_open_idx ON table_service_requests (table_id, status);
  CREATE OR REPLACE VIEW session_bill_totals AS
  SELECT s.id AS session_id,
         (CASE
            WHEN sub.subtotal_minor <= 0 THEN 0
            ELSE GREATEST(0, sub.subtotal_minor + calc.added_tax_minor + calc.service_minor + calc.eff_cover_minor - GREATEST(0, s.discount_minor))
          END)::numeric AS total_minor,
         pay.paid_minor::numeric AS paid_minor,
         sub.subtotal_minor,
         calc.tax_minor,
         calc.service_minor,
         calc.eff_cover_minor AS cover_fee_minor,
         (CASE
            WHEN sub.subtotal_minor <= 0 THEN 0
            ELSE LEAST(GREATEST(0, s.discount_minor)::bigint, sub.subtotal_minor + calc.added_tax_minor + calc.service_minor + calc.eff_cover_minor)
          END) AS discount_minor
  FROM dining_sessions s
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(i.quantity::bigint * i.unit_price_minor), 0)::bigint AS subtotal_minor
    FROM orders o
    JOIN order_items i ON i.order_id = o.id
    WHERE o.session_id = s.id AND i.voided_at IS NULL
  ) sub
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(p.amount_minor), 0)::bigint AS paid_minor
    FROM payments p
    WHERE p.session_id = s.id AND p.status = 'completed'
  ) pay
  CROSS JOIN LATERAL (
    SELECT
      (CASE
         WHEN sub.subtotal_minor <= 0 OR s.tax_mode = 'tax_free' OR s.tax_rate_pct <= 0 THEN 0
         WHEN s.tax_mode = 'exclusive' THEN ROUND(sub.subtotal_minor * s.tax_rate_pct / 100.0)
         WHEN s.tax_mode = 'inclusive' THEN ROUND(sub.subtotal_minor - (sub.subtotal_minor / (1.0 + s.tax_rate_pct / 100.0)))
         ELSE 0
       END)::bigint AS tax_minor,
      (CASE
         WHEN sub.subtotal_minor <= 0 OR s.tax_mode <> 'exclusive' OR s.tax_rate_pct <= 0 THEN 0
         ELSE ROUND(sub.subtotal_minor * s.tax_rate_pct / 100.0)
       END)::bigint AS added_tax_minor,
      (CASE
         WHEN sub.subtotal_minor <= 0 OR s.service_charge_pct <= 0 THEN 0
         ELSE ROUND(sub.subtotal_minor * s.service_charge_pct / 100.0)
       END)::bigint AS service_minor,
      (CASE
         WHEN sub.subtotal_minor <= 0 THEN 0
         ELSE GREATEST(0, s.cover_fee_minor)
       END)::bigint AS eff_cover_minor
  ) calc;
  CREATE TABLE IF NOT EXISTS menu_categories (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('menu_category', 'craft_base', 'addon_section', 'product_type')),
    key text NOT NULL,
    label text NOT NULL,
    slug text NOT NULL,
    blurb text NOT NULL DEFAULT '',
    default_role text NOT NULL DEFAULT 'main',
    default_category text NOT NULL DEFAULT 'Sandwiches',
    sort_order integer NOT NULL DEFAULT 0,
    active boolean NOT NULL DEFAULT true,
    deleted_at timestamptz,
    UNIQUE (kind, key)
  );
  ALTER TABLE menu_categories DROP CONSTRAINT IF EXISTS menu_categories_kind_check;
  ALTER TABLE menu_categories ADD CONSTRAINT menu_categories_kind_check CHECK (kind IN ('menu_category', 'craft_base', 'addon_section', 'product_type'));
  CREATE TABLE IF NOT EXISTS app_settings (
    key text PRIMARY KEY,
    value jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  );
`;

const DEFAULT_TAXONOMY_SEEDS_SQL = `
  INSERT INTO menu_categories (kind, key, label, slug, blurb, default_role, default_category, sort_order) VALUES
    ('menu_category', 'Pizza', 'Pizza', 'pizza', 'Wood-fired sourdough', 'main', 'Pizza', 1),
    ('menu_category', 'Sandwiches', 'Sandwiches', 'sandwiches', 'Grilled and toasted', 'main', 'Sandwiches', 2),
    ('menu_category', 'Appetizers', 'Appetizers', 'appetizers', 'Shareable starters', 'extra', 'Appetizers', 3),
    ('menu_category', 'Sides', 'Sides', 'sides', 'Crisp and fresh', 'side', 'Sides', 4),
    ('menu_category', 'Drinks', 'Drinks', 'drinks', 'Chilled and crafted', 'drink', 'Drinks', 5),
    ('craft_base', 'wrap-sandwich', 'Wrap & Sandwich', 'wrap-sandwich', '', 'main', 'Sandwiches', 1),
    ('craft_base', 'burger', 'Burger', 'burger', '', 'main', 'Sandwiches', 2),
    ('craft_base', 'shawarma', 'Shawarma', 'shawarma', '', 'main', 'Sandwiches', 3),
    ('craft_base', 'noodles-pasta', 'Noodles & Pasta', 'noodles-pasta', '', 'main', 'Sandwiches', 4),
    ('craft_base', 'pizza', 'Pizza', 'pizza', '', 'main', 'Pizza', 5),
    ('craft_base', 'plate', 'Plate', 'plate', '', 'main', 'Sandwiches', 6),
    ('addon_section', 'protein', 'Proteins', 'protein', '', 'main', 'Sandwiches', 1),
    ('addon_section', 'cheese', 'Cheeses', 'cheese', '', 'main', 'Sandwiches', 2),
    ('addon_section', 'veggie', 'Veggies & Toppings', 'veggie', '', 'main', 'Sandwiches', 3),
    ('addon_section', 'sauce', 'Sauces & Glazes', 'sauce', '', 'main', 'Sandwiches', 4),
    ('addon_section', 'extra', 'More Extras', 'extra', '', 'main', 'Sandwiches', 5),
    ('product_type', 'Proteins & Meat', 'Proteins & Meat', 'proteins-meat', '', 'main', 'General', 1),
    ('product_type', 'Vegetables', 'Vegetables', 'vegetables', '', 'main', 'General', 2),
    ('product_type', 'Fruits', 'Fruits', 'fruits', '', 'main', 'General', 3),
    ('product_type', 'Dairy & Cheese', 'Dairy & Cheese', 'dairy-cheese', '', 'main', 'General', 4),
    ('product_type', 'Dry Goods & Breads', 'Dry Goods & Breads', 'dry-goods-breads', '', 'main', 'General', 5),
    ('product_type', 'Oils & Sauces', 'Oils & Sauces', 'oils-sauces', '', 'main', 'General', 6),
    ('product_type', 'Beverages', 'Beverages', 'beverages', '', 'main', 'General', 7)
  ON CONFLICT (kind, key) DO NOTHING;
`;

const RAW_INVENTORY_SEEDS_SQL = `
  UPDATE inventory_items SET product_type = 'Oils & Sauces' WHERE sku = 'RAW-OIL-01' AND product_type = 'General';
  UPDATE inventory_items SET product_type = 'Dry Goods & Breads' WHERE sku = 'RAW-FLR-02' AND product_type = 'General';
  INSERT INTO inventory_items (name, sku, product_type, unit, storage_quantity, reorder_level, variant_id) VALUES
    ('Chicken Breast', 'RAW-CHK-01', 'Proteins & Meat', 'kg', 30, 8, NULL),
    ('Beef Shawarma (Raw)', 'RAW-SHW-02', 'Proteins & Meat', 'kg', 18, 5, NULL),
    ('Smoked Beef Brisket', 'RAW-BRK-03', 'Proteins & Meat', 'kg', 15, 5, NULL),
    ('Beef Pepperoni', 'RAW-PEP-04', 'Proteins & Meat', 'kg', 10, 3, NULL),
    ('Fresh Vegetables (Tomatoes, Greens & Peppers)', 'RAW-VEG-01', 'Vegetables', 'kg', 22, 6, NULL),
    ('Avocados, Onions & Pickles', 'RAW-VEG-02', 'Vegetables', 'kg', 14, 4, NULL),
    ('Fresh Fruits (Lemons, Peaches & Mint)', 'RAW-FRT-01', 'Fruits', 'kg', 15, 5, NULL),
    ('Buffalo Mozzarella & Cheddar', 'RAW-DAI-01', 'Dairy & Cheese', 'kg', 14, 4, NULL),
    ('Halloumi Cheese', 'RAW-DAI-02', 'Dairy & Cheese', 'kg', 9, 3, NULL),
    ('Artisan Wraps & Brioche Buns', 'RAW-BRD-01', 'Dry Goods & Breads', 'pcs', 200, 40, NULL),
    ('Sparkling Water & Iced Tea Base', 'RAW-BEV-01', 'Beverages', 'liters', 36, 10, NULL)
  ON CONFLICT DO NOTHING;
`;

const SCHEMA_EXTRAS_SQL = `
  ${SCHEMA_COLUMNS_SQL}
  ${DEFAULT_TAXONOMY_SEEDS_SQL}
  UPDATE menu_variants SET sort_order = id WHERE sort_order = 0;
  UPDATE menu_addons SET sort_order = id WHERE sort_order = 0;
  UPDATE menu_variants SET craft_base = 'wrap-sandwich' WHERE item_key = 'artisan-wrap' AND craft_base IS NULL;
  UPDATE menu_variants SET craft_base = 'burger' WHERE item_key = 'craft-burger' AND craft_base IS NULL;
  UPDATE menu_variants SET craft_base = 'shawarma' WHERE item_key = 'craft-shawarma' AND craft_base IS NULL;
  UPDATE menu_variants SET craft_base = 'noodles-pasta' WHERE item_key = 'craft-pasta' AND craft_base IS NULL;
  UPDATE menu_variants SET craft_base = 'pizza' WHERE item_key = 'craft-pizza' AND craft_base IS NULL;
  UPDATE menu_variants SET craft_base = 'plate' WHERE item_key = 'craft-plate' AND craft_base IS NULL;
  UPDATE menu_addons SET section = 'protein' WHERE section = 'extra' AND name ~* 'chicken|shawarma|brisket|beef|tender|patty|shrimp|pepperoni|ribeye|skewer';
  UPDATE menu_addons SET section = 'cheese' WHERE section = 'extra' AND name ~* 'mozzarella|cheddar|cheese|halloumi|parmesan|feta';
  UPDATE menu_addons SET section = 'veggie' WHERE section = 'extra' AND name ~* 'avocado|chickpea|onion|pickle|arugula|tomato|mushroom|olive|turnip';
  UPDATE menu_addons SET section = 'sauce' WHERE section = 'extra' AND name ~* 'aioli|mayo|sauce|glaze|harissa|toum|pesto|honey|tahini';
`;

const CRAFT_BASE_INGREDIENT_SEEDS_SQL = `
  UPDATE menu_addons SET craft_bases = ARRAY['wrap-sandwich'] WHERE craft_bases = '{}' AND name IN ('Grilled Chicken Breast', 'Crispy Chicken Tender', 'Avocado & Chickpea Topping', 'Roasted Garlic Aioli');
  UPDATE menu_addons SET craft_bases = ARRAY['burger'] WHERE craft_bases = '{}' AND name IN ('Smoked Beef Brisket', 'Aged Cheddar Slice', 'Caramelized Onions & Pickles', 'Truffle Mayo');
  UPDATE menu_addons SET craft_bases = ARRAY['shawarma'] WHERE craft_bases = '{}' AND name IN ('Beef Shawarma Strips', 'Spicy Harissa Glaze');
  UPDATE menu_addons SET craft_bases = ARRAY['noodles-pasta'] WHERE craft_bases = '{}' AND name IN ('Charred Herb Chicken Boost');
  UPDATE menu_addons SET craft_bases = ARRAY['pizza'] WHERE craft_bases = '{}' AND name IN ('Extra Buffalo Mozzarella');
  UPDATE menu_addons SET craft_bases = ARRAY['plate'] WHERE craft_bases = '{}' AND name IN ('Fresh Arugula & Tomato');
`;

const CRAFT_ADDONS_SQL = `
  INSERT INTO menu_addons (name, price, calories, protein_g, fiber_g, section, minutes, craft_bases) VALUES
    ('Extra Buffalo Mozzarella', 3500, 110, 7, 0, 'cheese', 0, ARRAY['pizza']),
    ('Avocado & Chickpea Topping', 3000, 95, 3, 5, 'veggie', 0, ARRAY['wrap-sandwich']),
    ('Charred Herb Chicken Boost', 5500, 160, 24, 0, 'protein', 2, ARRAY['noodles-pasta']),
    ('Roasted Garlic Aioli', 1500, 90, 0, 0, 'sauce', 0, ARRAY['wrap-sandwich']),
    ('Grilled Chicken Breast', 4500, 165, 28, 0, 'protein', 2, ARRAY['wrap-sandwich']),
    ('Beef Shawarma Strips', 5500, 210, 24, 0, 'protein', 2, ARRAY['shawarma']),
    ('Crispy Chicken Tender', 5000, 195, 22, 1, 'protein', 2, ARRAY['wrap-sandwich']),
    ('Smoked Beef Brisket', 6500, 230, 26, 0, 'protein', 2, ARRAY['burger']),
    ('Aged Cheddar Slice', 2500, 95, 6, 0, 'cheese', 0, ARRAY['burger']),
    ('Caramelized Onions & Pickles', 1500, 40, 1, 2, 'veggie', 0, ARRAY['burger']),
    ('Fresh Arugula & Tomato', 1500, 25, 1, 2, 'veggie', 0, ARRAY['plate']),
    ('Truffle Mayo', 2000, 110, 0, 0, 'sauce', 0, ARRAY['burger']),
    ('Spicy Harissa Glaze', 1500, 35, 0, 1, 'sauce', 0, ARRAY['shawarma']),
    ('Double Smash Beef Patty', 6000, 260, 28, 0, 'protein', 3, ARRAY['burger']),
    ('Smoky Burger Sauce', 1500, 85, 0, 0, 'sauce', 0, ARRAY['burger']),
    ('Sharp Wrap Cheddar', 2500, 90, 6, 0, 'cheese', 0, ARRAY['wrap-sandwich']),
    ('Marinated Chicken Shawarma', 4800, 175, 26, 0, 'protein', 2, ARRAY['shawarma']),
    ('Grilled Halloumi Cubes', 3500, 130, 10, 0, 'cheese', 1, ARRAY['shawarma']),
    ('Pickled Turnips & Sumac Onions', 1500, 30, 1, 2, 'veggie', 0, ARRAY['shawarma']),
    ('Toum Garlic Cream', 1500, 95, 0, 0, 'sauce', 0, ARRAY['shawarma']),
    ('Seared Garlic Shrimp', 6500, 140, 26, 0, 'protein', 3, ARRAY['noodles-pasta']),
    ('Aged Parmesan Shavings', 3000, 105, 9, 0, 'cheese', 0, ARRAY['noodles-pasta']),
    ('Sauteed Wild Mushrooms', 2500, 45, 3, 2, 'veggie', 1, ARRAY['noodles-pasta']),
    ('Creamy Alfredo Pesto', 2500, 135, 3, 0, 'sauce', 0, ARRAY['noodles-pasta']),
    ('Arrabbiata Chili Sauce', 2000, 55, 1, 1, 'sauce', 0, ARRAY['noodles-pasta']),
    ('Beef Pepperoni Slices', 5000, 190, 16, 0, 'protein', 0, ARRAY['pizza']),
    ('Roasted Chicken Pesto Strips', 4800, 165, 24, 0, 'protein', 2, ARRAY['pizza']),
    ('Kalamata Olives & Sweet Basil', 2000, 45, 1, 2, 'veggie', 0, ARRAY['pizza']),
    ('Chili Honey Drizzle', 1800, 70, 0, 0, 'sauce', 0, ARRAY['pizza']),
    ('Chargrilled Ribeye Strips', 7500, 250, 30, 0, 'protein', 4, ARRAY['plate']),
    ('Herb Lemon Chicken Skewers', 5000, 170, 28, 0, 'protein', 3, ARRAY['plate']),
    ('Feta & Zaatar Crumble', 3000, 110, 7, 0, 'cheese', 0, ARRAY['plate']),
    ('Tahini Lemon Dressing', 1500, 80, 2, 1, 'sauce', 0, ARRAY['plate'])
  ON CONFLICT (name) DO NOTHING;
`;

const CRAFT_BASES_SQL = `
  INSERT INTO menu_variants (item_key, category, name, description, size, price, unit_cost_minor, calories, protein_g, fiber_g, minutes, capacity, stock, meal_role, craft_base, active)
  SELECT v.item_key, v.category, v.name, v.description, v.size, v.price, v.unit_cost_minor, v.calories, v.protein_g, v.fiber_g, v.minutes, v.capacity, v.stock, 'main', v.craft_base, true
  FROM (VALUES
    ('artisan-wrap', 'Sandwiches', 'Artisan Tortilla Wrap', 'Warm toasted wrap base ready for your favorite proteins and sauces.', 'Regular', 15500, 5400, 440, 22, 4, 8, 6, 30, 'wrap-sandwich'),
    ('artisan-wrap', 'Sandwiches', 'Artisan Tortilla Wrap', 'Warm toasted wrap base ready for your favorite proteins and sauces.', 'Large', 19500, 6800, 580, 30, 6, 8, 6, 30, 'wrap-sandwich'),
    ('craft-burger', 'Sandwiches', 'Brioche Craft Burger', 'Toasted brioche bun with melted cheddar base ready to customize.', 'Regular', 19500, 6800, 610, 32, 3, 10, 5, 30, 'burger'),
    ('craft-burger', 'Sandwiches', 'Brioche Craft Burger', 'Toasted brioche bun with melted cheddar base ready to customize.', 'Large', 24500, 8600, 820, 46, 4, 10, 5, 30, 'burger'),
    ('craft-shawarma', 'Sandwiches', 'Levantine Shawarma Wrap', 'Spiced garlic flatbread wrap ready for shawarma, pickles, and sauces.', 'Regular', 17500, 6100, 520, 30, 3, 8, 6, 30, 'shawarma'),
    ('craft-shawarma', 'Sandwiches', 'Levantine Shawarma Wrap', 'Spiced garlic flatbread wrap ready for shawarma, pickles, and sauces.', 'Large', 22500, 7900, 710, 42, 4, 8, 6, 30, 'shawarma'),
    ('craft-pasta', 'Sandwiches', 'Noodles & Penne Bowl', 'Al dente pasta or wok noodles tossed in light herb butter.', 'Regular', 18500, 6500, 540, 18, 4, 9, 6, 30, 'noodles-pasta'),
    ('craft-pasta', 'Sandwiches', 'Noodles & Penne Bowl', 'Al dente pasta or wok noodles tossed in light herb butter.', 'Large', 23500, 8200, 720, 24, 6, 9, 6, 30, 'noodles-pasta'),
    ('craft-pizza', 'Pizza', 'Sourdough Craft Pizza Base', 'Hand-stretched stone-baked sourdough crust ready for your toppings.', 'Regular', 19000, 6650, 560, 22, 4, 10, 4, 30, 'pizza'),
    ('craft-pizza', 'Pizza', 'Sourdough Craft Pizza Base', '14-inch stone-baked sourdough crust ready for your toppings.', 'Large', 25000, 8750, 790, 31, 6, 12, 4, 30, 'pizza'),
    ('craft-plate', 'Sandwiches', 'Custom Grill Plate', 'Open platter with herb rice, greens, and warm flatbread.', 'Regular', 21000, 7350, 590, 34, 5, 11, 5, 30, 'plate'),
    ('craft-plate', 'Sandwiches', 'Custom Grill Plate', 'Open platter with herb rice, greens, and warm flatbread.', 'Large', 26500, 9275, 780, 48, 7, 11, 5, 30, 'plate')
  ) AS v(item_key, category, name, description, size, price, unit_cost_minor, calories, protein_g, fiber_g, minutes, capacity, stock, craft_base)
  WHERE NOT EXISTS (
    SELECT 1 FROM menu_variants m WHERE m.item_key = v.item_key AND m.size = v.size
  );
`;

async function ensurePayrollSeeded(targetDb) {
  const { rowCount } = await targetDb.query(
    "SELECT 1 FROM app_settings WHERE key = 'seeded_payroll_v1'"
  );
  if (rowCount > 0) return;

  const defaults = [
    ['kitchen', 'kitchen', 'Head Chef', 'monthly', 6500000, 45000, 500000],
    ['cashier', 'service', 'Cashier', 'hourly', 3500000, 28000, 120000],
    ['admin', 'management', 'Admin Manager', 'monthly', 5500000, 40000, 350000],
    ['director', 'management', 'Administration Director', 'monthly', 7500000, 50000, 600000]
  ];
  for (const [username, department, jobTitle, payType, monthlyMinor, hourlyMinor, bonusMinor] of defaults) {
    await targetDb.query(
      `UPDATE staff_accounts
       SET department = $2,
           job_title = CASE WHEN job_title = '' THEN $3 ELSE job_title END,
           pay_type = $4,
           monthly_salary_minor = CASE WHEN monthly_salary_minor = 0 THEN $5 ELSE monthly_salary_minor END,
           hourly_rate_minor = CASE WHEN hourly_rate_minor = 0 THEN $6 ELSE hourly_rate_minor END,
           bonus_minor = CASE WHEN bonus_minor = 0 THEN $7 ELSE bonus_minor END
       WHERE LOWER(username) = $1`,
      [username, department, jobTitle, payType, monthlyMinor, hourlyMinor, bonusMinor]
    );
  }

  await targetDb.query(
    `INSERT INTO staff_accounts (name, username, role, passcode_hash, department, job_title, pay_type, monthly_salary_minor, hourly_rate_minor, bonus_minor)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (username) DO NOTHING`,
    ['Kerem Sous', 'assistchef', 'kitchen', hashPasscode('kitchen123'), 'kitchen', 'Assistant Chef', 'hourly', 0, 32000, 150000]
  );
  await targetDb.query(
    `INSERT INTO staff_accounts (name, username, role, passcode_hash, department, job_title, pay_type, monthly_salary_minor, hourly_rate_minor, bonus_minor)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (username) DO NOTHING`,
    ['Deniz Server', 'waiter', 'cashier', hashPasscode('cashier123'), 'service', 'Waiter', 'hourly', 0, 26000, 100000]
  );

  const { rows: [expCount] } = await targetDb.query('SELECT COUNT(*)::int AS cnt FROM operating_expenses');
  if ((expCount?.cnt ?? 0) === 0) {
    await targetDb.query(
      `INSERT INTO operating_expenses (name, category, amount_minor, recurrence, expense_date, include_in_pnl, notes)
       VALUES
         ('Restaurant Rent', 'rent', 8500000, 'monthly', CURRENT_DATE, true, 'Main dining hall & kitchen lease'),
         ('Electricity, Gas & Water', 'utilities', 1800000, 'monthly', CURRENT_DATE, true, 'Monthly utility estimate')`
    );
  }

  await targetDb.query(
    "INSERT INTO app_settings(key, value) VALUES ('seeded_payroll_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
  );
}

function createDatabase(connectionString) {
  if (!connectionString.startsWith('pglite://')) {
    const pool = new pg.Pool({
      connectionString,
      ssl: process.env.PGSSLMODE === 'require' || /render\.com|neon\.tech|supabase\.co|railway\.app/i.test(connectionString)
        ? { rejectUnauthorized: false }
        : undefined
    });
    return {
      async init() {
        const { rows: [existing] } = await pool.query("SELECT to_regclass('public.dining_tables') AS tbl");
        if (!existing?.tbl) {
          await pool.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
          await pool.query(readFileSync(new URL('./kitchen.sql', import.meta.url), 'utf8'));
          console.log('Initialized PostgreSQL database from schema.sql and kitchen.sql');
        }
        await pool.query(SCHEMA_COLUMNS_SQL);
        await pool.query(CRAFT_ADDONS_SQL);
        await pool.query(CRAFT_BASES_SQL);
        await pool.query(SCHEMA_EXTRAS_SQL);
        const { rowCount: alreadySeededBases } = await pool.query(
          "SELECT 1 FROM app_settings WHERE key = 'seeded_base_ingredients_v1'"
        );
        if (!alreadySeededBases) {
          await pool.query(CRAFT_BASE_INGREDIENT_SEEDS_SQL);
          await pool.query(
            "INSERT INTO app_settings(key, value) VALUES ('seeded_base_ingredients_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
          );
        }
        const { rowCount: alreadySeededRaw } = await pool.query(
          "SELECT 1 FROM app_settings WHERE key = 'seeded_raw_inventory_v1'"
        );
        if (!alreadySeededRaw) {
          await pool.query(RAW_INVENTORY_SEEDS_SQL);
          await pool.query(
            "INSERT INTO app_settings(key, value) VALUES ('seeded_raw_inventory_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
          );
        }
        await ensureIstanbulCatalogSeeded(pool);
        await ensureSupplyCostsSeeded(pool);
        await ensureDietaryTagsSeeded(pool);
        await ensureTurkishCatalogSeeded(pool);
        await ensurePayrollSeeded(pool);
      },
      query: (sql, params) => pool.query(sql, params),
      connect: () => pool.connect()
    };
  }

  const rawDir = connectionString.slice('pglite://'.length);
  const dataDir = rawDir === 'memory' ? undefined : (rawDir || './.pgdata');
  const pglite = new PGlite(dataDir);
  let lockChain = Promise.resolve();

  async function connect() {
    let releaseFn;
    const held = new Promise(resolve => { releaseFn = resolve; });
    const prev = lockChain;
    lockChain = prev.then(() => held, () => held);
    await prev;
    return {
      query: (sql, params) => pglite.query(sql, params),
      release: () => releaseFn()
    };
  }

  async function query(sql, params) {
    const client = await connect();
    try {
      return await client.query(sql, params);
    } finally {
      client.release();
    }
  }

  async function init() {
    await pglite.waitReady;
    const { rows: [existing] } = await query("SELECT to_regclass('public.dining_tables') AS tbl");
    if (!existing?.tbl) {
      await pglite.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
      await pglite.exec(readFileSync(new URL('./kitchen.sql', import.meta.url), 'utf8'));
      await pglite.exec(SCHEMA_COLUMNS_SQL);
      await pglite.exec(CRAFT_ADDONS_SQL);
      await pglite.exec(CRAFT_BASES_SQL);
      await pglite.exec(SCHEMA_EXTRAS_SQL);
      await pglite.exec(CRAFT_BASE_INGREDIENT_SEEDS_SQL);
      await query(
        "INSERT INTO app_settings(key, value) VALUES ('seeded_base_ingredients_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
      );
      await pglite.exec(RAW_INVENTORY_SEEDS_SQL);
      await query(
        "INSERT INTO app_settings(key, value) VALUES ('seeded_raw_inventory_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
      );
      console.log(`Initialized embedded PostgreSQL database at ${dataDir}`);
    } else {
      await pglite.exec(SCHEMA_COLUMNS_SQL);
      await pglite.exec(CRAFT_ADDONS_SQL);
      await pglite.exec(CRAFT_BASES_SQL);
      await pglite.exec(SCHEMA_EXTRAS_SQL);
      const { rowCount: alreadySeededBases } = await query(
        "SELECT 1 FROM app_settings WHERE key = 'seeded_base_ingredients_v1'"
      );
      if (!alreadySeededBases) {
        await pglite.exec(CRAFT_BASE_INGREDIENT_SEEDS_SQL);
        await query(
          "INSERT INTO app_settings(key, value) VALUES ('seeded_base_ingredients_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
        );
      }
      const { rowCount: alreadySeededRaw } = await query(
        "SELECT 1 FROM app_settings WHERE key = 'seeded_raw_inventory_v1'"
      );
      if (!alreadySeededRaw) {
        await pglite.exec(RAW_INVENTORY_SEEDS_SQL);
        await query(
          "INSERT INTO app_settings(key, value) VALUES ('seeded_raw_inventory_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
        );
      }
      await pglite.exec(`
        ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS current_qr_token text;
        UPDATE dining_tables SET current_qr_token = qr_slug WHERE current_qr_token IS NULL;
        ALTER TABLE dining_tables ALTER COLUMN current_qr_token SET NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS dining_tables_current_qr_token_idx ON dining_tables (current_qr_token);
        ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS assigned_party text NOT NULL DEFAULT '';
        ALTER TABLE dining_tables ADD COLUMN IF NOT EXISTS qr_rotated_at timestamptz NOT NULL DEFAULT now();
        CREATE TABLE IF NOT EXISTS table_qr_tokens (
          token text PRIMARY KEY,
          table_id bigint NOT NULL REFERENCES dining_tables(id),
          issued_at timestamptz NOT NULL DEFAULT now(),
          expired_at timestamptz
        );
        INSERT INTO table_qr_tokens(token, table_id)
        SELECT current_qr_token, id FROM dining_tables
        ON CONFLICT (token) DO NOTHING;
        CREATE TABLE IF NOT EXISTS waitlist_entries (
          id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          party_name text NOT NULL,
          party_size integer NOT NULL CHECK (party_size > 0),
          status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'seated', 'cancelled')),
          assigned_table_id bigint REFERENCES dining_tables(id),
          created_at timestamptz NOT NULL DEFAULT now()
        );
        ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS qr_token text;
        ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS replacement_qr_token text;
        ALTER TABLE dining_sessions ADD COLUMN IF NOT EXISTS payment_confirmed_at timestamptz;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS qr_token text;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS device_id text NOT NULL DEFAULT '';
        ALTER TABLE order_items ADD COLUMN IF NOT EXISTS addons_summary text NOT NULL DEFAULT '';
        ALTER TABLE staff_accounts ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
        ALTER TABLE menu_variants ADD COLUMN IF NOT EXISTS unit_cost_minor integer NOT NULL DEFAULT 0;
        UPDATE menu_variants SET unit_cost_minor = ROUND(price * 0.35) WHERE unit_cost_minor = 0;
        ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_method_check;
        ALTER TABLE payments ADD CONSTRAINT payments_method_check CHECK (method IN ('cash', 'card', 'mobile', 'apple_pay'));
        CREATE TABLE IF NOT EXISTS menu_addons (
          id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          name text NOT NULL UNIQUE,
          price integer NOT NULL CHECK (price >= 0),
          calories integer NOT NULL DEFAULT 0 CHECK (calories >= 0),
          protein_g integer NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
          fiber_g integer NOT NULL DEFAULT 0 CHECK (fiber_g >= 0),
          active boolean NOT NULL DEFAULT true
        );
        INSERT INTO menu_addons (name, price, calories, protein_g, fiber_g) VALUES
          ('Extra Buffalo Mozzarella', 3500, 110, 7, 0),
          ('Avocado & Chickpea Topping', 3000, 95, 3, 5),
          ('Charred Herb Chicken Boost', 5500, 160, 24, 0),
          ('Roasted Garlic Aioli', 1500, 90, 0, 0),
          ('Grilled Chicken Breast', 4500, 165, 28, 0),
          ('Beef Shawarma Strips', 5500, 210, 24, 0),
          ('Crispy Chicken Tender', 5000, 195, 22, 1),
          ('Smoked Beef Brisket', 6500, 230, 26, 0),
          ('Aged Cheddar Slice', 2500, 95, 6, 0),
          ('Caramelized Onions & Pickles', 1500, 40, 1, 2),
          ('Fresh Arugula & Tomato', 1500, 25, 1, 2),
          ('Truffle Mayo', 2000, 110, 0, 0),
          ('Spicy Harissa Glaze', 1500, 35, 0, 1)
        ON CONFLICT (name) DO NOTHING;
      `);
    }
    await ensureIstanbulCatalogSeeded({ query });
    await ensureSupplyCostsSeeded({ query });
    await ensureDietaryTagsSeeded({ query });
    await ensureTurkishCatalogSeeded({ query });
    await ensurePayrollSeeded({ query });
  }

  return { init, query, connect };
}

const db = createDatabase(DATABASE_URL);
const app = express();
app.set('trust proxy', 1);
const server = createServer(app);
const io = new Server(server);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

app.use((req, res, next) => {
  const accept = String(req.headers['accept-encoding'] ?? '');
  if (!accept.includes('gzip') || req.method === 'HEAD' || req.path.startsWith('/socket.io')) {
    return next();
  }
  const origSend = res.send.bind(res);
  res.send = body => {
    if (res.headersSent || res.getHeader('Content-Encoding')) return origSend(body);
    const buf = Buffer.isBuffer(body)
      ? body
      : typeof body === 'string'
        ? Buffer.from(body)
        : null;
    if (!buf || buf.length < 1024) return origSend(body);
    gzip(buf, (err, compressed) => {
      if (err || res.headersSent) return origSend(body);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      origSend(compressed);
    });
    return res;
  };
  next();
});

app.use('/api/admin', express.json({ limit: '2mb' }));
app.use(express.json({ limit: '32kb' }));

const loginFailures = new Map();

const catalogCache = {
  baseImages: null,
  menu: null,
  addons: null,
  customerConfig: null,
  inflight: new Map()
};

function readBaseMenuImages() {
  if (catalogCache.baseImages) return catalogCache.baseImages;
  try {
    const fileUrl = new URL('./public/menu-images.json', import.meta.url);
    catalogCache.baseImages = JSON.parse(readFileSync(fileUrl, 'utf8'));
    return catalogCache.baseImages;
  } catch {
    return {};
  }
}

function invalidateCatalogCache() {
  catalogCache.menu = null;
  catalogCache.addons = null;
  catalogCache.customerConfig = null;
  for (const pending of catalogCache.inflight.values()) {
    pending.invalidate();
  }
  catalogCache.inflight.clear();
}

async function fetchCatalogCached(key, loader) {
  if (catalogCache[key]) {
    return { data: catalogCache[key], hit: true };
  }
  const existing = catalogCache.inflight.get(key);
  if (existing) {
    return { data: await existing.promise, hit: false };
  }
  let invalidated = false;
  const entry = {
    promise: /** @type {Promise<any>} */ (Promise.resolve()),
    invalidate() {
      invalidated = true;
    }
  };
  entry.promise = Promise.resolve()
    .then(loader)
    .then(result => {
      if (!invalidated) {
        catalogCache[key] = result;
      }
      return result;
    })
    .finally(() => {
      if (catalogCache.inflight.get(key) === entry) {
        catalogCache.inflight.delete(key);
      }
    });
  catalogCache.inflight.set(key, entry);
  return { data: await entry.promise, hit: false };
}

function isValidImageUrl(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v) return true;
  if (v.length > 800_000) return false;
  if (/^\/[a-zA-Z0-9._\/-]+$/.test(v)) return true;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(v) && v.length <= 1000) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(v)) return true;
  return false;
}

function mergeMenuImages(base, override) {
  return {
    hero: override?.hero || base?.hero || '/hero-craft.jpg',
    defaultItem: override?.defaultItem || base?.defaultItem || '/hero-craft.jpg',
    categories: { ...(base?.categories ?? {}), ...(override?.categories ?? {}) },
    items: { ...(base?.items ?? {}), ...(override?.items ?? {}) }
  };
}

async function getTaxonomyRows({ includeArchived = false } = {}) {
  const { rows } = await db.query(
    `SELECT id, kind, key, label, slug, blurb, default_role, default_category, sort_order, active, deleted_at
     FROM menu_categories
     WHERE ${includeArchived ? 'TRUE' : 'deleted_at IS NULL AND active = true'}
     ORDER BY kind, sort_order, id`
  );
  return rows;
}

async function getActiveTaxonomySet(kind) {
  const { rows } = await db.query(
    'SELECT key FROM menu_categories WHERE kind = $1 AND deleted_at IS NULL AND active = true',
    [kind]
  );
  return new Set(rows.map(r => r.key));
}

const DEFAULT_BILLING_SETTINGS = {
  taxMode: 'tax_free',
  taxLabel: 'KDV',
  taxRatePct: 0,
  serviceLabel: 'Service charge',
  serviceChargePct: 0,
  coverFeeMinor: 0
};

function normalizeBillingSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const taxMode = ['tax_free', 'exclusive', 'inclusive'].includes(src.taxMode) ? src.taxMode : 'tax_free';
  const taxLabel = typeof src.taxLabel === 'string' && src.taxLabel.trim()
    ? src.taxLabel.trim().slice(0, 32)
    : 'KDV';
  const rateNum = Number(src.taxRatePct);
  const taxRatePct = Number.isFinite(rateNum) && rateNum >= 0 && rateNum <= 100
    ? Math.round(rateNum * 100) / 100
    : 0;
  const serviceLabel = typeof src.serviceLabel === 'string' && src.serviceLabel.trim()
    ? src.serviceLabel.trim().slice(0, 32)
    : 'Service charge';
  const svcNum = Number(src.serviceChargePct);
  const serviceChargePct = Number.isFinite(svcNum) && svcNum >= 0 && svcNum <= 50
    ? Math.round(svcNum * 100) / 100
    : 0;
  const coverNum = Number(src.coverFeeMinor);
  const coverFeeMinor = Number.isFinite(coverNum) && coverNum >= 0 && coverNum <= 1_000_000
    ? Math.round(coverNum)
    : 0;
  return { taxMode, taxLabel, taxRatePct, serviceLabel, serviceChargePct, coverFeeMinor };
}

async function getBillingSettings(queryable = db) {
  const { rows: [row] } = await queryable.query("SELECT value FROM app_settings WHERE key = 'billing_settings'");
  return normalizeBillingSettings(row?.value ?? DEFAULT_BILLING_SETTINGS);
}

function mapSessionBilling(row) {
  return {
    subtotalMinor: Number(row.subtotal_minor ?? 0),
    taxMode: row.tax_mode ?? 'tax_free',
    taxLabel: row.tax_label ?? 'KDV',
    taxRatePct: Number(row.tax_rate_pct ?? 0),
    taxMinor: Number(row.tax_minor ?? 0),
    serviceLabel: row.service_label ?? 'Service charge',
    serviceChargePct: Number(row.service_charge_pct ?? 0),
    serviceMinor: Number(row.service_minor ?? 0),
    coverFeeMinor: Number(row.eff_cover_fee_minor ?? 0),
    discountMinor: Number(row.eff_discount_minor ?? 0),
    billingOverride: Boolean(row.billing_override)
  };
}

async function loadCustomerConfigFromDb() {
  const [settingsRes, taxRows] = await Promise.all([
    db.query("SELECT key, value FROM app_settings WHERE key IN ('menu_images', 'top_dishes', 'billing_settings')"),
    getTaxonomyRows()
  ]);
  const byKey = Object.fromEntries(settingsRes.rows.map(r => [r.key, r.value]));
  const images = mergeMenuImages(readBaseMenuImages(), byKey.menu_images);
  const topDishKeys = Array.isArray(byKey.top_dishes) && byKey.top_dishes.length > 0
    ? byKey.top_dishes.filter(x => typeof x === 'string')
    : DEFAULT_TOP_DISH_KEYS;
  return {
    images,
    topDishKeys,
    billingSettings: normalizeBillingSettings(byKey.billing_settings ?? DEFAULT_BILLING_SETTINGS),
    categories: taxRows.filter(r => r.kind === 'menu_category'),
    craftStyles: taxRows.filter(r => r.kind === 'craft_base'),
    addonSections: taxRows.filter(r => r.kind === 'addon_section')
  };
}

function getCustomerConfig() {
  return fetchCatalogCached('customerConfig', loadCustomerConfigFromDb).then(entry => entry.data);
}

async function setItemImageOverride(itemKey, variantId, rawUrl) {
  if (typeof rawUrl !== 'string') return;
  const cleanUrl = rawUrl.trim();
  if (!isValidImageUrl(cleanUrl)) {
    fail(400, 'Image must be a valid /path, https:// URL, or uploaded JPG/PNG/WebP image (max ~600 KB).');
  }
  const { rows: [row] } = await db.query("SELECT value FROM app_settings WHERE key = 'menu_images'");
  const current = row?.value && typeof row.value === 'object' ? row.value : {};
  const nextItems = { ...(current.items ?? {}) };
  if (cleanUrl) {
    if (itemKey) nextItems[itemKey] = cleanUrl;
    if (variantId) nextItems[String(variantId)] = cleanUrl;
  } else {
    if (itemKey) delete nextItems[itemKey];
    if (variantId) delete nextItems[String(variantId)];
  }
  const next = { ...current, items: nextItems };
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at) VALUES ('menu_images', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(next)]
  );
}

async function pinDishInTopDishes(itemKey, shouldPin) {
  if (!itemKey) return;
  const { topDishKeys } = await getCustomerConfig();
  const next = [...topDishKeys];
  const idx = next.indexOf(itemKey);
  if (shouldPin && idx === -1) {
    next.unshift(itemKey);
  } else if (!shouldPin && idx !== -1 && next.length > 1) {
    next.splice(idx, 1);
  } else {
    return;
  }
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at) VALUES ('top_dishes', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(next)]
  );
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function assertValidPasscode(passcode, username = '') {
  if (typeof passcode !== 'string' || passcode.length < 6 || passcode.length > 64) {
    fail(400, 'Passcode must be between 6 and 64 characters.');
  }
  if (/\s/.test(passcode)) {
    fail(400, 'Passcode cannot contain spaces.');
  }
  if (!/[a-zA-Z]/.test(passcode) || !/\d/.test(passcode)) {
    fail(400, 'Passcode must include at least one letter and one number.');
  }
  if (/(.)\1{3,}/.test(passcode)) {
    fail(400, 'Passcode cannot repeat the same character 4 or more times in a row.');
  }
  if (username && passcode.toLowerCase() === username.toLowerCase()) {
    fail(400, 'Passcode cannot be the same as the username.');
  }
}

function getLoginThrottleKey(req, cleanUsername) {
  return `${req.ip || 'local'}:${cleanUsername.toLowerCase()}`;
}

function pruneLoginFailures(now = Date.now()) {
  for (const [k, entry] of loginFailures) {
    if (now - entry.firstAt > LOGIN_WINDOW_MS) {
      loginFailures.delete(k);
    }
  }
}

setInterval(() => pruneLoginFailures(), LOGIN_WINDOW_MS).unref();

function checkLoginThrottle(key) {
  const entry = loginFailures.get(key);
  if (!entry) return;
  const now = Date.now();
  if (now - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.delete(key);
    return;
  }
  if (entry.count >= LOGIN_MAX_FAILURES) {
    const waitSec = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - entry.firstAt)) / 1000));
    fail(429, `Too many failed sign-in attempts. Wait ${waitSec}s before trying again.`);
  }
}

function recordLoginFailure(key) {
  const now = Date.now();
  if (loginFailures.size >= LOGIN_CACHE_MAX) {
    pruneLoginFailures(now);
    if (loginFailures.size >= LOGIN_CACHE_MAX) {
      const oldestKey = loginFailures.keys().next().value;
      if (oldestKey !== undefined) loginFailures.delete(oldestKey);
    }
  }
  const entry = loginFailures.get(key);
  if (!entry || now - entry.firstAt > LOGIN_WINDOW_MS) {
    loginFailures.set(key, { count: 1, firstAt: now });
  } else {
    entry.count += 1;
  }
}

function hashPasscode(passcode) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasscode(passcode, storedHash) {
  const parts = String(storedHash).split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actual = scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function signToken(user) {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    tv: Number(user.token_version ?? 1),
    exp: Date.now() + TOKEN_TTL_MS
  })).toString('base64url');
  const sig = createHmac('sha256', STAFF_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = createHmac('sha256', STAFF_KEY).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || !data.exp || data.exp < Date.now() || !STAFF_ROLES.has(data.role)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

async function authenticateToken(token) {
  const claims = verifyToken(token);
  if (!claims) return null;
  const { rows: [account] } = await db.query(
    'SELECT id, name, username, role, active, deleted_at, token_version FROM staff_accounts WHERE id = $1',
    [claims.id]
  );
  if (!account || !account.active || account.deleted_at || account.role !== claims.role) return null;
  if (claims.tv !== undefined && Number(claims.tv) !== Number(account.token_version ?? 1)) return null;
  return account;
}

function sanitizeDietaryTags(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter(t => typeof t === 'string' && DIETARY_TAGS.has(t)))];
}

function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    const authHeader = req.get('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : req.get('X-Staff-Token');
    if (!token) return next(Object.assign(new Error('Sign in required.'), { status: 401 }));
    const account = await authenticateToken(token);
    if (!account) return next(Object.assign(new Error('Session expired or invalid.'), { status: 401 }));
    if (!allowedRoles.includes(account.role)) {
      return next(Object.assign(new Error(`Role "${account.role}" cannot access this area.`), { status: 403 }));
    }
    req.staff = account;
    next();
  };
}

function emitTable(qrToken) {
  if (qrToken) io.to(`qr:${qrToken}`).emit('table:changed');
}

function emitQrExpired(qrToken) {
  if (!qrToken) return;
  io.to(`qr:${qrToken}`).emit('qr:expired');
  io.in(`qr:${qrToken}`).socketsLeave(`qr:${qrToken}`);
}

function emitIpad(tableSlug) {
  if (tableSlug) io.to(`ipad:${tableSlug}`).emit('ipad:changed');
}

function emitStaff(role) {
  if (role) io.to(`staff:${role}`).emit(`${role}:changed`);
}

function emitMenuChanged() {
  invalidateCatalogCache();
  io.emit('menu:changed');
}

function generateQrToken(slug) {
  return `${slug}-${randomBytes(4).toString('hex')}`;
}

async function closeSessionAndRotateQr(client, table, sessionId) {
  const oldQrToken = table.current_qr_token;
  const replacementQrToken = generateQrToken(table.qr_slug);
  await client.query('UPDATE table_qr_tokens SET expired_at = now() WHERE token = $1 AND expired_at IS NULL', [oldQrToken]);
  await client.query('INSERT INTO table_qr_tokens(token, table_id) VALUES ($1, $2)', [replacementQrToken, table.id]);
  await client.query(
    "UPDATE dining_tables SET current_qr_token = $2, qr_rotated_at = now(), assigned_party = '' WHERE id = $1",
    [table.id, replacementQrToken]
  );
  await client.query(
    'UPDATE dining_sessions SET closed_at = COALESCE(closed_at, now()), replacement_qr_token = $2 WHERE id = $1',
    [sessionId, replacementQrToken]
  );
  return { oldQrToken, replacementQrToken, tableSlug: table.qr_slug };
}

function getLanIp() {
  if (process.env.LAN_HOST?.trim()) return process.env.LAN_HOST.trim();
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) return entry.address;
    }
  }
  return null;
}

async function transaction(work) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function lockTable(client, slug) {
  const { rows: [table] } = await client.query(
    'SELECT id, label, qr_slug, current_qr_token, assigned_party, active FROM dining_tables WHERE qr_slug = $1 FOR UPDATE',
    [slug]
  );
  if (!table || !table.active) fail(404, 'Table not found.');
  const { rows: [session] } = await client.query(
    'SELECT id, qr_token, opened_at, bill_requested_at, payment_confirmed_at, closed_at, replacement_qr_token FROM dining_sessions WHERE table_id = $1 AND closed_at IS NULL',
    [table.id]
  );
  return { table, session };
}

async function lockTableByQr(client, qrToken) {
  const { rows: [table] } = await client.query(
    'SELECT id, label, qr_slug, current_qr_token, assigned_party, active FROM dining_tables WHERE current_qr_token = $1 FOR UPDATE',
    [qrToken]
  );
  if (!table) {
    const { rows: [expired] } = await client.query(
      `SELECT q.token, t.label FROM table_qr_tokens q
       JOIN dining_tables t ON t.id = q.table_id
       WHERE q.token = $1`,
      [qrToken]
    );
    if (expired) {
      throw Object.assign(
        new Error('This QR code has expired. Please scan the current QR code on the table iPad.'),
        { status: 410, expired: true, tableLabel: expired.label }
      );
    }
    fail(404, 'Table not found.');
  }
  if (!table.active) fail(404, 'Table not found.');
  const { rows: [session] } = await client.query(
    'SELECT id, qr_token, opened_at, bill_requested_at, payment_confirmed_at FROM dining_sessions WHERE table_id = $1 AND closed_at IS NULL',
    [table.id]
  );
  return { table, session };
}

io.on('connection', socket => {
  socket.on('subscribe:table', async (qrToken, ack) => {
    try {
      if (typeof qrToken !== 'string' || !qrToken.trim()) {
        return ack?.({ ok: false, error: 'Invalid table QR.' });
      }
      const token = qrToken.trim();
      const { rows: [table] } = await db.query(
        'SELECT current_qr_token FROM dining_tables WHERE current_qr_token = $1 AND active = true',
        [token]
      );
      if (!table) {
        const { rows: [expired] } = await db.query('SELECT token FROM table_qr_tokens WHERE token = $1', [token]);
        if (expired) {
          return ack?.({ ok: false, expired: true, error: 'This QR code has expired. Scan the current code on the table iPad.' });
        }
        return ack?.({ ok: false, error: 'Table not found.' });
      }
      for (const room of socket.rooms) {
        if (room.startsWith('qr:')) socket.leave(room);
      }
      socket.join(`qr:${table.current_qr_token}`);
      ack?.({ ok: true });
    } catch {
      ack?.({ ok: false, error: 'Subscription failed.' });
    }
  });

  socket.on('subscribe:ipad', async (tableSlug, ack) => {
    try {
      if (typeof tableSlug !== 'string' || !tableSlug.trim()) {
        return ack?.({ ok: false, error: 'Invalid table.' });
      }
      const { rows: [table] } = await db.query(
        'SELECT qr_slug FROM dining_tables WHERE qr_slug = $1 AND active = true',
        [tableSlug.trim()]
      );
      if (!table) return ack?.({ ok: false, error: 'Table not found.' });
      for (const room of socket.rooms) {
        if (room.startsWith('ipad:')) socket.leave(room);
      }
      socket.join(`ipad:${table.qr_slug}`);
      ack?.({ ok: true });
    } catch {
      ack?.({ ok: false, error: 'Subscription failed.' });
    }
  });

  socket.on('subscribe:staff', async (payload, ack) => {
    try {
      const { token, role } = payload ?? {};
      const account = await authenticateToken(token);
      if (!account) return ack?.({ ok: false, error: 'Unauthorized.' });
      if (account.role !== role) return ack?.({ ok: false, error: 'Forbidden for your role.' });
      for (const room of socket.rooms) {
        if (room.startsWith('staff:')) socket.leave(room);
      }
      socket.join(`staff:${account.role}`);
      ack?.({ ok: true });
    } catch {
      ack?.({ ok: false, error: 'Subscription failed.' });
    }
  });
});

/* ---------------- Staff Auth ---------------- */

app.post('/api/staff/login', async (req, res) => {
  const { username, passcode } = req.body ?? {};
  if (typeof username !== 'string' || typeof passcode !== 'string' || !username.trim() || !passcode) {
    fail(400, 'Enter your username and passcode.');
  }
  const cleanUsername = username.trim().toLowerCase();
  const throttleKey = getLoginThrottleKey(req, cleanUsername);
  checkLoginThrottle(throttleKey);

  const { rows: [account] } = await db.query(
    'SELECT id, name, username, role, passcode_hash, active, deleted_at, token_version FROM staff_accounts WHERE LOWER(username) = LOWER($1)',
    [cleanUsername]
  );
  if (!account || account.deleted_at || !account.active || !verifyPasscode(passcode, account.passcode_hash)) {
    recordLoginFailure(throttleKey);
    fail(401, 'Invalid username or passcode.');
  }
  loginFailures.delete(throttleKey);
  const user = { id: Number(account.id), name: account.name, username: account.username, role: account.role };
  res.json({ token: signToken({ ...user, token_version: Number(account.token_version ?? 1) }), user });
});

app.get('/api/staff/me', async (req, res) => {
  const authHeader = req.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : req.get('X-Staff-Token');
  const account = await authenticateToken(token);
  if (!account) fail(401, 'Not signed in.');
  res.json({ user: { id: Number(account.id), name: account.name, username: account.username, role: account.role } });
});

app.post('/api/staff/change-passcode', requireRole('kitchen', 'cashier', 'admin', 'administration'), async (req, res) => {
  const { currentPasscode, newPasscode } = req.body ?? {};
  if (typeof currentPasscode !== 'string' || !currentPasscode) {
    fail(400, 'Enter your current passcode.');
  }
  const { rows: [account] } = await db.query(
    'SELECT id, name, username, role, passcode_hash, token_version FROM staff_accounts WHERE id = $1',
    [req.staff.id]
  );
  if (!account || !verifyPasscode(currentPasscode, account.passcode_hash)) {
    fail(401, 'Current passcode is incorrect.');
  }
  assertValidPasscode(newPasscode, account.username);
  const { rows: [updated] } = await db.query(
    `UPDATE staff_accounts
     SET passcode_hash = $2, token_version = token_version + 1
     WHERE id = $1
     RETURNING id, name, username, role, token_version`,
    [account.id, hashPasscode(newPasscode)]
  );
  const user = { id: Number(updated.id), name: updated.name, username: updated.username, role: updated.role };
  res.json({ token: signToken({ ...user, token_version: Number(updated.token_version ?? 1) }), user });
});

/* ---------------- Customer Endpoints ---------------- */

app.get('/api/menu', async (_, res) => {
  const { data, hit } = await fetchCatalogCached('menu', async () => {
    const { rows } = await db.query(
      `SELECT mv.id, mv.item_key, mv.category, mv.name, mv.description, mv.size, mv.price, mv.calories, mv.protein_g, mv.fiber_g,
              mv.minutes, mv.capacity, mv.stock, mv.meal_role, mv.craft_base, mv.sort_order,
              mv.dietary_tags, mv.name_tr, mv.description_tr
       FROM menu_variants mv
       LEFT JOIN menu_categories mc ON mc.kind = 'menu_category' AND mc.key = mv.category
       WHERE mv.active = true AND mv.deleted_at IS NULL
       ORDER BY COALESCE(mc.sort_order, 999), mv.sort_order, mv.id`
    );
    return rows;
  });
  res.set('Cache-Control', 'no-store');
  res.set('X-Cache', hit ? 'HIT' : 'MISS');
  res.json(data);
});

app.get('/api/addons', async (_, res) => {
  const { data, hit } = await fetchCatalogCached('addons', async () => {
    const { rows } = await db.query(
      `SELECT id, name, price, calories, protein_g, fiber_g, section, minutes, craft_bases, sort_order
       FROM menu_addons
       WHERE active = true AND deleted_at IS NULL
       ORDER BY sort_order, id`
    );
    return rows;
  });
  res.set('Cache-Control', 'no-store');
  res.set('X-Cache', hit ? 'HIT' : 'MISS');
  res.json(data);
});

app.get('/api/customer-config', async (_, res) => {
  const { data, hit } = await fetchCatalogCached('customerConfig', loadCustomerConfigFromDb);
  res.set('Cache-Control', 'no-store');
  res.set('X-Cache', hit ? 'HIT' : 'MISS');
  res.json(data);
});

app.get('/api/ipad/:tableSlug', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { rows: [table] } = await db.query(
    'SELECT label, qr_slug, current_qr_token, qr_rotated_at, active FROM dining_tables WHERE qr_slug = $1',
    [req.params.tableSlug]
  );
  if (!table || !table.active) fail(404, 'Table not found.');
  res.json({
    label: table.label,
    qrSlug: table.qr_slug,
    currentQrToken: table.current_qr_token,
    qrRotatedAt: table.qr_rotated_at,
    lanHost: getLanIp()
  });
});

app.get('/api/table/:tableCode', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const token = req.params.tableCode;
  const { rows: [table] } = await db.query(
    `SELECT t.id, t.label, t.qr_slug, t.current_qr_token, t.active,
            s.id AS session, s.opened_at, s.bill_requested_at, s.bill_request_note, s.payment_confirmed_at,
            s.tax_mode, s.tax_label, s.tax_rate_pct, s.service_label, s.service_charge_pct, s.billing_override,
            COALESCE(b.total_minor, 0)::bigint AS total_minor,
            COALESCE(b.paid_minor, 0)::bigint AS paid_minor,
            COALESCE(b.subtotal_minor, 0)::bigint AS subtotal_minor,
            COALESCE(b.tax_minor, 0)::bigint AS tax_minor,
            COALESCE(b.service_minor, 0)::bigint AS service_minor,
            COALESCE(b.cover_fee_minor, 0)::bigint AS eff_cover_fee_minor,
            COALESCE(b.discount_minor, 0)::bigint AS eff_discount_minor
     FROM dining_tables t
     LEFT JOIN dining_sessions s ON s.table_id = t.id AND s.closed_at IS NULL
     LEFT JOIN session_bill_totals b ON b.session_id = s.id
     WHERE t.current_qr_token = $1`,
    [token]
  );

  if (!table) {
    const { rows: [expired] } = await db.query(
      `SELECT q.token, t.label FROM table_qr_tokens q
       JOIN dining_tables t ON t.id = q.table_id
       WHERE q.token = $1`,
      [token]
    );
    if (expired) {
      return res.status(410).json({
        error: 'This QR code has expired. Please scan the current QR code on the table tablet.',
        expired: true,
        tableLabel: expired.label
      });
    }
    fail(404, 'Table not found.');
  }
  if (!table.active) fail(404, 'Table not found.');

  let orders = [];
  let payments = [];
  if (table.session) {
    const orderRows = await db.query(
      `SELECT o.id, o.placed_at, o.estimate_minutes, o.started_at, o.ready_at, o.completion_status,
              o.device_id, o.kitchen_note, o.course, o.held_until_fired, o.fired_at,
              COALESCE(json_agg(json_build_object(
                'id', i.id,
                'name', i.item_name,
                'size', i.portion_size,
                'quantity', i.quantity,
                'unitPrice', i.unit_price_minor,
                'mealGroup', i.meal_group,
                'addonsSummary', i.addons_summary,
                'voidedAt', i.voided_at,
                'voidType', i.void_type,
                'voidReason', i.void_reason
              ) ORDER BY i.id), '[]'::json) AS items
       FROM orders o
       LEFT JOIN order_items i ON i.order_id = o.id
       WHERE o.session_id = $1
       GROUP BY o.id
       ORDER BY o.id DESC`,
      [table.session]
    );
    orders = orderRows.rows;

    const paymentRows = await db.query(
      `SELECT id, amount_minor, method, created_at, status, refunded_at, refund_reason, tip_minor
       FROM payments WHERE session_id = $1 ORDER BY id DESC`,
      [table.session]
    );
    payments = paymentRows.rows.map(p => ({
      id: p.id,
      amount_minor: p.amount_minor,
      method: p.method,
      created_at: p.created_at,
      status: p.status ?? 'completed',
      refundedAt: p.refunded_at ?? null,
      refundReason: p.refund_reason ?? '',
      tipMinor: Number(p.tip_minor ?? 0)
    }));
  }

  const { rows: serviceRequests } = await db.query(
    `SELECT id, table_id, session_id, kind, note, status, created_at
     FROM table_service_requests
     WHERE table_id = $1 AND status = 'open'
     ORDER BY created_at DESC`,
    [table.id]
  );

  const totalMinor = Number(table.total_minor ?? 0);
  const paidMinor = Number(table.paid_minor ?? 0);
  const defaultBilling = table.session ? null : await getBillingSettings();
  const billApprovalMap = table.session ? await loadSessionBillApproval(db, [table.session]) : new Map();
  const billApproval = table.session
    ? (billApprovalMap.get(String(table.session)) ?? { requiredDevices: [], deviceLabels: {}, sharedApprovals: [], individualRequests: [] })
    : { requiredDevices: [], deviceLabels: {}, sharedApprovals: [], individualRequests: [] };

  res.json({
    label: table.label,
    qrSlug: table.qr_slug,
    qrToken: table.current_qr_token,
    session: table.session ? String(table.session) : null,
    openedAt: table.opened_at,
    billRequestedAt: table.bill_requested_at,
    billRequestNote: table.bill_request_note ?? '',
    billApproval,
    serviceRequests: serviceRequests.map(sr => ({
      id: String(sr.id),
      tableId: String(sr.table_id),
      sessionId: sr.session_id ? String(sr.session_id) : null,
      kind: sr.kind,
      note: sr.note ?? '',
      status: sr.status,
      createdAt: sr.created_at
    })),
    paymentConfirmedAt: table.payment_confirmed_at,
    applePay: { enabled: APPLE_PAY_ENABLED, demoSimulation: APPLE_PAY_DEMO },
    totalMinor,
    paidMinor,
    balanceMinor: Math.max(0, totalMinor - paidMinor),
    billing: table.session
      ? mapSessionBilling(table)
      : {
          subtotalMinor: 0,
          taxMode: defaultBilling.taxMode,
          taxLabel: defaultBilling.taxLabel,
          taxRatePct: defaultBilling.taxRatePct,
          taxMinor: 0,
          serviceLabel: defaultBilling.serviceLabel,
          serviceChargePct: defaultBilling.serviceChargePct,
          serviceMinor: 0,
          coverFeeMinor: 0,
          discountMinor: 0,
          billingOverride: false
        },
    orders,
    payments
  });
});

function addonServingGrams(addon) {
  if (addon?.section === 'protein') return 100;
  if (addon?.section === 'sauce') return 30;
  if (addon?.section === 'cheese' || addon?.section === 'veggie') return 50;
  const name = String(addon?.name ?? '');
  if (/chicken|shawarma|brisket|beef|tender|patty|shrimp|pepperoni|ribeye|skewer/i.test(name)) return 100;
  if (/aioli|mayo|sauce|glaze|harissa|tahini|soy|teriyaki|dressing|pesto/i.test(name)) return 30;
  return 50;
}

app.post('/api/table/:tableCode/orders', async (req, res) => {
  const { sessionId, requestId, deviceId, kitchenNote, course, holdCourse, items } = req.body ?? {};
  const cleanDeviceId = typeof deviceId === 'string' ? deviceId.trim().slice(0, 80) : '';
  const cleanKitchenNote = typeof kitchenNote === 'string' ? kitchenNote.trim().slice(0, 180) : '';
  const cleanCourse = typeof course === 'string' && COURSE_KINDS.has(course) ? course : 'immediate';
  const heldFlag = Boolean(holdCourse && cleanCourse !== 'immediate');
  if (
    (sessionId != null && (typeof sessionId !== 'string' || !/^\d+$/.test(sessionId)))
    || typeof requestId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestId)
    || !Array.isArray(items) || !items.length || items.length > 40
    || items.some(item =>
      !item
      || !Number.isInteger(item.id) || item.id < 1 || item.id > 2147483647
      || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 30
      || (item.mealGroup != null && (typeof item.mealGroup !== 'string' || item.mealGroup.length > 60))
      || (item.addonIds != null && (!Array.isArray(item.addonIds) || item.addonIds.some(a => !Number.isInteger(a) || a < 1)))
      || (item.addonSelections != null && (
        !Array.isArray(item.addonSelections)
        || item.addonSelections.length > 40
        || item.addonSelections.some(s =>
          !s || !Number.isInteger(s.id) || s.id < 1 || !Number.isInteger(s.grams) || s.grams < 1 || s.grams > 5000
        )
      ))
    )
  ) {
    fail(400, 'Invalid order.');
  }

  const createdToken = await transaction(async client => {
    const { table, session: existingSession } = await lockTableByQr(client, req.params.tableCode);

    // Validate items & add-ons BEFORE creating any session so rejected orders leave the table idle.
    const variantIds = [...new Set(items.map(item => item.id))];
    const { rows } = await client.query(
      'SELECT * FROM menu_variants WHERE id = ANY($1::int[]) AND active = true AND deleted_at IS NULL',
      [variantIds]
    );
    if (rows.length !== variantIds.length) fail(400, 'An item is currently unavailable.');

    const requestedAddonIds = [
      ...new Set(items.flatMap(i => [
        ...(i.addonIds ?? []),
        ...((i.addonSelections ?? []).map(s => s.id))
      ]))
    ];
    const addonsById = new Map();
    if (requestedAddonIds.length) {
      const { rows: addonRows } = await client.query(
        'SELECT * FROM menu_addons WHERE id = ANY($1::int[]) AND active = true AND deleted_at IS NULL',
        [requestedAddonIds]
      );
      if (addonRows.length !== requestedAddonIds.length) fail(400, 'A selected ingredient add-on is unavailable.');
      for (const a of addonRows) addonsById.set(a.id, a);
    }

    let session = existingSession;
    if (session) {
      if (sessionId != null && String(session.id) !== sessionId) {
        fail(409, 'This dining session has ended.');
      }
      if (session.payment_confirmed_at) {
        fail(409, 'Payment has been confirmed for this session. New orders are closed.');
      }
    } else {
      if (sessionId != null) {
        fail(409, 'This dining session has ended.');
      }
      const billingCfg = await getBillingSettings(client);
      const { rows: [newSession] } = await client.query(
        `INSERT INTO dining_sessions(
           table_id, qr_token, tax_mode, tax_label, tax_rate_pct, service_label, service_charge_pct, cover_fee_minor
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, payment_confirmed_at`,
        [
          table.id,
          table.current_qr_token,
          billingCfg.taxMode,
          billingCfg.taxLabel,
          billingCfg.taxRatePct,
          billingCfg.serviceLabel,
          billingCfg.serviceChargePct,
          billingCfg.coverFeeMinor
        ]
      );
      session = newSession;
    }

    const prior = await client.query(
      'SELECT id FROM orders WHERE session_id = $1 AND request_id = $2',
      [session.id, requestId]
    );
    if (prior.rowCount) return null;

    const byId = new Map(rows.map(r => [r.id, r]));
    const totalsByVariant = new Map();
    for (const item of items) {
      totalsByVariant.set(item.id, (totalsByVariant.get(item.id) ?? 0) + item.quantity);
    }

    let estimate = 0;
    for (const [variantId, qty] of totalsByVariant.entries()) {
      const variant = byId.get(variantId);
      estimate += Math.ceil(qty / variant.capacity) * variant.minutes;
    }
    for (const item of items) {
      const uniqueAddonIds = [
        ...new Set([
          ...(item.addonIds ?? []),
          ...((item.addonSelections ?? []).map(s => s.id))
        ])
      ];
      for (const aId of uniqueAddonIds) {
        const addon = addonsById.get(aId);
        if (addon && Number(addon.minutes) > 0) {
          estimate += Number(addon.minutes) * item.quantity;
        }
      }
    }

    const { rows: [order] } = await client.query(
      `INSERT INTO orders(session_id, qr_token, device_id, request_id, estimate_minutes, kitchen_note, course, held_until_fired)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [session.id, table.current_qr_token, cleanDeviceId, requestId, Math.max(1, estimate), cleanKitchenNote, cleanCourse, heldFlag]
    );

    for (const item of items) {
      const variant = byId.get(item.id);
      let addonExtra = 0;
      let addonsSummary = '';
      const addonGrams = new Map();
      if (Array.isArray(item.addonSelections) && item.addonSelections.length > 0) {
        const gramsById = new Map();
        for (const sel of item.addonSelections.slice(0, 40)) {
          gramsById.set(sel.id, (gramsById.get(sel.id) ?? 0) + sel.grams);
        }
        const summaryParts = [];
        for (const [id, grams] of gramsById.entries()) {
          const addon = addonsById.get(id);
          addonExtra += Math.round(addon.price * (grams / addonServingGrams(addon)));
          summaryParts.push(`${addon.name} (${grams}g)`);
          addonGrams.set(id, grams);
        }
        addonsSummary = summaryParts.join(', ');
      } else {
        const chosenAddons = (item.addonIds ?? []).slice(0, 40).map(id => addonsById.get(id));
        addonExtra = chosenAddons.reduce((sum, a) => sum + a.price, 0);
        const counts = new Map();
        for (const a of chosenAddons) counts.set(a.id, (counts.get(a.id) ?? 0) + 1);
        addonsSummary = [...counts.entries()]
          .map(([id, n]) => {
            const addon = addonsById.get(id);
            const grams = n * addonServingGrams(addon);
            addonGrams.set(id, grams);
            return `${addon.name} (${grams}g)`;
          })
          .join(', ');
      }
      const { rows: [createdItem] } = await client.query(
        `INSERT INTO order_items(order_id, item_name, portion_size, quantity, unit_price_minor, variant_id, meal_group, addons_summary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [order.id, variant.name, variant.size, item.quantity, variant.price + addonExtra, variant.id, item.mealGroup ?? null, addonsSummary]
      );
      for (const [addonId, grams] of addonGrams.entries()) {
        await client.query(
          'INSERT INTO order_item_addons(order_item_id, addon_id, grams) VALUES ($1, $2, $3)',
          [createdItem.id, addonId, grams]
        );
      }
    }
    return table.current_qr_token;
  });

  if (createdToken) {
    emitTable(createdToken);
    emitStaff('kitchen');
    emitStaff('cashier');
  }
  res.sendStatus(204);
});

app.delete('/api/table/:tableCode/orders/:orderId', async (req, res) => {
  const { sessionId, deviceId } = req.body ?? {};
  const resolvedDeviceId = (typeof deviceId === 'string' && deviceId.trim())
    ? deviceId.trim()
    : (req.get('X-Device-Id') ?? '').trim();

  if (!/^\d{1,18}$/.test(req.params.orderId) || !resolvedDeviceId) {
    fail(400, 'Provide a valid order and device identity.');
  }

  const qrToken = await transaction(async client => {
    const { table, session } = await lockTableByQr(client, req.params.tableCode);
    if (!session || (sessionId != null && String(session.id) !== sessionId)) {
      fail(409, 'This dining session has ended.');
    }
    if (session.payment_confirmed_at) {
      fail(409, 'Payment has been confirmed for this session. Orders can no longer be deleted.');
    }

    const { rows: [order] } = await client.query(
      'SELECT id, session_id, device_id, started_at FROM orders WHERE id = $1 AND session_id = $2 FOR UPDATE',
      [req.params.orderId, session.id]
    );
    if (!order) fail(404, 'Order not found.');
    if (!order.device_id || order.device_id !== resolvedDeviceId) {
      fail(403, 'You can only delete orders placed from your own phone.');
    }
    if (order.started_at) {
      fail(409, 'Cannot delete this order because the kitchen has already started preparing it.');
    }

    await client.query('DELETE FROM order_items WHERE order_id = $1', [order.id]);
    await client.query('DELETE FROM orders WHERE id = $1', [order.id]);
    return table.current_qr_token;
  });

  emitTable(qrToken);
  emitStaff('kitchen');
  emitStaff('cashier');
  res.sendStatus(204);
});

app.post('/api/table/:tableCode/apple-pay-demo', async (req, res) => {
  if (!APPLE_PAY_ENABLED) fail(404, 'Apple Pay is not configured.');
  const { sessionId, tipMinor = 0 } = req.body ?? {};
  const cleanTip = Number.isInteger(tipMinor) && tipMinor >= 0 && tipMinor <= 10_000_000 ? tipMinor : 0;
  if (typeof sessionId !== 'string' || !/^\d+$/.test(sessionId)) {
    fail(400, 'Invalid session.');
  }

  const outcome = await transaction(async client => {
    const { table, session } = await lockTableByQr(client, req.params.tableCode);
    if (!session || String(session.id) !== sessionId) {
      fail(409, 'This dining session has ended.');
    }
    const { rowCount: unready } = await client.query(
      'SELECT 1 FROM orders WHERE session_id = $1 AND ready_at IS NULL LIMIT 1',
      [session.id]
    );
    if (unready) {
      fail(409, 'Payment is available once the kitchen finishes all your orders.');
    }
    const { rows: [totals] } = await client.query(
      'SELECT total_minor, paid_minor FROM session_bill_totals WHERE session_id = $1',
      [session.id]
    );
    const balance = Number(totals?.total_minor ?? 0) - Number(totals?.paid_minor ?? 0);
    if (balance <= 0) fail(409, 'No remaining balance to pay.');

    await client.query(
      `INSERT INTO payments(session_id, amount_minor, method, note, recorded_by, tip_minor)
       VALUES ($1, $2, 'apple_pay', $3, 'guest-apple-pay-demo', $4)`,
      [session.id, balance, APPLE_PAY_DEMO ? 'Demo simulation' : 'Apple Pay', cleanTip]
    );
    await client.query(
      'UPDATE dining_sessions SET payment_confirmed_at = COALESCE(payment_confirmed_at, now()) WHERE id = $1',
      [session.id]
    );
    return closeSessionAndRotateQr(client, table, session.id);
  });

  emitQrExpired(outcome.oldQrToken);
  emitIpad(outcome.tableSlug);
  emitStaff('cashier');
  emitStaff('kitchen');
  emitStaff('admin');
  emitStaff('administration');
  res.json({ closed: true });
});

function computeProportionalBill(subtotalMinor, session) {
  const sub = Math.max(0, Math.round(Number(subtotalMinor) || 0));
  const taxMode = session?.tax_mode ?? 'tax_free';
  const taxRatePct = Number(session?.tax_rate_pct ?? 0);
  const serviceChargePct = Number(session?.service_charge_pct ?? 0);
  let taxMinor = 0;
  let addedTaxMinor = 0;
  if (sub > 0 && taxMode !== 'tax_free' && taxRatePct > 0) {
    if (taxMode === 'exclusive') {
      taxMinor = Math.round(sub * taxRatePct / 100);
      addedTaxMinor = taxMinor;
    } else if (taxMode === 'inclusive') {
      taxMinor = Math.round(sub - sub / (1 + taxRatePct / 100));
    }
  }
  const serviceMinor = sub > 0 && serviceChargePct > 0 ? Math.round(sub * serviceChargePct / 100) : 0;
  return {
    subtotalMinor: sub,
    taxMinor,
    serviceMinor,
    totalMinor: sub + addedTaxMinor + serviceMinor
  };
}

async function loadSessionBillApproval(clientOrDb, sessionIds) {
  const result = new Map();
  if (!sessionIds.length) return result;

  const [devRes, reqRes] = await Promise.all([
    clientOrDb.query(
      `SELECT session_id,
              COALESCE(NULLIF(device_id, ''), 'guest-default') AS dev,
              MIN(id) AS first_order_id
       FROM orders
       WHERE session_id = ANY($1::bigint[])
       GROUP BY session_id, COALESCE(NULLIF(device_id, ''), 'guest-default')
       ORDER BY session_id, first_order_id`,
      [sessionIds]
    ),
    clientOrDb.query(
      `SELECT session_id, device_id, scope, note, amount_minor, created_at, settled_at
       FROM session_bill_requests
       WHERE session_id = ANY($1::bigint[])
       ORDER BY created_at ASC`,
      [sessionIds]
    )
  ]);

  for (const sid of sessionIds.map(String)) {
    result.set(sid, { requiredDevices: [], deviceLabels: {}, sharedApprovals: [], individualRequests: [] });
  }
  for (const r of devRes.rows) {
    const sid = String(r.session_id);
    const entry = result.get(sid);
    if (!entry) continue;
    entry.requiredDevices.push(r.dev);
    entry.deviceLabels[r.dev] = `Phone ${entry.requiredDevices.length}`;
  }
  for (const r of reqRes.rows) {
    const sid = String(r.session_id);
    const entry = result.get(sid);
    if (!entry) continue;
    const label = entry.deviceLabels[r.device_id] ?? 'Guest Phone';
    if (r.scope === 'shared') {
      if (!entry.sharedApprovals.includes(r.device_id)) entry.sharedApprovals.push(r.device_id);
    } else {
      entry.individualRequests.push({
        deviceId: r.device_id,
        label,
        amountMinor: Number(r.amount_minor ?? 0),
        note: r.note ?? '',
        createdAt: r.created_at,
        settledAt: r.settled_at ?? null
      });
    }
  }
  return result;
}

app.post('/api/table/:tableCode/bill-request', async (req, res) => {
  const { sessionId, note, deviceId, scope = 'shared', cancel = false } = req.body ?? {};
  if (typeof sessionId !== 'string' || !/^\d+$/.test(sessionId)) {
    fail(400, 'Invalid session.');
  }
  if (scope !== 'shared' && scope !== 'individual') {
    fail(400, 'Bill request scope must be "shared" or "individual".');
  }
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 140) : '';
  const cleanDeviceId = typeof deviceId === 'string' && deviceId.trim() ? deviceId.trim().slice(0, 80) : 'guest-default';

  const outcome = await transaction(async client => {
    const { table, session } = await lockTableByQr(client, req.params.tableCode);
    if (!session || String(session.id) !== sessionId) {
      fail(409, 'This dining session has ended.');
    }
    if (session.payment_confirmed_at) {
      fail(409, 'Payment has already been confirmed for this session.');
    }

    const { rows: allOrders } = await client.query(
      `SELECT id, COALESCE(NULLIF(device_id, ''), 'guest-default') AS dev, ready_at
       FROM orders
       WHERE session_id = $1
       ORDER BY id`,
      [session.id]
    );
    if (allOrders.length === 0) {
      fail(409, 'Place at least one order before requesting the bill.');
    }

    if (scope === 'shared') {
      const unreadyCount = allOrders.filter(o => !o.ready_at).length;
      if (unreadyCount > 0 && !cancel) {
        fail(409, `Please wait until the kitchen finishes all orders (${unreadyCount} remaining) before requesting the bill.`);
      }

      const requiredDevices = [];
      for (const o of allOrders) {
        if (!requiredDevices.includes(o.dev)) requiredDevices.push(o.dev);
      }

      if (cancel) {
        if (session.bill_requested_at) {
          fail(409, 'Shared bill has already been sent to the cashier.');
        }
        await client.query(
          `DELETE FROM session_bill_requests WHERE session_id = $1 AND device_id = $2 AND scope = 'shared'`,
          [session.id, cleanDeviceId]
        );
      } else {
        await client.query(
          `INSERT INTO session_bill_requests(session_id, device_id, scope, note, amount_minor)
           VALUES ($1, $2, 'shared', $3, 0)
           ON CONFLICT (session_id, device_id, scope)
           DO UPDATE SET note = CASE WHEN EXCLUDED.note <> '' THEN EXCLUDED.note ELSE session_bill_requests.note END,
                         created_at = now()`,
          [session.id, cleanDeviceId, cleanNote]
        );
      }

      const { rows: approvalRows } = await client.query(
        `SELECT device_id, note FROM session_bill_requests WHERE session_id = $1 AND scope = 'shared'`,
        [session.id]
      );
      const approvedSet = new Set(approvalRows.map(r => r.device_id));
      const approvedCount = requiredDevices.filter(d => approvedSet.has(d)).length;
      const consensusReached = requiredDevices.length > 0 && approvedCount >= requiredDevices.length;

      let billRequestedAt = session.bill_requested_at;
      if (consensusReached) {
        const combinedNotes = approvalRows.map(r => r.note).filter(Boolean).join(' · ').slice(0, 140) || cleanNote;
        const { rows: [updated] } = await client.query(
          `UPDATE dining_sessions
           SET bill_requested_at = COALESCE(bill_requested_at, now()),
               bill_request_note = CASE WHEN $2 <> '' THEN $2 ELSE bill_request_note END
           WHERE id = $1
           RETURNING bill_requested_at`,
          [session.id, combinedNotes]
        );
        billRequestedAt = updated?.bill_requested_at ?? billRequestedAt;
      }

      return {
        qrToken: table.current_qr_token,
        payload: {
          scope: 'shared',
          consensusReached,
          approvedDevices: [...approvedSet],
          requiredDevices,
          billRequestedAt,
          individualTotalMinor: null
        }
      };
    }

    // scope === 'individual': request bill only for this device's own orders
    const myOrders = allOrders.filter(o => o.dev === cleanDeviceId);
    if (myOrders.length === 0) {
      fail(409, 'You have not placed any orders from this device yet.');
    }
    const myUnready = myOrders.filter(o => !o.ready_at).length;
    if (myUnready > 0 && !cancel) {
      fail(409, `Please wait until the kitchen finishes your orders (${myUnready} remaining) before requesting your bill.`);
    }

    if (cancel) {
      await client.query(
        `DELETE FROM session_bill_requests WHERE session_id = $1 AND device_id = $2 AND scope = 'individual'`,
        [session.id, cleanDeviceId]
      );
      return {
        qrToken: table.current_qr_token,
        payload: {
          scope: 'individual',
          cancelled: true,
          consensusReached: false,
          billRequestedAt: session.bill_requested_at,
          individualTotalMinor: 0
        }
      };
    }

    const { rows: [subRow] } = await client.query(
      `SELECT COALESCE(SUM(oi.quantity::bigint * oi.unit_price_minor), 0)::bigint AS sub_minor
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.session_id = $1 AND COALESCE(NULLIF(o.device_id, ''), 'guest-default') = $2`,
      [session.id, cleanDeviceId]
    );
    const calc = computeProportionalBill(Number(subRow?.sub_minor ?? 0), session);
    await client.query(
      `INSERT INTO session_bill_requests(session_id, device_id, scope, note, amount_minor)
       VALUES ($1, $2, 'individual', $3, $4)
       ON CONFLICT (session_id, device_id, scope)
       DO UPDATE SET note = CASE WHEN EXCLUDED.note <> '' THEN EXCLUDED.note ELSE session_bill_requests.note END,
                     amount_minor = EXCLUDED.amount_minor,
                     created_at = now()`,
      [session.id, cleanDeviceId, cleanNote, calc.totalMinor]
    );

    return {
      qrToken: table.current_qr_token,
      payload: {
        scope: 'individual',
        consensusReached: false,
        billRequestedAt: session.bill_requested_at,
        individualTotalMinor: calc.totalMinor,
        individualBilling: calc
      }
    };
  });

  emitTable(outcome.qrToken);
  emitStaff('cashier');
  res.json(outcome.payload);
});

app.post('/api/table/:tableCode/review', async (req, res) => {
  const { sessionId, rating, foodRating, serviceRating, comment } = req.body ?? {};
  if (![rating, foodRating, serviceRating].every(n => Number.isInteger(n) && n >= 1 && n <= 5)) {
    fail(400, 'Ratings must be between 1 and 5.');
  }
  const cleanComment = typeof comment === 'string' ? comment.trim().slice(0, 500) : '';
  await transaction(async client => {
    const { table, session } = await lockTableByQr(client, req.params.tableCode);
    const validSessionId = session && String(session.id) === sessionId ? session.id : null;
    await client.query(
      `INSERT INTO customer_reviews(table_id, session_id, rating, food_rating, service_rating, comment)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [table.id, validSessionId, rating, foodRating, serviceRating, cleanComment]
    );
  });
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/table/:tableCode/service-request', async (req, res) => {
  const kind = typeof req.body?.kind === 'string' && req.body.kind.trim()
    ? req.body.kind.trim().slice(0, 40)
    : 'Waiter Assistance';
  const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 140) : '';
  const result = await transaction(async client => {
    const { table, session } = await lockTableByQr(client, req.params.tableCode);
    const { rows: [created] } = await client.query(
      `INSERT INTO table_service_requests(table_id, session_id, kind, note, status)
       VALUES ($1, $2, $3, $4, 'open')
       RETURNING id, table_id, session_id, kind, note, status, created_at`,
      [table.id, session ? session.id : null, kind, note]
    );
    return { qrToken: table.current_qr_token, row: created };
  });
  emitTable(result.qrToken);
  emitStaff('cashier');
  res.status(201).json({
    id: String(result.row.id),
    tableId: String(result.row.table_id),
    sessionId: result.row.session_id ? String(result.row.session_id) : null,
    kind: result.row.kind,
    note: result.row.note ?? '',
    status: result.row.status,
    createdAt: result.row.created_at
  });
});

/* ---------------- Kitchen Endpoints ---------------- */

app.get('/api/kitchen/orders', requireRole('kitchen'), async (_, res) => {
  const { rows } = await db.query(
    `SELECT o.id, t.label, t.qr_slug, o.placed_at, o.estimate_minutes, o.started_at, o.ready_at,
            o.completion_status, o.kitchen_note, o.course, o.held_until_fired, o.fired_at,
            json_agg(json_build_object(
              'id', i.id,
              'name', i.item_name,
              'size', i.portion_size,
              'quantity', i.quantity,
              'mealGroup', i.meal_group,
              'addonsSummary', i.addons_summary,
              'durationMinutes', mv.minutes,
              'capacity', mv.capacity,
              'craftBase', mv.craft_base,
              'stock', mv.stock,
              'voidedAt', i.voided_at,
              'voidType', i.void_type,
              'voidReason', i.void_reason
            ) ORDER BY i.id) AS items
     FROM orders o
     JOIN dining_sessions s ON s.id = o.session_id
     JOIN dining_tables t ON t.id = s.table_id
     JOIN order_items i ON i.order_id = o.id
     LEFT JOIN menu_variants mv ON mv.id = i.variant_id
     WHERE s.closed_at IS NULL
     GROUP BY o.id, t.label, t.qr_slug
     ORDER BY (o.ready_at IS NOT NULL), o.held_until_fired, o.id`
  );
  res.json(rows);
});

app.post('/api/staff/orders/:id/fire', requireRole('kitchen', 'cashier', 'administration'), async (req, res) => {
  if (!/^\d{1,18}$/.test(req.params.id)) fail(400, 'Invalid order id.');
  const { rows: [row] } = await db.query(
    `UPDATE orders o
     SET held_until_fired = false, fired_at = COALESCE(fired_at, now())
     FROM dining_sessions s
     JOIN dining_tables t ON t.id = s.table_id
     WHERE o.id = $1 AND s.id = o.session_id AND s.closed_at IS NULL
     RETURNING o.id, t.current_qr_token`,
    [req.params.id]
  );
  if (!row) fail(404, 'Open order not found.');
  emitTable(row.current_qr_token);
  emitStaff('kitchen');
  emitStaff('cashier');
  res.sendStatus(204);
});

app.post('/api/kitchen/orders/:id', requireRole('kitchen'), async (req, res) => {
  const action = req.body?.action;
  if (!['start', 'ready'].includes(action) || !/^\d{1,18}$/.test(req.params.id)) {
    fail(400, 'Invalid kitchen action.');
  }

  const outcome = await transaction(async client => {
    const { rows: [order] } = await client.query(
      `SELECT o.*, t.current_qr_token
       FROM orders o
       JOIN dining_sessions s ON s.id = o.session_id
       JOIN dining_tables t ON t.id = s.table_id
       WHERE o.id = $1 FOR UPDATE OF o`,
      [req.params.id]
    );
    if (!order) fail(404, 'Order not found.');

    let stockChanged = false;
    if (action === 'start' && !order.started_at) {
      const { rows } = await client.query(
        `SELECT variant_id, SUM(quantity)::int AS quantity
         FROM order_items
         WHERE order_id = $1 AND variant_id IS NOT NULL
         GROUP BY variant_id
         ORDER BY variant_id`,
        [order.id]
      );
      for (const line of rows) {
        const result = await client.query(
          'UPDATE menu_variants SET stock = stock - $2 WHERE id = $1 AND stock >= $2 RETURNING stock',
          [line.variant_id, line.quantity]
        );
        if (!result.rowCount) {
          fail(409, 'Insufficient stock. Order is still waiting.');
        }
        stockChanged = true;
        const { rows: [inv] } = await client.query(
          'SELECT id FROM inventory_items WHERE variant_id = $1',
          [line.variant_id]
        );
        await client.query(
          `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by)
           VALUES ($1, $2, 'order_deduction', 0, $3, $4, $5)`,
          [inv?.id ?? null, line.variant_id, -line.quantity, `Kitchen order #${order.id}`, req.staff.username]
        );
      }
      await deductRecipeSupplies(client, order.id, req.staff.username);
      await client.query(
        'UPDATE orders SET started_at = clock_timestamp(), held_until_fired = false, fired_at = COALESCE(fired_at, clock_timestamp()) WHERE id = $1',
        [order.id]
      );
    }

    if (action === 'ready') {
      if (!order.started_at) fail(409, 'Start preparation first.');
      if (!order.ready_at) {
        await client.query(
          `UPDATE orders
           SET ready_at = clock_timestamp(),
               completion_status = CASE
                 WHEN (started_at + make_interval(mins => estimate_minutes)) - clock_timestamp() < interval '0 seconds' THEN 'late'
                 WHEN (started_at + make_interval(mins => estimate_minutes)) - clock_timestamp() <= interval '120 seconds' THEN 'on_time'
                 ELSE 'early'
               END
           WHERE id = $1 AND ready_at IS NULL`,
          [order.id]
        );
      }
    }
    return { qrToken: order.current_qr_token, stockChanged };
  });

  if (outcome.stockChanged) emitMenuChanged();
  emitTable(outcome.qrToken);
  emitStaff('kitchen');
  emitStaff('cashier');
  emitStaff('administration');
  res.sendStatus(204);
});

app.get('/api/staff/availability', requireRole('kitchen', 'admin'), async (_, res) => {
  const [varRes, addonRes] = await Promise.all([
    db.query(
      `SELECT mv.id, mv.item_key, mv.category, mv.name, mv.size, mv.stock, mv.meal_role, mv.craft_base, mv.active
       FROM menu_variants mv
       LEFT JOIN menu_categories mc ON mc.kind = 'menu_category' AND mc.key = mv.category
       WHERE mv.deleted_at IS NULL
       ORDER BY (mv.craft_base IS NOT NULL), COALESCE(mc.sort_order, 999), mv.sort_order, mv.id`
    ),
    db.query(
      `SELECT id, name, section, craft_bases, active
       FROM menu_addons
       WHERE deleted_at IS NULL
       ORDER BY section, sort_order, id`
    )
  ]);
  res.json({ variants: varRes.rows, addons: addonRes.rows });
});

app.patch('/api/staff/availability/variant/:id', requireRole('kitchen', 'admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid menu item id.');
  const { inStock, stock, applyToDish = false } = req.body ?? {};
  if (typeof inStock !== 'boolean') fail(400, 'Provide inStock true or false.');
  const nextStock = inStock ? (Number.isInteger(stock) && stock > 0 && stock <= 10000 ? stock : 20) : 0;

  await transaction(async client => {
    const { rows: [target] } = await client.query(
      'SELECT id, item_key, name, size, stock FROM menu_variants WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [Number(req.params.id)]
    );
    if (!target) fail(404, 'Menu item not found.');

    const updated = applyToDish
      ? (await client.query(
          'UPDATE menu_variants SET stock = $2, active = true WHERE item_key = $1 AND deleted_at IS NULL RETURNING id, stock',
          [target.item_key, nextStock]
        )).rows
      : (await client.query(
          'UPDATE menu_variants SET stock = $2, active = true WHERE id = $1 RETURNING id, stock',
          [target.id, nextStock]
        )).rows;

    for (const row of updated) {
      const { rows: [inv] } = await client.query('SELECT id FROM inventory_items WHERE variant_id = $1', [row.id]);
      await client.query(
        `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by)
         VALUES ($1, $2, 'adjustment', 0, $3, $4, $5)`,
        [inv?.id ?? null, row.id, nextStock, inStock ? `Marked in stock (${nextStock})` : 'Marked out of stock', req.staff.username]
      );
    }
  });

  emitMenuChanged();
  emitStaff('kitchen');
  emitStaff('admin');
  emitStaff('administration');
  res.sendStatus(204);
});

app.patch('/api/staff/availability/addon/:id', requireRole('kitchen', 'admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid ingredient id.');
  const { active } = req.body ?? {};
  if (typeof active !== 'boolean') fail(400, 'Provide active true or false.');
  const { rowCount } = await db.query(
    'UPDATE menu_addons SET active = $2 WHERE id = $1 AND deleted_at IS NULL',
    [Number(req.params.id), active]
  );
  if (!rowCount) fail(404, 'Ingredient not found.');
  emitMenuChanged();
  emitStaff('kitchen');
  emitStaff('admin');
  res.sendStatus(204);
});

app.get('/api/kitchen/supplies', requireRole('kitchen'), async (_, res) => {
  const [supRes, movRes] = await Promise.all([
    db.query(
      `SELECT id, name, sku, product_type, unit, storage_quantity, reorder_level, updated_at
       FROM inventory_items
       WHERE variant_id IS NULL AND deleted_at IS NULL
       ORDER BY product_type, name, id`
    ),
    db.query(
      `SELECT m.id, m.inventory_item_id, i.name AS item_name, i.unit, m.storage_delta,
              m.reason, m.performed_by, m.created_at, m.acknowledged_at
       FROM stock_movements m
       JOIN inventory_items i ON i.id = m.inventory_item_id
       WHERE m.variant_id IS NULL AND m.movement_type = 'transfer_to_kitchen'
       ORDER BY m.id DESC
       LIMIT 25`
    )
  ]);

  res.json({
    supplies: supRes.rows.map(r => ({
      id: String(r.id),
      name: r.name,
      sku: r.sku,
      product_type: r.product_type,
      unit: r.unit,
      storage_quantity: Number(r.storage_quantity),
      reorder_level: Number(r.reorder_level),
      updated_at: r.updated_at
    })),
    recentTakes: movRes.rows.map(r => ({
      id: String(r.id),
      inventory_item_id: String(r.inventory_item_id),
      item_name: r.item_name,
      unit: r.unit,
      quantity_taken: Math.abs(Number(r.storage_delta)),
      reason: r.reason,
      performed_by: r.performed_by,
      created_at: r.created_at,
      acknowledged_at: r.acknowledged_at
    }))
  });
});

app.post('/api/kitchen/supplies/:id/take', requireRole('kitchen'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid supply item id.');
  const rawQty = Number(req.body?.quantity);
  const qty = Math.round(rawQty * 100) / 100;
  if (!Number.isFinite(qty) || qty <= 0 || qty > 10000) {
    fail(400, 'Enter a positive quantity taken from storage.');
  }
  const cleanReason = typeof req.body?.reason === 'string' && req.body.reason.trim()
    ? req.body.reason.trim().slice(0, 140)
    : 'Taken from storage by kitchen';

  const result = await transaction(async client => {
    const { rows: [item] } = await client.query(
      'SELECT * FROM inventory_items WHERE id = $1 AND variant_id IS NULL AND deleted_at IS NULL FOR UPDATE',
      [req.params.id]
    );
    if (!item) fail(404, 'Storage product not found.');
    const available = Number(item.storage_quantity);
    if (available < qty) {
      fail(409, `Only ${available} ${item.unit} of ${item.name} remaining in storage.`);
    }
    const nextQty = Math.round((available - qty) * 100) / 100;
    await client.query(
      'UPDATE inventory_items SET storage_quantity = $2, updated_at = now() WHERE id = $1',
      [item.id, nextQty]
    );
    const { rows: [mov] } = await client.query(
      `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by, acknowledged_at)
       VALUES ($1, NULL, 'transfer_to_kitchen', $2, 0, $3, $4, NULL)
       RETURNING id, created_at`,
      [item.id, -qty, cleanReason, req.staff.username]
    );
    return {
      movementId: String(mov.id),
      createdAt: mov.created_at,
      itemName: item.name,
      unit: item.unit,
      quantityTaken: qty,
      remainingQuantity: nextQty
    };
  });

  emitStaff('administration');
  emitStaff('kitchen');
  res.status(201).json(result);
});

app.get('/api/kitchen/waste', requireRole('kitchen', 'administration'), async (_, res) => {
  const { rows } = await db.query(
    `SELECT m.id, m.variant_id, m.inventory_item_id, m.storage_delta, m.kitchen_delta,
            m.reason, m.performed_by, m.created_at, m.acknowledged_at,
            m.waste_category, m.waste_cost_minor,
            COALESCE(mv.name || ' (' || mv.size || ')', i.name, 'Unknown item') AS item_name,
            CASE WHEN m.variant_id IS NOT NULL THEN 'portions' ELSE COALESCE(i.unit, 'units') END AS unit
     FROM stock_movements m
     LEFT JOIN inventory_items i ON i.id = m.inventory_item_id
     LEFT JOIN menu_variants mv ON mv.id = m.variant_id
     WHERE m.movement_type = 'waste'
     ORDER BY m.id DESC
     LIMIT 30`
  );
  res.json(rows.map(r => ({
    id: String(r.id),
    sourceType: r.variant_id ? 'dish' : 'supply',
    itemName: r.item_name,
    unit: r.unit,
    quantity: r.variant_id ? Math.abs(Number(r.kitchen_delta)) : Math.abs(Number(r.storage_delta || r.kitchen_delta)),
    wasteCategory: WASTE_CATEGORIES.has(r.waste_category) ? r.waste_category : 'other',
    costMinor: Number(r.waste_cost_minor ?? 0),
    reason: r.reason ?? '',
    performedBy: r.performed_by,
    createdAt: r.created_at,
    acknowledgedAt: r.acknowledged_at ?? null
  })));
});

app.post('/api/kitchen/waste', requireRole('kitchen', 'administration'), async (req, res) => {
  const {
    sourceType,
    itemId,
    quantity,
    wasteCategory = 'other',
    reason,
    deductFromStorage = true,
    deductKitchenStock = true,
    deductRecipeSupplies = false
  } = req.body ?? {};
  if (sourceType !== 'supply' && sourceType !== 'dish') {
    fail(400, 'Choose whether waste is a "dish" or a raw "supply".');
  }
  const cleanCat = typeof wasteCategory === 'string' && WASTE_CATEGORIES.has(wasteCategory) ? wasteCategory : 'other';
  const rawQty = Number(quantity);
  const qty = sourceType === 'dish' ? Math.round(rawQty) : Math.round(rawQty * 100) / 100;
  if (
    !Number.isFinite(qty) || qty <= 0
    || (sourceType === 'dish' && (!Number.isInteger(rawQty) || qty > 200))
    || (sourceType === 'supply' && qty > 10000)
  ) {
    fail(400, sourceType === 'dish' ? 'Enter a whole number of portions (1–200).' : 'Enter a positive waste quantity.');
  }
  if (!/^\d+$/.test(String(itemId ?? ''))) {
    fail(400, 'Choose a valid dish or raw supply item.');
  }
  const cleanReason = typeof reason === 'string' && reason.trim()
    ? reason.trim().slice(0, 140)
    : `Kitchen waste (${cleanCat.replace('_', ' ')})`;

  const outcome = await transaction(async client => {
    if (sourceType === 'supply') {
      const { rows: [item] } = await client.query(
        'SELECT * FROM inventory_items WHERE id = $1 AND variant_id IS NULL AND deleted_at IS NULL FOR UPDATE',
        [itemId]
      );
      if (!item) fail(404, 'Storage product not found.');
      let storageDelta = 0;
      if (deductFromStorage) {
        const available = Number(item.storage_quantity);
        if (available < qty) {
          fail(409, `Only ${available} ${item.unit} of ${item.name} remaining in storage.`);
        }
        storageDelta = -qty;
        await client.query(
          'UPDATE inventory_items SET storage_quantity = $2, updated_at = now() WHERE id = $1',
          [item.id, Math.round((available - qty) * 100) / 100]
        );
      }
      const costMinor = Math.round(qty * Number(item.unit_cost_minor ?? 0));
      const { rows: [mov] } = await client.query(
        `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by, acknowledged_at, waste_category, waste_cost_minor)
         VALUES ($1, NULL, 'waste', $2, 0, $3, $4, NULL, $5, $6)
         RETURNING id, created_at`,
        [item.id, storageDelta, cleanReason, req.staff.username, cleanCat, costMinor]
      );
      return {
        id: String(mov.id),
        sourceType: 'supply',
        itemName: item.name,
        quantity: qty,
        wasteCategory: cleanCat,
        costMinor,
        menuChanged: false
      };
    }

    const { rows: [variant] } = await client.query(
      'SELECT * FROM menu_variants WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [Number(itemId)]
    );
    if (!variant) fail(404, 'Dish not found.');

    const { rows: [costRow] } = await client.query(
      `SELECT COALESCE(
         (SELECT NULLIF(SUM(rl.quantity * i2.unit_cost_minor), 0)
          FROM recipe_lines rl
          JOIN inventory_items i2 ON i2.id = rl.inventory_item_id
          WHERE rl.variant_id = $1),
         $2::numeric,
         ROUND($3::numeric * 0.34)
       )::bigint AS unit_cost`,
      [variant.id, Number(variant.unit_cost_minor ?? 0) || null, Number(variant.price ?? 0)]
    );
    const unitCost = Number(costRow?.unit_cost ?? Math.round(Number(variant.price ?? 0) * 0.34));
    const costMinor = Math.round(qty * unitCost);

    let menuChanged = false;
    if (deductKitchenStock) {
      await client.query(
        'UPDATE menu_variants SET stock = GREATEST(0, stock - $2) WHERE id = $1',
        [variant.id, qty]
      );
      menuChanged = true;
    }

    if (deductRecipeSupplies) {
      const { rows: recipeLines } = await client.query(
        `SELECT rl.inventory_item_id, rl.quantity, i.storage_quantity, i.name, i.unit
         FROM recipe_lines rl
         JOIN inventory_items i ON i.id = rl.inventory_item_id
         WHERE rl.variant_id = $1 AND i.deleted_at IS NULL`,
        [variant.id]
      );
      for (const rl of recipeLines) {
        const needed = Math.round(Number(rl.quantity) * qty * 1000) / 1000;
        const avail = Number(rl.storage_quantity);
        const take = Math.min(avail, needed);
        if (take > 0) {
          await client.query(
            'UPDATE inventory_items SET storage_quantity = GREATEST(0, storage_quantity - $2), updated_at = now() WHERE id = $1',
            [rl.inventory_item_id, take]
          );
          await client.query(
            `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by, acknowledged_at)
             VALUES ($1, NULL, 'order_deduction', $2, 0, $3, $4, now())`,
            [rl.inventory_item_id, -take, `Remade wasted dish: ${qty}× ${variant.name}`, req.staff.username]
          );
        }
      }
    }

    const { rows: [inv] } = await client.query(
      'SELECT id FROM inventory_items WHERE variant_id = $1 LIMIT 1',
      [variant.id]
    );
    const { rows: [mov] } = await client.query(
      `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by, acknowledged_at, waste_category, waste_cost_minor)
       VALUES ($1, $2, 'waste', 0, $3, $4, $5, NULL, $6, $7)
       RETURNING id, created_at`,
      [inv?.id ?? null, variant.id, -qty, cleanReason, req.staff.username, cleanCat, costMinor]
    );
    return {
      id: String(mov.id),
      sourceType: 'dish',
      itemName: `${variant.name} (${variant.size})`,
      quantity: qty,
      wasteCategory: cleanCat,
      costMinor,
      menuChanged
    };
  });

  if (outcome.menuChanged) emitMenuChanged();
  emitStaff('kitchen');
  emitStaff('administration');
  res.status(201).json({
    id: outcome.id,
    sourceType: outcome.sourceType,
    itemName: outcome.itemName,
    quantity: outcome.quantity,
    wasteCategory: outcome.wasteCategory,
    costMinor: outcome.costMinor
  });
});

/* ---------------- Cashier Endpoints ---------------- */

app.get('/api/cashier/tables', requireRole('cashier'), async (_, res) => {
  const { rows: tables } = await db.query(
    `SELECT t.id, t.label, t.qr_slug, t.current_qr_token, t.assigned_party, t.qr_rotated_at,
            s.id AS session, s.opened_at, s.bill_requested_at, s.bill_request_note, s.payment_confirmed_at,
            s.tax_mode, s.tax_label, s.tax_rate_pct, s.service_label, s.service_charge_pct, s.billing_override,
            COALESCE(b.total_minor, 0)::bigint AS total_minor,
            COALESCE(b.paid_minor, 0)::bigint AS paid_minor,
            COALESCE(b.subtotal_minor, 0)::bigint AS subtotal_minor,
            COALESCE(b.tax_minor, 0)::bigint AS tax_minor,
            COALESCE(b.service_minor, 0)::bigint AS service_minor,
            COALESCE(b.cover_fee_minor, 0)::bigint AS eff_cover_fee_minor,
            COALESCE(b.discount_minor, 0)::bigint AS eff_discount_minor
     FROM dining_tables t
     LEFT JOIN dining_sessions s ON s.table_id = t.id AND s.closed_at IS NULL
     LEFT JOIN session_bill_totals b ON b.session_id = s.id
     WHERE t.active = true
     ORDER BY t.id`
  );

  const openSessionIds = tables.map(t => t.session).filter(Boolean);
  let itemsBySession = new Map();
  let paymentsBySession = new Map();
  let orderStatsBySession = new Map();

  if (openSessionIds.length) {
    const { rows: itemRows } = await db.query(
      `SELECT o.session_id, o.id AS order_id, o.started_at, o.ready_at, o.course, o.held_until_fired,
              i.id AS item_id, i.item_name, i.portion_size, i.quantity, i.unit_price_minor, i.meal_group,
              i.voided_at, i.void_type, i.void_reason
       FROM orders o
       JOIN order_items i ON i.order_id = o.id
       WHERE o.session_id = ANY($1::bigint[])
       ORDER BY o.id, i.id`,
      [openSessionIds]
    );
    for (const r of itemRows) {
      const sid = String(r.session_id);
      if (!itemsBySession.has(sid)) itemsBySession.set(sid, []);
      itemsBySession.get(sid).push({
        id: String(r.item_id),
        orderId: String(r.order_id),
        name: r.item_name,
        size: r.portion_size,
        quantity: r.quantity,
        unitPriceMinor: r.unit_price_minor,
        mealGroup: r.meal_group,
        ready: Boolean(r.ready_at),
        course: r.course ?? 'immediate',
        heldUntilFired: Boolean(r.held_until_fired),
        voidedAt: r.voided_at ?? null,
        voidType: r.void_type ?? null,
        voidReason: r.void_reason ?? ''
      });
    }

    const { rows: orderStats } = await db.query(
      `SELECT session_id,
              COUNT(*)::int AS total_orders,
              COUNT(*) FILTER (WHERE ready_at IS NULL)::int AS open_orders,
              COUNT(*) FILTER (WHERE held_until_fired = true AND ready_at IS NULL)::int AS held_orders
       FROM orders
       WHERE session_id = ANY($1::bigint[])
       GROUP BY session_id`,
      [openSessionIds]
    );
    for (const r of orderStats) {
      orderStatsBySession.set(String(r.session_id), {
        totalOrders: r.total_orders,
        openOrders: r.open_orders,
        heldOrders: r.held_orders
      });
    }

    const { rows: paymentRows } = await db.query(
      `SELECT id, session_id, amount_minor, method, note, recorded_by, created_at,
              status, refunded_at, refunded_by, refund_reason, tip_minor
       FROM payments
       WHERE session_id = ANY($1::bigint[])
       ORDER BY id DESC`,
      [openSessionIds]
    );
    for (const p of paymentRows) {
      const sid = String(p.session_id);
      if (!paymentsBySession.has(sid)) paymentsBySession.set(sid, []);
      paymentsBySession.get(sid).push({
        id: String(p.id),
        amountMinor: Number(p.amount_minor),
        tipMinor: Number(p.tip_minor ?? 0),
        method: p.method,
        note: p.note,
        recordedBy: p.recorded_by,
        createdAt: p.created_at,
        status: p.status ?? 'completed',
        refundedAt: p.refunded_at ?? null,
        refundedBy: p.refunded_by ?? null,
        refundReason: p.refund_reason ?? ''
      });
    }
  }

  const { rows: openSvcRows } = await db.query(
    `SELECT id, table_id, session_id, kind, note, status, created_at
     FROM table_service_requests
     WHERE status = 'open'
     ORDER BY created_at DESC`
  );
  const serviceByTable = new Map();
  for (const sr of openSvcRows) {
    const tid = String(sr.table_id);
    if (!serviceByTable.has(tid)) serviceByTable.set(tid, []);
    serviceByTable.get(tid).push({
      id: String(sr.id),
      tableId: tid,
      sessionId: sr.session_id ? String(sr.session_id) : null,
      kind: sr.kind,
      note: sr.note ?? '',
      status: sr.status,
      createdAt: sr.created_at
    });
  }

  const approvalBySession = await loadSessionBillApproval(db, openSessionIds);

  res.json(tables.map(t => {
    const sid = t.session ? String(t.session) : null;
    const totalMinor = Number(t.total_minor ?? 0);
    const paidMinor = Number(t.paid_minor ?? 0);
    const stats = sid ? (orderStatsBySession.get(sid) ?? { totalOrders: 0, openOrders: 0 }) : { totalOrders: 0, openOrders: 0 };
    return {
      id: String(t.id),
      label: t.label,
      qrSlug: t.qr_slug,
      currentQrToken: t.current_qr_token,
      assignedParty: t.assigned_party ?? '',
      qrRotatedAt: t.qr_rotated_at,
      session: sid,
      openedAt: t.opened_at,
      billRequestedAt: t.bill_requested_at,
      billRequestNote: t.bill_request_note ?? '',
      billApproval: sid ? (approvalBySession.get(sid) ?? { requiredDevices: [], deviceLabels: {}, sharedApprovals: [], individualRequests: [] }) : { requiredDevices: [], deviceLabels: {}, sharedApprovals: [], individualRequests: [] },
      serviceRequests: serviceByTable.get(String(t.id)) ?? [],
      paymentConfirmedAt: t.payment_confirmed_at,
      totalMinor,
      paidMinor,
      balanceMinor: Math.max(0, totalMinor - paidMinor),
      billing: sid ? mapSessionBilling(t) : null,
      totalOrders: stats.totalOrders,
      openOrders: stats.openOrders,
      heldOrders: stats.heldOrders ?? 0,
      items: sid ? (itemsBySession.get(sid) ?? []) : [],
      payments: sid ? (paymentsBySession.get(sid) ?? []) : []
    };
  }));
});

app.post('/api/cashier/tables/:slug/session', requireRole('cashier'), async (req, res) => {
  const { action, sessionId } = req.body ?? {};
  if (action !== 'close' || typeof sessionId !== 'string' || !/^\d+$/.test(sessionId)) {
    fail(400, 'Provide action "close" and a valid sessionId.');
  }

  const outcome = await transaction(async client => {
    const { rows: [table] } = await client.query(
      'SELECT id, label, qr_slug, current_qr_token, active FROM dining_tables WHERE qr_slug = $1 FOR UPDATE',
      [req.params.slug]
    );
    if (!table || !table.active) fail(404, 'Table not found.');

    const { rows: [session] } = await client.query(
      'SELECT id, closed_at, replacement_qr_token FROM dining_sessions WHERE id = $1 AND table_id = $2 FOR UPDATE',
      [sessionId, table.id]
    );
    if (!session) fail(404, 'Dining session not found for this table.');

    // Idempotent retry: already closed -> preserve the exact same replacement QR token.
    if (session.closed_at) {
      return {
        alreadyClosed: true,
        replacementQrToken: session.replacement_qr_token ?? table.current_qr_token,
        oldQrToken: null,
        tableSlug: table.qr_slug
      };
    }

    const { rowCount: unready } = await client.query(
      'SELECT 1 FROM orders WHERE session_id = $1 AND ready_at IS NULL LIMIT 1',
      [session.id]
    );
    if (unready) fail(409, 'Finish all kitchen orders before closing the table.');

    const { rows: [totals] } = await client.query(
      'SELECT total_minor, paid_minor FROM session_bill_totals WHERE session_id = $1',
      [session.id]
    );
    const balance = Number(totals?.total_minor ?? 0) - Number(totals?.paid_minor ?? 0);
    if (balance > 0) {
      fail(409, 'Collect the remaining bill balance before closing the table.');
    }

    const rotated = await closeSessionAndRotateQr(client, table, session.id);
    return { alreadyClosed: false, ...rotated };
  });

  if (!outcome.alreadyClosed) {
    emitQrExpired(outcome.oldQrToken);
    emitIpad(outcome.tableSlug);
    emitStaff('cashier');
    emitStaff('kitchen');
    emitStaff('admin');
    emitStaff('administration');
  }
  res.json({ replacementQrToken: outcome.replacementQrToken });
});

app.get('/api/cashier/waitlist', requireRole('cashier'), async (_, res) => {
  const { rows } = await db.query(
    `SELECT w.id, w.party_name, w.party_size, w.status, w.created_at, t.label AS table_label
     FROM waitlist_entries w
     LEFT JOIN dining_tables t ON t.id = w.assigned_table_id
     WHERE w.status = 'waiting'
     ORDER BY w.id`
  );
  res.json(rows.map(r => ({
    id: String(r.id),
    partyName: r.party_name,
    partySize: r.party_size,
    status: r.status,
    tableLabel: r.table_label,
    createdAt: r.created_at
  })));
});

app.post('/api/cashier/waitlist', requireRole('cashier'), async (req, res) => {
  const { partyName, partySize } = req.body ?? {};
  const cleanParty = typeof partyName === 'string' ? partyName.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
  if (!cleanParty || !Number.isInteger(partySize) || partySize < 1 || partySize > 30) {
    fail(400, 'Enter a party name and size (1-30).');
  }
  const { rowCount: dupWait } = await db.query(
    `SELECT 1 FROM waitlist_entries
     WHERE status = 'waiting'
       AND LOWER(REGEXP_REPLACE(TRIM(party_name), '\\s+', ' ', 'g')) = LOWER($1)
     LIMIT 1`,
    [cleanParty]
  );
  if (dupWait) {
    fail(409, `Party "${cleanParty}" is already waiting on the waitlist.`);
  }
  await db.query('INSERT INTO waitlist_entries(party_name, party_size) VALUES ($1, $2)', [cleanParty, partySize]);
  emitStaff('cashier');
  res.status(201).json({ ok: true });
});

app.post('/api/cashier/waitlist/:id/seat', requireRole('cashier'), async (req, res) => {
  const { tableSlug } = req.body ?? {};
  if (!/^\d+$/.test(req.params.id) || typeof tableSlug !== 'string' || !tableSlug.trim()) {
    fail(400, 'Provide a valid waitlist entry and table.');
  }
  await transaction(async client => {
    const { table } = await lockTable(client, tableSlug.trim());
    const { rows: [entry] } = await client.query(
      "SELECT id, party_name, party_size FROM waitlist_entries WHERE id = $1 AND status = 'waiting' FOR UPDATE",
      [req.params.id]
    );
    if (!entry) fail(404, 'Waitlist entry not found.');
    await client.query(
      "UPDATE waitlist_entries SET status = 'seated', assigned_table_id = $2 WHERE id = $1",
      [entry.id, table.id]
    );
    // Assign party to table WITHOUT creating a dining session (session starts on 1st accepted order).
    await client.query(
      'UPDATE dining_tables SET assigned_party = $2 WHERE id = $1',
      [table.id, `${entry.party_name} (${entry.party_size})`]
    );
  });
  emitStaff('cashier');
  res.sendStatus(204);
});

app.post('/api/cashier/tables/:slug/orders', requireRole('cashier', 'administration'), async (req, res) => {
  const { items, kitchenNote, course, holdCourse } = req.body ?? {};
  const cleanKitchenNote = typeof kitchenNote === 'string' ? kitchenNote.trim().slice(0, 180) : '';
  const cleanCourse = typeof course === 'string' && COURSE_KINDS.has(course) ? course : 'immediate';
  const heldFlag = Boolean(holdCourse && cleanCourse !== 'immediate');
  if (
    !Array.isArray(items) || !items.length || items.length > 40
    || items.some(item => !item || !Number.isInteger(item.id) || item.id < 1 || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 30)
  ) {
    fail(400, 'Choose at least one valid dish and quantity.');
  }

  const outcome = await transaction(async client => {
    const { table, session: existingSession } = await lockTable(client, req.params.slug);
    const variantIds = [...new Set(items.map(i => i.id))];
    const { rows: variants } = await client.query(
      'SELECT * FROM menu_variants WHERE id = ANY($1::int[]) AND active = true AND deleted_at IS NULL',
      [variantIds]
    );
    if (variants.length !== variantIds.length) fail(400, 'A selected dish is unavailable.');

    let session = existingSession;
    if (!session) {
      const billingCfg = await getBillingSettings(client);
      const { rows: [newSession] } = await client.query(
        `INSERT INTO dining_sessions(
           table_id, qr_token, tax_mode, tax_label, tax_rate_pct, service_label, service_charge_pct, cover_fee_minor
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, payment_confirmed_at`,
        [
          table.id,
          table.current_qr_token,
          billingCfg.taxMode,
          billingCfg.taxLabel,
          billingCfg.taxRatePct,
          billingCfg.serviceLabel,
          billingCfg.serviceChargePct,
          billingCfg.coverFeeMinor
        ]
      );
      session = newSession;
    }

    const byId = new Map(variants.map(v => [v.id, v]));
    const totalsByVariant = new Map();
    for (const item of items) totalsByVariant.set(item.id, (totalsByVariant.get(item.id) ?? 0) + item.quantity);
    let estimate = 0;
    for (const [vid, qty] of totalsByVariant.entries()) {
      const v = byId.get(vid);
      estimate += Math.ceil(qty / Math.max(1, v.capacity)) * v.minutes;
    }

    const { rows: [order] } = await client.query(
      `INSERT INTO orders(session_id, qr_token, device_id, request_id, estimate_minutes, kitchen_note, course, held_until_fired)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [session.id, table.current_qr_token, `staff:${req.staff.username}`, randomBytes(16).toString('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5'), Math.max(1, estimate), cleanKitchenNote, cleanCourse, heldFlag]
    );

    for (const item of items) {
      const v = byId.get(item.id);
      await client.query(
        `INSERT INTO order_items(order_id, item_name, portion_size, quantity, unit_price_minor, variant_id, meal_group, addons_summary)
         VALUES ($1, $2, $3, $4, $5, $6, $7, '')`,
        [order.id, v.name, v.size, item.quantity, v.price, v.id, null]
      );
    }

    await client.query(
      'UPDATE dining_sessions SET payment_confirmed_at = NULL WHERE id = $1',
      [session.id]
    );
    return { qrToken: table.current_qr_token, orderId: String(order.id), sessionId: String(session.id) };
  });

  emitTable(outcome.qrToken);
  emitStaff('kitchen');
  emitStaff('cashier');
  emitStaff('administration');
  res.status(201).json({ orderId: outcome.orderId, sessionId: outcome.sessionId });
});

app.post('/api/cashier/tables/:slug/transfer', requireRole('cashier', 'administration'), async (req, res) => {
  const targetSlug = typeof req.body?.targetSlug === 'string' ? req.body.targetSlug.trim() : '';
  if (!targetSlug || targetSlug === req.params.slug) {
    fail(400, 'Choose a different destination table.');
  }

  const outcome = await transaction(async client => {
    const { rows: pair } = await client.query(
      'SELECT id, label, qr_slug, current_qr_token, assigned_party, active FROM dining_tables WHERE qr_slug = ANY($1::text[]) ORDER BY id FOR UPDATE',
      [[req.params.slug, targetSlug]]
    );
    const source = pair.find(t => t.qr_slug === req.params.slug);
    const target = pair.find(t => t.qr_slug === targetSlug);
    if (!source || !source.active || !target || !target.active) {
      fail(404, 'Source or destination table not found.');
    }

    const { rows: sessions } = await client.query(
      'SELECT id, table_id, qr_token FROM dining_sessions WHERE table_id = ANY($1::bigint[]) AND closed_at IS NULL FOR UPDATE',
      [[source.id, target.id]]
    );
    const sourceSession = sessions.find(s => String(s.table_id) === String(source.id));
    const targetSession = sessions.find(s => String(s.table_id) === String(target.id));
    if (!sourceSession) fail(409, 'Source table has no active session to transfer.');
    if (targetSession) fail(409, 'Destination table already has an active session. Use Merge Bill instead.');

    await client.query(
      'UPDATE dining_sessions SET table_id = $2, qr_token = $3 WHERE id = $1',
      [sourceSession.id, target.id, target.current_qr_token]
    );
    await client.query(
      'UPDATE orders SET qr_token = $2 WHERE session_id = $1',
      [sourceSession.id, target.current_qr_token]
    );
    await client.query(
      "UPDATE table_service_requests SET table_id = $2 WHERE table_id = $1 AND status = 'open'",
      [source.id, target.id]
    );
    await client.query(
      'UPDATE dining_tables SET assigned_party = $2 WHERE id = $1',
      [target.id, source.assigned_party ?? '']
    );

    const oldSourceToken = source.current_qr_token;
    const newSourceToken = generateQrToken(source.qr_slug);
    await client.query('UPDATE table_qr_tokens SET expired_at = now() WHERE token = $1 AND expired_at IS NULL', [oldSourceToken]);
    await client.query('INSERT INTO table_qr_tokens(token, table_id) VALUES ($1, $2)', [newSourceToken, source.id]);
    await client.query(
      "UPDATE dining_tables SET current_qr_token = $2, qr_rotated_at = now(), assigned_party = '' WHERE id = $1",
      [source.id, newSourceToken]
    );

    return {
      sessionId: String(sourceSession.id),
      sourceSlug: source.qr_slug,
      targetSlug: target.qr_slug,
      oldSourceToken,
      targetQrToken: target.current_qr_token
    };
  });

  emitQrExpired(outcome.oldSourceToken);
  emitTable(outcome.targetQrToken);
  emitIpad(outcome.sourceSlug);
  emitIpad(outcome.targetSlug);
  emitStaff('cashier');
  emitStaff('kitchen');
  emitStaff('administration');
  res.json({ sessionId: outcome.sessionId, targetSlug: outcome.targetSlug });
});

app.post('/api/cashier/tables/:slug/merge', requireRole('cashier', 'administration'), async (req, res) => {
  const targetSlug = typeof req.body?.targetSlug === 'string' ? req.body.targetSlug.trim() : '';
  if (!targetSlug || targetSlug === req.params.slug) {
    fail(400, 'Choose a different destination table to merge into.');
  }

  const outcome = await transaction(async client => {
    const { rows: pair } = await client.query(
      'SELECT id, label, qr_slug, current_qr_token, assigned_party, active FROM dining_tables WHERE qr_slug = ANY($1::text[]) ORDER BY id FOR UPDATE',
      [[req.params.slug, targetSlug]]
    );
    const source = pair.find(t => t.qr_slug === req.params.slug);
    const target = pair.find(t => t.qr_slug === targetSlug);
    if (!source || !source.active || !target || !target.active) {
      fail(404, 'Source or destination table not found.');
    }

    const { rows: sessions } = await client.query(
      'SELECT id, table_id, qr_token FROM dining_sessions WHERE table_id = ANY($1::bigint[]) AND closed_at IS NULL FOR UPDATE',
      [[source.id, target.id]]
    );
    const sourceSession = sessions.find(s => String(s.table_id) === String(source.id));
    const targetSession = sessions.find(s => String(s.table_id) === String(target.id));
    if (!sourceSession || !targetSession) {
      fail(409, 'Both tables must have active sessions to merge bills.');
    }

    await client.query('UPDATE orders SET session_id = $2, qr_token = $3 WHERE session_id = $1', [sourceSession.id, targetSession.id, target.current_qr_token]);
    await client.query('UPDATE payments SET session_id = $2 WHERE session_id = $1', [sourceSession.id, targetSession.id]);
    await client.query(
      `DELETE FROM session_bill_requests sbr
       WHERE sbr.session_id = $1
         AND EXISTS (
           SELECT 1 FROM session_bill_requests tbr
           WHERE tbr.session_id = $2 AND tbr.device_id = sbr.device_id AND tbr.scope = sbr.scope
         )`,
      [sourceSession.id, targetSession.id]
    );
    await client.query('UPDATE session_bill_requests SET session_id = $2 WHERE session_id = $1', [sourceSession.id, targetSession.id]);
    await client.query('UPDATE table_service_requests SET table_id = $2, session_id = $3 WHERE session_id = $1 OR (table_id = $4 AND status = \'open\')', [sourceSession.id, target.id, targetSession.id, source.id]);
    await client.query('UPDATE dining_sessions SET payment_confirmed_at = NULL WHERE id = $1', [targetSession.id]);

    const rotated = await closeSessionAndRotateQr(client, source, sourceSession.id);
    return {
      targetSessionId: String(targetSession.id),
      closedSessionId: String(sourceSession.id),
      targetQrToken: target.current_qr_token,
      targetSlug: target.qr_slug,
      ...rotated
    };
  });

  emitQrExpired(outcome.oldQrToken);
  emitTable(outcome.targetQrToken);
  emitIpad(outcome.tableSlug);
  emitIpad(outcome.targetSlug);
  emitStaff('cashier');
  emitStaff('kitchen');
  emitStaff('administration');
  res.json({ targetSessionId: outcome.targetSessionId, closedSessionId: outcome.closedSessionId });
});

app.post('/api/staff/order-items/:id/void', requireRole('cashier', 'administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid order item id.');
  const { type = 'void', reason } = req.body ?? {};
  if (!['void', 'comp'].includes(type)) {
    fail(400, 'Type must be "void" or "comp".');
  }
  const cleanReason = typeof reason === 'string' ? reason.trim().slice(0, 160) : '';
  if (cleanReason.length < 2) {
    fail(400, 'Enter a short reason (at least 2 characters).');
  }

  const outcome = await transaction(async client => {
    const { rows: [item] } = await client.query(
      `SELECT i.id, i.order_id, i.item_name, i.portion_size, i.quantity, i.unit_price_minor, i.voided_at,
              o.session_id, s.closed_at, t.current_qr_token
       FROM order_items i
       JOIN orders o ON o.id = i.order_id
       JOIN dining_sessions s ON s.id = o.session_id
       JOIN dining_tables t ON t.id = s.table_id
       WHERE i.id = $1
       FOR UPDATE OF i`,
      [req.params.id]
    );
    if (!item) fail(404, 'Order item not found.');
    if (item.voided_at) fail(409, 'This item has already been voided or comped.');

    const { rows: [updated] } = await client.query(
      `UPDATE order_items
       SET voided_at = now(), voided_by = $2, void_type = $3, void_reason = $4
       WHERE id = $1
       RETURNING id, order_id, item_name, portion_size, quantity, unit_price_minor, voided_at, voided_by, void_type, void_reason`,
      [item.id, req.staff.username, type, cleanReason]
    );

    if (!item.closed_at) {
      const { rows: [totals] } = await client.query(
        'SELECT total_minor, paid_minor FROM session_bill_totals WHERE session_id = $1',
        [item.session_id]
      );
      if (Number(totals?.total_minor ?? 0) > 0 && Number(totals?.paid_minor ?? 0) >= Number(totals?.total_minor ?? 0)) {
        await client.query(
          'UPDATE dining_sessions SET payment_confirmed_at = COALESCE(payment_confirmed_at, now()) WHERE id = $1',
          [item.session_id]
        );
      }
    }

    return { qrToken: item.closed_at ? null : item.current_qr_token, item: updated };
  });

  if (outcome.qrToken) emitTable(outcome.qrToken);
  emitStaff('kitchen');
  emitStaff('cashier');
  emitStaff('administration');
  res.json({
    id: String(outcome.item.id),
    orderId: String(outcome.item.order_id),
    voidType: outcome.item.void_type,
    voidedAt: outcome.item.voided_at,
    voidedBy: outcome.item.voided_by,
    voidReason: outcome.item.void_reason
  });
});

app.post('/api/cashier/tables/:slug/payments', requireRole('cashier'), async (req, res) => {
  const { sessionId, amountMinor, tipMinor = 0, method, note, individualDeviceId } = req.body ?? {};
  const cleanTip = Number.isInteger(tipMinor) && tipMinor >= 0 && tipMinor <= 10_000_000 ? tipMinor : 0;
  if (
    typeof sessionId !== 'string' || !/^\d+$/.test(sessionId)
    || !Number.isInteger(amountMinor) || amountMinor <= 0 || amountMinor > 100_000_000
    || !PAYMENT_METHODS.has(method)
  ) {
    fail(400, 'Enter a valid payment amount and method.');
  }
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 120) : '';
  const cleanIndDev = typeof individualDeviceId === 'string' && individualDeviceId.trim()
    ? individualDeviceId.trim().slice(0, 80)
    : null;

  const qrToken = await transaction(async client => {
    const { table, session } = await lockTable(client, req.params.slug);
    if (!session || String(session.id) !== sessionId) {
      fail(409, 'The table session has changed.');
    }
    const { rowCount: unready } = await client.query(
      'SELECT 1 FROM orders WHERE session_id = $1 AND ready_at IS NULL LIMIT 1',
      [session.id]
    );
    if (unready) {
      fail(409, 'Payment can only be recorded after the kitchen finishes all orders for this table.');
    }
    const { rows: [createdPay] } = await client.query(
      `INSERT INTO payments(session_id, amount_minor, method, note, recorded_by, status, tip_minor)
       VALUES ($1, $2, $3, $4, $5, 'completed', $6)
       RETURNING id`,
      [session.id, amountMinor, method, cleanNote, req.staff.username, cleanTip]
    );
    if (cleanIndDev && createdPay) {
      await client.query(
        `UPDATE session_bill_requests
         SET settled_at = now(), payment_id = $3
         WHERE session_id = $1 AND device_id = $2 AND scope = 'individual'`,
        [session.id, cleanIndDev, createdPay.id]
      );
    }
    const { rows: [totals] } = await client.query(
      'SELECT total_minor, paid_minor FROM session_bill_totals WHERE session_id = $1',
      [session.id]
    );
    if (Number(totals?.total_minor ?? 0) > 0 && Number(totals?.paid_minor ?? 0) >= Number(totals?.total_minor ?? 0)) {
      await client.query(
        'UPDATE dining_sessions SET payment_confirmed_at = COALESCE(payment_confirmed_at, now()) WHERE id = $1',
        [session.id]
      );
    }
    return table.current_qr_token;
  });

  emitTable(qrToken);
  emitStaff('cashier');
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/staff/payments/:id/refund', requireRole('cashier', 'administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid payment id.');
  const cleanReason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 160) : '';
  if (cleanReason.length < 2) {
    fail(400, 'Enter a short reason for this refund (at least 2 characters).');
  }

  const outcome = await transaction(async client => {
    const { rows: [pay] } = await client.query(
      `SELECT p.id, p.session_id, p.amount_minor, p.method, p.status, p.recorded_by, p.created_at,
              s.closed_at, t.current_qr_token
       FROM payments p
       JOIN dining_sessions s ON s.id = p.session_id
       JOIN dining_tables t ON t.id = s.table_id
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [req.params.id]
    );
    if (!pay) fail(404, 'Payment not found.');
    if (pay.status === 'refunded') fail(409, 'This payment has already been refunded.');

    const { rows: [updated] } = await client.query(
      `UPDATE payments
       SET status = 'refunded',
           refunded_at = now(),
           refunded_by = $2,
           refund_reason = $3
       WHERE id = $1
       RETURNING id, session_id, amount_minor, method, status, recorded_by, created_at, refunded_at, refunded_by, refund_reason`,
      [pay.id, req.staff.username, cleanReason]
    );

    await client.query(
      `UPDATE session_bill_requests
       SET settled_at = NULL, payment_id = NULL
       WHERE payment_id = $1`,
      [pay.id]
    );

    if (!pay.closed_at) {
      const { rows: [totals] } = await client.query(
        'SELECT total_minor, paid_minor FROM session_bill_totals WHERE session_id = $1',
        [pay.session_id]
      );
      if (Number(totals?.paid_minor ?? 0) < Number(totals?.total_minor ?? 0)) {
        await client.query(
          'UPDATE dining_sessions SET payment_confirmed_at = NULL WHERE id = $1',
          [pay.session_id]
        );
      }
    }

    return { qrToken: pay.closed_at ? null : pay.current_qr_token, payment: updated };
  });

  if (outcome.qrToken) emitTable(outcome.qrToken);
  emitStaff('cashier');
  emitStaff('administration');
  res.json({
    id: String(outcome.payment.id),
    sessionId: String(outcome.payment.session_id),
    amountMinor: Number(outcome.payment.amount_minor),
    method: outcome.payment.method,
    status: outcome.payment.status,
    recordedBy: outcome.payment.recorded_by,
    createdAt: outcome.payment.created_at,
    refundedAt: outcome.payment.refunded_at,
    refundedBy: outcome.payment.refunded_by,
    refundReason: outcome.payment.refund_reason
  });
});

app.get('/api/cashier/z-report', requireRole('cashier', 'administration'), async (req, res) => {
  const now = new Date();
  const defaultStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).toISOString();
  const defaultEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).toISOString();
  const parseTs = (raw, fallback) => {
    if (typeof raw !== 'string' || !raw.trim()) return fallback;
    const d = new Date(raw.trim());
    if (Number.isNaN(d.getTime())) fail(400, 'Invalid date/time filter.');
    return d.toISOString();
  };
  const fromIso = parseTs(req.query.from, defaultStart);
  const toIso = parseTs(req.query.to, defaultEnd);

  const { rows } = await db.query(
    `SELECT method,
            COUNT(*) FILTER (WHERE status = 'completed' AND created_at >= $1 AND created_at <= $2)::int AS count,
            COALESCE(SUM(amount_minor) FILTER (WHERE status = 'completed' AND created_at >= $1 AND created_at <= $2), 0)::bigint AS collected_minor,
            COALESCE(SUM(tip_minor) FILTER (WHERE status = 'completed' AND created_at >= $1 AND created_at <= $2), 0)::bigint AS tip_minor,
            COUNT(*) FILTER (WHERE status = 'refunded' AND refunded_at >= $1 AND refunded_at <= $2)::int AS refund_count,
            COALESCE(SUM(amount_minor) FILTER (WHERE status = 'refunded' AND refunded_at >= $1 AND refunded_at <= $2), 0)::bigint AS refunded_minor
     FROM payments
     GROUP BY method`,
    [fromIso, toIso]
  );

  const byMethod = new Map(rows.map(r => [r.method, r]));
  const methods = ['cash', 'card', 'mobile', 'apple_pay'].map(method => {
    const r = byMethod.get(method);
    const collectedMinor = Number(r?.collected_minor ?? 0);
    const refundedMinor = Number(r?.refunded_minor ?? 0);
    return {
      method,
      count: Number(r?.count ?? 0),
      collectedMinor,
      tipMinor: Number(r?.tip_minor ?? 0),
      refundCount: Number(r?.refund_count ?? 0),
      refundedMinor,
      // collected_minor already filters status = 'completed', so refunded payments are already excluded.
      netMinor: collectedMinor
    };
  });
  const totalCollectedMinor = methods.reduce((s, m) => s + m.collectedMinor, 0);
  const totalRefundedMinor = methods.reduce((s, m) => s + m.refundedMinor, 0);
  const totalTipMinor = methods.reduce((s, m) => s + m.tipMinor, 0);
  const refundCount = methods.reduce((s, m) => s + m.refundCount, 0);

  res.json({
    from: fromIso,
    to: toIso,
    methods,
    totalCollectedMinor,
    totalTipMinor,
    totalRefundedMinor,
    refundCount,
    netTotalMinor: totalCollectedMinor
  });
});

app.post('/api/cashier/service-requests/:id/resolve', requireRole('cashier', 'administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid service request id.');
  const { rows: [row] } = await db.query(
    `UPDATE table_service_requests sr
     SET status = 'resolved', resolved_at = now(), resolved_by = $2
     FROM dining_tables t
     WHERE sr.id = $1 AND t.id = sr.table_id
     RETURNING sr.id, t.current_qr_token`,
    [req.params.id, req.staff.username]
  );
  if (!row) fail(404, 'Service request not found.');
  emitTable(row.current_qr_token);
  emitStaff('cashier');
  res.sendStatus(204);
});

app.get('/api/cashier/history', requireRole('cashier'), async (_, res) => {
  const { rows } = await db.query(
    `SELECT s.id AS session_id, t.label AS table_label, s.opened_at, s.closed_at,
            COALESCE(b.total_minor, 0)::bigint AS total_minor,
            COALESCE(b.paid_minor, 0)::bigint AS paid_minor
     FROM dining_sessions s
     JOIN dining_tables t ON t.id = s.table_id
     LEFT JOIN session_bill_totals b ON b.session_id = s.id
     WHERE s.closed_at IS NOT NULL
     ORDER BY s.closed_at DESC
     LIMIT 30`
  );
  res.json(rows.map(r => ({
    sessionId: String(r.session_id),
    tableLabel: r.table_label,
    openedAt: r.opened_at,
    closedAt: r.closed_at,
    totalMinor: Number(r.total_minor),
    paidMinor: Number(r.paid_minor)
  })));
});

app.get('/api/staff/sessions/:id', requireRole('administration', 'cashier'), async (req, res) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    fail(400, 'Invalid dining session id.');
  }

  const { rows: [sessionRow] } = await db.query(
    `SELECT s.id AS session_id, t.label AS table_label, s.opened_at, s.closed_at,
            s.tax_mode, s.tax_label, s.tax_rate_pct, s.service_label, s.service_charge_pct, s.billing_override,
            COALESCE(b.total_minor, 0)::bigint AS total_minor,
            COALESCE(b.paid_minor, 0)::bigint AS paid_minor,
            COALESCE(b.subtotal_minor, 0)::bigint AS subtotal_minor,
            COALESCE(b.tax_minor, 0)::bigint AS tax_minor,
            COALESCE(b.service_minor, 0)::bigint AS service_minor,
            COALESCE(b.cover_fee_minor, 0)::bigint AS eff_cover_fee_minor,
            COALESCE(b.discount_minor, 0)::bigint AS eff_discount_minor
     FROM dining_sessions s
     JOIN dining_tables t ON t.id = s.table_id
     LEFT JOIN session_bill_totals b ON b.session_id = s.id
     WHERE s.id = $1`,
    [sessionId]
  );
  if (!sessionRow) fail(404, 'Dining session not found.');

  const [{ rows: orderRows }, { rows: paymentRows }] = await Promise.all([
    db.query(
      `SELECT id, placed_at, estimate_minutes, started_at, ready_at, completion_status, kitchen_note, course, held_until_fired, fired_at
       FROM orders
       WHERE session_id = $1
       ORDER BY placed_at ASC, id ASC`,
      [sessionId]
    ),
    db.query(
      `SELECT id, amount_minor, method, note, recorded_by, created_at, status, refunded_at, refunded_by, refund_reason, tip_minor
       FROM payments
       WHERE session_id = $1
       ORDER BY created_at ASC, id ASC`,
      [sessionId]
    )
  ]);

  const orderIds = orderRows.map(o => o.id);
  const { rows: itemRows } = orderIds.length
    ? await db.query(
        `SELECT id, order_id, item_name, portion_size, quantity, unit_price_minor, meal_group, addons_summary,
                voided_at, voided_by, void_type, void_reason
         FROM order_items
         WHERE order_id = ANY($1::bigint[])
         ORDER BY id ASC`,
        [orderIds]
      )
    : { rows: [] };

  const itemsByOrder = new Map();
  for (const row of itemRows) {
    const key = String(row.order_id);
    const qty = Number(row.quantity);
    const unitMinor = Number(row.unit_price_minor);
    const item = {
      id: String(row.id),
      name: row.item_name,
      portionSize: row.portion_size,
      quantity: qty,
      unitPriceMinor: unitMinor,
      lineTotalMinor: qty * unitMinor,
      mealGroup: row.meal_group,
      addonsSummary: row.addons_summary || null,
      voidedAt: row.voided_at ?? null,
      voidedBy: row.voided_by ?? null,
      voidType: row.void_type ?? null,
      voidReason: row.void_reason ?? ''
    };
    const arr = itemsByOrder.get(key) ?? [];
    arr.push(item);
    itemsByOrder.set(key, arr);
  }

  const totalMinor = Number(sessionRow.total_minor);
  const paidMinor = Number(sessionRow.paid_minor);
  const totalTipMinor = paymentRows
    .filter(p => (p.status ?? 'completed') === 'completed')
    .reduce((s, p) => s + Number(p.tip_minor ?? 0), 0);

  res.json({
    sessionId: String(sessionRow.session_id),
    tableLabel: sessionRow.table_label,
    openedAt: sessionRow.opened_at,
    closedAt: sessionRow.closed_at,
    totalMinor,
    paidMinor,
    totalTipMinor,
    balanceMinor: totalMinor - paidMinor,
    billing: mapSessionBilling(sessionRow),
    orders: orderRows.map(o => {
      const items = itemsByOrder.get(String(o.id)) ?? [];
      return {
        id: String(o.id),
        placedAt: o.placed_at,
        estimateMinutes: Number(o.estimate_minutes),
        startedAt: o.started_at,
        readyAt: o.ready_at,
        completionStatus: o.completion_status,
        kitchenNote: o.kitchen_note || '',
        course: o.course ?? 'immediate',
        heldUntilFired: Boolean(o.held_until_fired),
        firedAt: o.fired_at ?? null,
        orderTotalMinor: items.filter(i => !i.voidedAt).reduce((sum, item) => sum + item.lineTotalMinor, 0),
        items
      };
    }),
    payments: paymentRows.map(p => ({
      id: String(p.id),
      amountMinor: Number(p.amount_minor),
      tipMinor: Number(p.tip_minor ?? 0),
      method: p.method,
      note: p.note || null,
      recordedBy: p.recorded_by,
      createdAt: p.created_at,
      status: p.status ?? 'completed',
      refundedAt: p.refunded_at ?? null,
      refundedBy: p.refunded_by ?? null,
      refundReason: p.refund_reason ?? ''
    }))
  });
});

/* ---------------- Admin Endpoints ---------------- */

app.get('/api/admin/overview', requireRole('admin'), async (_, res) => {
  const [menuRes, archivedMenuRes, tablesRes, staffRes, archivedStaffRes, addonsRes, archivedAddonsRes, orderCountsRes, customerConfig, allTaxonomies] = await Promise.all([
    db.query('SELECT * FROM menu_variants WHERE deleted_at IS NULL ORDER BY category, meal_role, sort_order, id'),
    db.query('SELECT * FROM menu_variants WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC'),
    db.query('SELECT id, label, qr_slug, current_qr_token, qr_rotated_at, active FROM dining_tables ORDER BY id'),
    db.query('SELECT id, name, username, role, active, created_at, department, job_title, pay_type, monthly_salary_minor, hourly_rate_minor, bonus_minor FROM staff_accounts WHERE deleted_at IS NULL ORDER BY id'),
    db.query('SELECT id, name, username, role, deleted_at, created_at FROM staff_accounts WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC'),
    db.query('SELECT id, name, price, calories, protein_g, fiber_g, section, minutes, craft_bases, sort_order, active FROM menu_addons WHERE deleted_at IS NULL ORDER BY section, sort_order, id'),
    db.query('SELECT id, name, price, calories, protein_g, fiber_g, section, minutes, craft_bases, deleted_at FROM menu_addons WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id DESC'),
    db.query(
      `SELECT mv.item_key, COALESCE(SUM(oi.quantity), 0)::int AS qty
       FROM menu_variants mv
       LEFT JOIN order_items oi ON oi.variant_id = mv.id
       GROUP BY mv.item_key`
    ),
    getCustomerConfig(),
    getTaxonomyRows({ includeArchived: true })
  ]);
  const orderCounts = Object.fromEntries(orderCountsRes.rows.map(r => [r.item_key, Number(r.qty)]));
  res.json({
    menu: menuRes.rows,
    archivedMenu: archivedMenuRes.rows,
    tables: tablesRes.rows.map(t => ({ ...t, id: String(t.id) })),
    staff: staffRes.rows.map(s => ({
      ...s,
      id: String(s.id),
      monthly_salary_minor: Number(s.monthly_salary_minor ?? 0),
      hourly_rate_minor: Number(s.hourly_rate_minor ?? 0),
      bonus_minor: Number(s.bonus_minor ?? 0)
    })),
    archivedStaff: archivedStaffRes.rows.map(s => ({ ...s, id: String(s.id) })),
    addons: addonsRes.rows,
    archivedAddons: archivedAddonsRes.rows,
    categories: allTaxonomies.filter(c => !c.deleted_at),
    archivedCategories: allTaxonomies.filter(c => Boolean(c.deleted_at)),
    orderCounts,
    images: customerConfig.images,
    topDishKeys: customerConfig.topDishKeys
  });
});

async function createTaxonomyEntry(body) {
  const { kind, label, blurb = '', defaultRole = 'main', defaultCategory } = body ?? {};
  const cleanLabel = typeof label === 'string' ? label.trim().replace(/\s+/g, ' ') : '';
  const cleanBlurb = typeof blurb === 'string' ? blurb.trim().replace(/\s+/g, ' ') : '';
  const cleanRole = typeof defaultRole === 'string' && MEAL_ROLES.has(defaultRole) ? defaultRole : 'main';
  if (!TAXONOMY_KINDS.has(kind) || cleanLabel.length < 2 || cleanLabel.length > 40 || cleanBlurb.length > 60) {
    fail(400, 'Enter a valid category name (2-40 chars) and optional short blurb (max 60 chars).');
  }
  const activeMenuCats = await getActiveTaxonomySet('menu_category');
  let cleanDefaultCategory = typeof defaultCategory === 'string' ? defaultCategory.trim() : '';
  if (kind === 'menu_category' || kind === 'product_type') {
    cleanDefaultCategory = cleanLabel;
  } else if (!cleanDefaultCategory || !activeMenuCats.has(cleanDefaultCategory)) {
    cleanDefaultCategory = [...activeMenuCats][0] ?? 'Sandwiches';
  }
  const slug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || `cat-${Date.now().toString(36)}`;
  const key = (kind === 'menu_category' || kind === 'product_type') ? cleanLabel : slug;

  const { rows: [existing] } = await db.query(
    `SELECT id, deleted_at FROM menu_categories
     WHERE kind = $1 AND (LOWER(key) = LOWER($2) OR LOWER(slug) = LOWER($3) OR LOWER(label) = LOWER($4))`,
    [kind, key, slug, cleanLabel]
  );
  if (existing) {
    if (existing.deleted_at) {
      fail(409, `"${cleanLabel}" is currently in Archived — restore it below instead.`);
    }
    fail(409, `"${cleanLabel}" already exists.`);
  }

  const { rows: [created] } = await db.query(
    `INSERT INTO menu_categories (kind, key, label, slug, blurb, default_role, default_category, sort_order, active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE((SELECT MAX(sort_order) FROM menu_categories WHERE kind = $1), 0) + 1, true)
     RETURNING id, kind, key, label, slug, blurb, default_role, default_category, sort_order, active`,
    [kind, key, cleanLabel, slug, cleanBlurb, cleanRole, cleanDefaultCategory]
  );
  return created;
}

async function updateTaxonomyEntry(id, body) {
  const { label, blurb = '', defaultRole = 'main', defaultCategory, active = true } = body ?? {};
  const cleanLabel = typeof label === 'string' ? label.trim().replace(/\s+/g, ' ') : '';
  const cleanBlurb = typeof blurb === 'string' ? blurb.trim().replace(/\s+/g, ' ') : '';
  const cleanRole = typeof defaultRole === 'string' && MEAL_ROLES.has(defaultRole) ? defaultRole : 'main';
  if (cleanLabel.length < 2 || cleanLabel.length > 40 || cleanBlurb.length > 60 || typeof active !== 'boolean') {
    fail(400, 'Enter valid category details (2-40 char label).');
  }

  const activeMenuCats = await getActiveTaxonomySet('menu_category');
  await transaction(async client => {
    const { rows: [current] } = await client.query(
      'SELECT * FROM menu_categories WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [id]
    );
    if (!current) fail(404, 'Category not found.');
    const nextSlug = cleanLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || current.slug;
    const dupCheck = await client.query(
      `SELECT id FROM menu_categories
       WHERE kind = $1 AND id <> $2 AND (LOWER(label) = LOWER($3) OR (kind IN ('menu_category', 'product_type') AND LOWER(key) = LOWER($3)))`,
      [current.kind, id, cleanLabel]
    );
    if (dupCheck.rowCount > 0) fail(409, `Another entry already uses "${cleanLabel}".`);

    let cleanDefaultCat = typeof defaultCategory === 'string' ? defaultCategory.trim() : current.default_category;
    if (current.kind === 'menu_category') {
      cleanDefaultCat = cleanLabel;
      if (cleanLabel !== current.key) {
        await client.query('UPDATE menu_variants SET category = $2 WHERE category = $1', [current.key, cleanLabel]);
        await client.query(
          "UPDATE menu_categories SET default_category = $2 WHERE kind = 'craft_base' AND default_category = $1",
          [current.key, cleanLabel]
        );
      }
      await client.query(
        `UPDATE menu_categories
         SET key = $2, label = $2, slug = $3, blurb = $4, default_role = $5, default_category = $2, active = $6
         WHERE id = $1`,
        [id, cleanLabel, nextSlug, cleanBlurb, cleanRole, active]
      );
    } else if (current.kind === 'product_type') {
      if (cleanLabel !== current.key) {
        await client.query(
          'UPDATE inventory_items SET product_type = $2 WHERE product_type = $1 AND variant_id IS NULL',
          [current.key, cleanLabel]
        );
      }
      await client.query(
        `UPDATE menu_categories
         SET key = $2, label = $2, slug = $3, blurb = $4, default_role = $5, default_category = $2, active = $6
         WHERE id = $1`,
        [id, cleanLabel, nextSlug, cleanBlurb, cleanRole, active]
      );
    } else {
      if (!cleanDefaultCat || !activeMenuCats.has(cleanDefaultCat)) {
        cleanDefaultCat = current.default_category;
      }
      await client.query(
        `UPDATE menu_categories
         SET label = $2, blurb = $3, default_role = $4, default_category = $5, active = $6
         WHERE id = $1`,
        [id, cleanLabel, cleanBlurb, cleanRole, cleanDefaultCat, active]
      );
    }
  });
}

async function deleteTaxonomyEntry(id) {
  await transaction(async client => {
    const { rows: [current] } = await client.query(
      'SELECT * FROM menu_categories WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [id]
    );
    if (!current) fail(404, 'Category not found.');
    const { rows: [remain] } = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM menu_categories WHERE kind = $1 AND deleted_at IS NULL AND id <> $2',
      [current.kind, id]
    );
    if (Number(remain?.cnt ?? 0) < 1) {
      fail(409, 'Keep at least one active category in this section.');
    }
    if (current.kind === 'menu_category') {
      const { rows: [used] } = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM menu_variants WHERE category = $1 AND deleted_at IS NULL',
        [current.key]
      );
      if (Number(used?.cnt ?? 0) > 0) {
        fail(409, `Move or delete the ${used.cnt} active dish(es) in "${current.label}" before removing this category.`);
      }
    } else if (current.kind === 'craft_base') {
      const { rows: [usedVariants] } = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM menu_variants WHERE craft_base = $1 AND deleted_at IS NULL',
        [current.key]
      );
      const { rows: [usedAddons] } = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM menu_addons WHERE $1 = ANY(craft_bases) AND deleted_at IS NULL',
        [current.key]
      );
      const vCnt = Number(usedVariants?.cnt ?? 0);
      const aCnt = Number(usedAddons?.cnt ?? 0);
      if (vCnt > 0 || aCnt > 0) {
        fail(409, `Remove or reassign the ${vCnt} active Craft base(s) and ${aCnt} ingredient(s) in "${current.label}" before removing this style.`);
      }
    } else if (current.kind === 'addon_section') {
      const { rows: [used] } = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM menu_addons WHERE section = $1 AND deleted_at IS NULL',
        [current.key]
      );
      if (Number(used?.cnt ?? 0) > 0) {
        fail(409, `Move or delete the ${used.cnt} active ingredient(s) in "${current.label}" before removing this section.`);
      }
    } else if (current.kind === 'product_type') {
      const { rows: [used] } = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM inventory_items WHERE product_type = $1 AND variant_id IS NULL AND deleted_at IS NULL',
        [current.key]
      );
      if (Number(used?.cnt ?? 0) > 0) {
        fail(409, `Move or delete the ${used.cnt} product(s) in "${current.label}" before removing this product type.`);
      }
    }
    await client.query('UPDATE menu_categories SET active = false, deleted_at = now() WHERE id = $1', [id]);
  });
}

app.post('/api/admin/categories', requireRole('admin'), async (req, res) => {
  const created = await createTaxonomyEntry(req.body);
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('administration');
  emitStaff('cashier');
  res.status(201).json(created);
});

app.patch('/api/admin/categories/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid category id.');
  await updateTaxonomyEntry(Number(req.params.id), req.body);
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('administration');
  emitStaff('cashier');
  res.sendStatus(204);
});

async function moveTaxonomyEntry(id, direction) {
  if (direction !== 'up' && direction !== 'down') fail(400, 'Direction must be up or down.');
  await transaction(async client => {
    const { rows: [current] } = await client.query(
      'SELECT id, kind, sort_order FROM menu_categories WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [id]
    );
    if (!current) fail(404, 'Category not found.');
    const { rows: siblings } = await client.query(
      'SELECT id, sort_order FROM menu_categories WHERE kind = $1 AND deleted_at IS NULL ORDER BY sort_order, id FOR UPDATE',
      [current.kind]
    );
    const idx = siblings.findIndex(r => Number(r.id) === Number(current.id));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;
    const other = siblings[swapIdx];
    await client.query('UPDATE menu_categories SET sort_order = $2 WHERE id = $1', [current.id, other.sort_order]);
    await client.query('UPDATE menu_categories SET sort_order = $2 WHERE id = $1', [other.id, current.sort_order]);
  });
}

app.post('/api/admin/categories/:id/move', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid category id.');
  await moveTaxonomyEntry(Number(req.params.id), req.body?.direction);
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('administration');
  emitStaff('cashier');
  res.sendStatus(204);
});

app.delete('/api/admin/categories/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid category id.');
  await deleteTaxonomyEntry(Number(req.params.id));
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('administration');
  emitStaff('cashier');
  res.sendStatus(204);
});

app.post('/api/admin/categories/:id/restore', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid category id.');
  const { rowCount } = await db.query(
    'UPDATE menu_categories SET deleted_at = NULL, active = true WHERE id = $1 AND deleted_at IS NOT NULL',
    [Number(req.params.id)]
  );
  if (!rowCount) fail(404, 'Archived category not found.');
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('administration');
  emitStaff('cashier');
  res.sendStatus(204);
});

app.post('/api/admin/menu/bulk-price', requireRole('admin'), async (req, res) => {
  const { scope = 'main', category, craftBase, mode, value } = req.body ?? {};
  if (!['main', 'craft'].includes(scope) || !['percent', 'fixed_minor'].includes(mode)) {
    fail(400, 'Choose a valid scope (main/craft) and mode (percent/fixed_minor).');
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) {
    fail(400, 'Enter a non-zero price adjustment.');
  }
  if (mode === 'percent' && (num < -50 || num > 200)) {
    fail(400, 'Percentage change must be between -50% and +200%.');
  }
  if (mode === 'fixed_minor' && (num < -500_000 || num > 500_000)) {
    fail(400, 'Fixed adjustment must be between -5,000 TRY and +5,000 TRY.');
  }

  const conditions = ['deleted_at IS NULL'];
  const params = [];
  if (scope === 'main') {
    conditions.push('craft_base IS NULL');
    if (typeof category === 'string' && category.trim() && category !== 'all') {
      params.push(category.trim());
      conditions.push(`category = $${params.length}`);
    }
  } else {
    conditions.push('craft_base IS NOT NULL');
    if (typeof craftBase === 'string' && craftBase.trim() && craftBase !== 'all') {
      params.push(craftBase.trim());
      conditions.push(`craft_base = $${params.length}`);
    }
  }

  const { rows: targets } = await db.query(
    `SELECT id, price FROM menu_variants WHERE ${conditions.join(' AND ')}`,
    params
  );
  if (targets.length === 0) {
    return res.json({ updatedCount: 0 });
  }

  await transaction(async client => {
    for (const row of targets) {
      const nextPrice = mode === 'percent'
        ? Math.max(0, Math.round(Number(row.price) * (1 + num / 100)))
        : Math.max(0, Math.round(Number(row.price) + num));
      const nextCost = Math.round(nextPrice * 0.34);
      await client.query(
        'UPDATE menu_variants SET price = $2, unit_cost_minor = $3 WHERE id = $1',
        [row.id, nextPrice, nextCost]
      );
    }
  });

  emitMenuChanged();
  emitStaff('admin');
  emitStaff('administration');
  emitStaff('cashier');
  res.json({ updatedCount: targets.length });
});

app.post('/api/admin/menu', requireRole('admin'), async (req, res) => {
  const {
    itemKey, category, name, description, size, price,
    calories, proteinG, fiberG, minutes, capacity, stock, mealRole, craftBase, imageUrl, pinToTopDishes,
    dietaryTags, nameTr, descriptionTr
  } = req.body ?? {};
  const cleanDietaryTags = sanitizeDietaryTags(dietaryTags);
  const cleanNameTr = typeof nameTr === 'string' ? nameTr.trim().slice(0, 80) : '';
  const cleanDescTr = typeof descriptionTr === 'string' ? descriptionTr.trim().slice(0, 240) : '';
  const cleanCraftBase = typeof craftBase === 'string' && craftBase.trim() ? craftBase.trim() : null;
  const [validCategories, validCraftBases] = await Promise.all([
    getActiveTaxonomySet('menu_category'),
    getActiveTaxonomySet('craft_base')
  ]);
  if (
    !validCategories.has(category) || !MEAL_ROLES.has(mealRole)
    || (cleanCraftBase && !validCraftBases.has(cleanCraftBase))
    || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80
    || typeof size !== 'string' || !size.trim() || size.trim().length > 30
    || (description != null && String(description).trim().length > 240)
    || !Number.isInteger(price) || price < 0 || price > 10_000_000
    || !Number.isInteger(calories) || calories < 0 || calories > 10_000
    || !Number.isInteger(proteinG) || proteinG < 0 || proteinG > 500
    || !Number.isInteger(fiberG) || fiberG < 0 || fiberG > 200
    || !Number.isInteger(minutes) || minutes < 1 || minutes > 180
    || !Number.isInteger(capacity) || capacity < 1 || capacity > 100
    || !Number.isInteger(stock) || stock < 0 || stock > 10_000
  ) {
    fail(400, 'Enter valid menu item (2-80 chars), size (1-30 chars), nutrition, and prep settings (1-180 min).');
  }
  if (imageUrl !== undefined && !isValidImageUrl(imageUrl)) {
    fail(400, 'Image must be a valid /path, https:// URL, or uploaded JPG/PNG/WebP image (max ~600 KB).');
  }
  const cleanName = name.trim().replace(/\s+/g, ' ');
  const cleanSize = size.trim().replace(/\s+/g, ' ');
  const { rows: [dupMenu] } = await db.query(
    `SELECT id, deleted_at FROM menu_variants
     WHERE LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1)
       AND LOWER(REGEXP_REPLACE(TRIM(size), '\\s+', ' ', 'g')) = LOWER($2)
       AND COALESCE(craft_base, '') = COALESCE($3, '')
     LIMIT 1`,
    [cleanName, cleanSize, cleanCraftBase]
  );
  if (dupMenu) {
    fail(
      409,
      dupMenu.deleted_at
        ? `"${cleanName}" (${cleanSize}) is currently in Archived — restore it instead.`
        : `"${cleanName}" (${cleanSize}) already exists.`
    );
  }

  const slugKey = (typeof itemKey === 'string' && itemKey.trim())
    ? itemKey.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-')
    : cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const createdVariant = await transaction(async client => {
    const { rows: [variant] } = await client.query(
      `INSERT INTO menu_variants(item_key, category, name, description, size, price, calories, protein_g, fiber_g, minutes, capacity, stock, meal_role, craft_base, sort_order, dietary_tags, name_tr, description_tr)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, COALESCE((SELECT MAX(sort_order) FROM menu_variants), 0) + 1, $15, $16, $17)
       RETURNING *`,
      [slugKey, category, cleanName, String(description ?? '').trim(), cleanSize, price, calories, proteinG, fiberG, minutes, capacity, stock, mealRole, cleanCraftBase, cleanDietaryTags, cleanNameTr, cleanDescTr]
    );
    const { rows: [inv] } = await client.query(
      `INSERT INTO inventory_items(name, sku, unit, storage_quantity, reorder_level, variant_id)
       VALUES ($1, $2, 'portions', 40, 10, $3)
       RETURNING id`,
      [`${variant.name} (${variant.size})`, `SKU-${String(variant.id).padStart(3, '0')}`, variant.id]
    );
    await client.query(
      `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by)
       VALUES ($1, $2, 'restock', 40, $3, 'New menu variant added', $4)`,
      [inv.id, variant.id, stock, req.staff.username]
    );
    return variant;
  });

  if (typeof imageUrl === 'string' && imageUrl.trim() && createdVariant) {
    await setItemImageOverride(createdVariant.item_key, createdVariant.id, imageUrl.trim());
  }
  if (pinToTopDishes === true && createdVariant) {
    await pinDishInTopDishes(createdVariant.item_key, true);
  }

  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('administration');
  emitStaff('cashier');
  res.status(201).json({ ok: true });
});

app.patch('/api/admin/menu/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid menu item id.');
  const {
    category, name, description, size, price,
    calories, proteinG, fiberG, minutes, capacity, active, mealRole, craftBase, imageUrl, pinToTopDishes,
    dietaryTags, nameTr, descriptionTr
  } = req.body ?? {};
  const hasDietary = dietaryTags !== undefined;
  const cleanDietaryTags = sanitizeDietaryTags(dietaryTags);
  const hasNameTr = nameTr !== undefined;
  const cleanNameTr = typeof nameTr === 'string' ? nameTr.trim().slice(0, 80) : '';
  const hasDescTr = descriptionTr !== undefined;
  const cleanDescTr = typeof descriptionTr === 'string' ? descriptionTr.trim().slice(0, 240) : '';
  const cleanCraftBase = typeof craftBase === 'string' && craftBase.trim() ? craftBase.trim() : null;
  const [validCategories, validCraftBases] = await Promise.all([
    getActiveTaxonomySet('menu_category'),
    getActiveTaxonomySet('craft_base')
  ]);
  if (
    !validCategories.has(category) || !MEAL_ROLES.has(mealRole)
    || (cleanCraftBase && !validCraftBases.has(cleanCraftBase))
    || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80
    || typeof size !== 'string' || !size.trim() || size.trim().length > 30
    || (description != null && String(description).trim().length > 240)
    || !Number.isInteger(price) || price < 0 || price > 10_000_000
    || !Number.isInteger(calories) || calories < 0 || calories > 10_000
    || !Number.isInteger(proteinG) || proteinG < 0 || proteinG > 500
    || !Number.isInteger(fiberG) || fiberG < 0 || fiberG > 200
    || !Number.isInteger(minutes) || minutes < 1 || minutes > 180
    || !Number.isInteger(capacity) || capacity < 1 || capacity > 100
    || typeof active !== 'boolean'
  ) {
    fail(400, 'Invalid menu update values.');
  }

  const cleanName = name.trim().replace(/\s+/g, ' ');
  const cleanSize = size.trim().replace(/\s+/g, ' ');
  const { rows: [dupMenu] } = await db.query(
    `SELECT id, deleted_at FROM menu_variants
     WHERE id <> $4
       AND LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1)
       AND LOWER(REGEXP_REPLACE(TRIM(size), '\\s+', ' ', 'g')) = LOWER($2)
       AND COALESCE(craft_base, '') = COALESCE($3, (SELECT COALESCE(craft_base, '') FROM menu_variants WHERE id = $4))
     LIMIT 1`,
    [cleanName, cleanSize, cleanCraftBase, Number(req.params.id)]
  );
  if (dupMenu) {
    fail(
      409,
      dupMenu.deleted_at
        ? `Another item "${cleanName}" (${cleanSize}) exists in Archived.`
        : `Another menu item named "${cleanName}" (${cleanSize}) already exists.`
    );
  }

  const { rows: [updated] } = await db.query(
    `UPDATE menu_variants
     SET category = $2, name = $3, description = $4, size = $5, price = $6,
         calories = $7, protein_g = $8, fiber_g = $9, minutes = $10, capacity = $11,
         active = $12, meal_role = $13, craft_base = COALESCE($14, craft_base),
         dietary_tags = CASE WHEN $15 THEN $16::text[] ELSE dietary_tags END,
         name_tr = CASE WHEN $17 THEN $18 ELSE name_tr END,
         description_tr = CASE WHEN $19 THEN $20 ELSE description_tr END
     WHERE id = $1
     RETURNING id, item_key`,
    [
      Number(req.params.id), category, cleanName, String(description ?? '').trim(), cleanSize, price,
      calories, proteinG, fiberG, minutes, capacity, active, mealRole, cleanCraftBase,
      hasDietary, cleanDietaryTags, hasNameTr, cleanNameTr, hasDescTr, cleanDescTr
    ]
  );
  if (!updated) fail(404, 'Menu item not found.');

  if (typeof imageUrl === 'string') {
    await setItemImageOverride(updated.item_key, updated.id, imageUrl);
  }
  if (typeof pinToTopDishes === 'boolean') {
    await pinDishInTopDishes(updated.item_key, pinToTopDishes);
  }

  // Recompute duration estimate on unstarted waiting kitchen tickets containing this variant.
  await db.query(
    `UPDATE orders o
     SET estimate_minutes = GREATEST(1, COALESCE((
       SELECT SUM(CEIL(q.total_qty::numeric / GREATEST(mv.capacity, 1)) * mv.minutes)::int
       FROM (
         SELECT oi.variant_id, SUM(oi.quantity)::int AS total_qty
         FROM order_items oi
         WHERE oi.order_id = o.id AND oi.variant_id IS NOT NULL
         GROUP BY oi.variant_id
       ) q
       JOIN menu_variants mv ON mv.id = q.variant_id
     ), o.estimate_minutes))
     WHERE o.started_at IS NULL AND o.ready_at IS NULL
       AND EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.variant_id = $1)`,
    [updated.id]
  );

  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('administration');
  emitStaff('cashier');
  res.sendStatus(204);
});

app.post('/api/admin/menu/:id/move', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid menu item id.');
  const { direction } = req.body ?? {};
  if (direction !== 'up' && direction !== 'down') fail(400, 'Direction must be up or down.');

  await transaction(async client => {
    const { rows: [current] } = await client.query(
      'SELECT id, category, meal_role, craft_base, sort_order FROM menu_variants WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [Number(req.params.id)]
    );
    if (!current) fail(404, 'Menu item not found.');
    const siblingsRes = current.craft_base
      ? await client.query(
          'SELECT id, sort_order FROM menu_variants WHERE deleted_at IS NULL AND craft_base = $1 ORDER BY sort_order, id FOR UPDATE',
          [current.craft_base]
        )
      : await client.query(
          'SELECT id, sort_order FROM menu_variants WHERE deleted_at IS NULL AND craft_base IS NULL AND category = $1 AND meal_role = $2 ORDER BY sort_order, id FOR UPDATE',
          [current.category, current.meal_role]
        );
    const siblings = siblingsRes.rows;
    const idx = siblings.findIndex(r => Number(r.id) === Number(current.id));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;
    const other = siblings[swapIdx];
    await client.query('UPDATE menu_variants SET sort_order = $2 WHERE id = $1', [current.id, other.sort_order]);
    await client.query('UPDATE menu_variants SET sort_order = $2 WHERE id = $1', [other.id, current.sort_order]);
  });

  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('cashier');
  emitStaff('administration');
  res.sendStatus(204);
});

app.delete('/api/admin/menu/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid menu item id.');
  const deleted = await transaction(async client => {
    const { rows: [row] } = await client.query(
      'SELECT id, item_key, deleted_at FROM menu_variants WHERE id = $1 FOR UPDATE',
      [Number(req.params.id)]
    );
    if (!row) fail(404, 'Menu item not found.');
    if (row.deleted_at) fail(409, 'Menu item is already deleted.');
    await client.query('UPDATE menu_variants SET active = false, deleted_at = now() WHERE id = $1', [row.id]);
    const { rows: [remain] } = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM menu_variants WHERE item_key = $1 AND deleted_at IS NULL AND active = true',
      [row.item_key]
    );
    return { itemKey: row.item_key, hasActiveSibling: Number(remain?.cnt ?? 0) > 0 };
  });
  if (!deleted.hasActiveSibling) {
    await pinDishInTopDishes(deleted.itemKey, false);
  }
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('cashier');
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/admin/menu/:id/restore', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid menu item id.');
  const { rowCount } = await db.query(
    'UPDATE menu_variants SET deleted_at = NULL, active = true WHERE id = $1 AND deleted_at IS NOT NULL',
    [Number(req.params.id)]
  );
  if (!rowCount) fail(404, 'Archived menu item not found.');
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('cashier');
  emitStaff('administration');
  res.sendStatus(204);
});

function parseCraftBasesInput(raw, validCraftBases) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) fail(400, 'craftBases must be a list of Craft styles.');
  const clean = [];
  for (const val of raw) {
    if (typeof val !== 'string' || !validCraftBases.has(val)) {
      fail(400, `Invalid Craft base style: ${String(val)}`);
    }
    if (!clean.includes(val)) clean.push(val);
  }
  return clean;
}

app.post('/api/admin/addons', requireRole('admin'), async (req, res) => {
  const { name, section, price, calories, proteinG, fiberG, minutes = 0, craftBases } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  const [validSections, validCraftBases] = await Promise.all([
    getActiveTaxonomySet('addon_section'),
    getActiveTaxonomySet('craft_base')
  ]);
  const cleanCraftBases = parseCraftBasesInput(craftBases, validCraftBases);
  if (
    cleanName.length < 2 || cleanName.length > 60
    || !validSections.has(section)
    || !Number.isInteger(price) || price < 0 || price > 1_000_000
    || !Number.isInteger(calories) || calories < 0 || calories > 5_000
    || !Number.isInteger(proteinG) || proteinG < 0 || proteinG > 300
    || !Number.isInteger(fiberG) || fiberG < 0 || fiberG > 100
    || !Number.isInteger(minutes) || minutes < 0 || minutes > 60
  ) {
    fail(400, 'Enter valid ingredient name (2-60 chars), section, price, nutrition, and duration (0-60 min).');
  }
  const { rows: [dupAddon] } = await db.query(
    `SELECT id, deleted_at FROM menu_addons
     WHERE LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1)
     LIMIT 1`,
    [cleanName]
  );
  if (dupAddon) {
    fail(
      409,
      dupAddon.deleted_at
        ? `Ingredient "${cleanName}" is currently in Archived — restore it instead.`
        : `An ingredient named "${cleanName}" already exists.`
    );
  }
  try {
    await db.query(
      `INSERT INTO menu_addons (name, section, price, calories, protein_g, fiber_g, minutes, craft_bases, sort_order, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text[], COALESCE((SELECT MAX(sort_order) FROM menu_addons), 0) + 1, true)`,
      [cleanName, section, price, calories, proteinG, fiberG, minutes, cleanCraftBases]
    );
  } catch (err) {
    if (err.code === '23505') fail(409, 'An ingredient with that name already exists (check Archived if previously deleted).');
    throw err;
  }
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('administration');
  res.status(201).json({ ok: true });
});

app.patch('/api/admin/addons/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid ingredient id.');
  const { name, section, price, calories, proteinG, fiberG, minutes = 0, craftBases, active } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  const [validSections, validCraftBases] = await Promise.all([
    getActiveTaxonomySet('addon_section'),
    getActiveTaxonomySet('craft_base')
  ]);
  const cleanCraftBases = craftBases !== undefined ? parseCraftBasesInput(craftBases, validCraftBases) : undefined;
  if (
    cleanName.length < 2 || cleanName.length > 60
    || !validSections.has(section)
    || !Number.isInteger(price) || price < 0 || price > 1_000_000
    || !Number.isInteger(calories) || calories < 0 || calories > 5_000
    || !Number.isInteger(proteinG) || proteinG < 0 || proteinG > 300
    || !Number.isInteger(fiberG) || fiberG < 0 || fiberG > 100
    || !Number.isInteger(minutes) || minutes < 0 || minutes > 60
    || typeof active !== 'boolean'
  ) {
    fail(400, 'Invalid ingredient update values.');
  }
  const { rows: [dupAddon] } = await db.query(
    `SELECT id, deleted_at FROM menu_addons
     WHERE id <> $2 AND LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1)
     LIMIT 1`,
    [cleanName, Number(req.params.id)]
  );
  if (dupAddon) {
    fail(
      409,
      dupAddon.deleted_at
        ? `Another ingredient "${cleanName}" exists in Archived.`
        : `Another ingredient already uses the name "${cleanName}".`
    );
  }
  try {
    const { rowCount } = await db.query(
      `UPDATE menu_addons
       SET name = $2, section = $3, price = $4, calories = $5, protein_g = $6, fiber_g = $7,
           minutes = $8, active = $9, craft_bases = COALESCE($10::text[], craft_bases)
       WHERE id = $1 AND deleted_at IS NULL`,
      [Number(req.params.id), cleanName, section, price, calories, proteinG, fiberG, minutes, active, cleanCraftBases ?? null]
    );
    if (!rowCount) fail(404, 'Ingredient not found.');
  } catch (err) {
    if (err.code === '23505') fail(409, 'Another ingredient already uses that name.');
    throw err;
  }
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/admin/addons/:id/move', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid ingredient id.');
  const { direction } = req.body ?? {};
  if (direction !== 'up' && direction !== 'down') fail(400, 'Direction must be up or down.');

  await transaction(async client => {
    const { rows: [current] } = await client.query(
      'SELECT id, section, sort_order FROM menu_addons WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [Number(req.params.id)]
    );
    if (!current) fail(404, 'Ingredient not found.');
    const { rows: siblings } = await client.query(
      'SELECT id, sort_order FROM menu_addons WHERE deleted_at IS NULL AND section = $1 ORDER BY sort_order, id FOR UPDATE',
      [current.section]
    );
    const idx = siblings.findIndex(r => Number(r.id) === Number(current.id));
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= siblings.length) return;
    const other = siblings[swapIdx];
    await client.query('UPDATE menu_addons SET sort_order = $2 WHERE id = $1', [current.id, other.sort_order]);
    await client.query('UPDATE menu_addons SET sort_order = $2 WHERE id = $1', [other.id, current.sort_order]);
  });

  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('administration');
  res.sendStatus(204);
});

app.delete('/api/admin/addons/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid ingredient id.');
  const { rowCount } = await db.query(
    'UPDATE menu_addons SET active = false, deleted_at = now() WHERE id = $1 AND deleted_at IS NULL',
    [Number(req.params.id)]
  );
  if (!rowCount) fail(404, 'Ingredient not found.');
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/admin/addons/:id/restore', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid ingredient id.');
  const { rowCount } = await db.query(
    'UPDATE menu_addons SET deleted_at = NULL, active = true WHERE id = $1 AND deleted_at IS NOT NULL',
    [Number(req.params.id)]
  );
  if (!rowCount) fail(404, 'Archived ingredient not found.');
  emitMenuChanged();
  emitStaff('admin');
  emitStaff('kitchen');
  emitStaff('administration');
  res.sendStatus(204);
});

app.put('/api/admin/top-dishes', requireRole('admin'), async (req, res) => {
  const { itemKeys } = req.body ?? {};
  if (!Array.isArray(itemKeys)) fail(400, 'Provide an ordered list of dish keys.');
  const unique = [];
  const seen = new Set();
  for (const k of itemKeys) {
    if (typeof k !== 'string' || !k.trim()) continue;
    const clean = k.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
  }
  if (unique.length < 1) {
    fail(400, 'Choose at least 1 top dish for the customer dashboard.');
  }
  const { rows } = await db.query(
    'SELECT DISTINCT item_key FROM menu_variants WHERE active = true AND item_key = ANY($1::text[])',
    [unique]
  );
  const validSet = new Set(rows.map(r => r.item_key));
  const invalid = unique.find(k => !validSet.has(k));
  if (invalid) fail(400, `Dish "${invalid}" is missing or hidden.`);

  await db.query(
    `INSERT INTO app_settings(key, value, updated_at) VALUES ('top_dishes', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(unique)]
  );
  emitMenuChanged();
  emitStaff('admin');
  res.json({ topDishKeys: unique });
});

app.post('/api/admin/top-dishes/sync-ordered', requireRole('admin'), async (_, res) => {
  const { rows } = await db.query(
    `SELECT mv.item_key, COALESCE(SUM(oi.quantity), 0)::int AS qty, MIN(mv.id) AS first_id
     FROM menu_variants mv
     LEFT JOIN order_items oi ON oi.variant_id = mv.id
     WHERE mv.active = true AND mv.deleted_at IS NULL AND mv.craft_base IS NULL
     GROUP BY mv.item_key
     ORDER BY qty DESC, first_id ASC
     LIMIT 10`
  );
  const topDishKeys = rows.map(r => r.item_key);
  if (topDishKeys.length < 1) fail(400, 'No active dishes available.');
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at) VALUES ('top_dishes', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(topDishKeys)]
  );
  emitMenuChanged();
  emitStaff('admin');
  res.json({ topDishKeys });
});

app.put('/api/admin/images', requireRole('admin'), async (req, res) => {
  const body = req.body ?? {};
  const { rows: [existingRow] } = await db.query("SELECT value FROM app_settings WHERE key = 'menu_images'");
  const existing = existingRow?.value && typeof existingRow.value === 'object' ? existingRow.value : {};
  const next = {
    categories: {},
    items: body.items === undefined ? { ...(existing.items ?? {}) } : {}
  };
  if (body.hero !== undefined) {
    if (!isValidImageUrl(body.hero)) fail(400, 'Invalid hero image URL.');
    if (body.hero.trim()) next.hero = body.hero.trim();
  } else if (existing.hero) {
    next.hero = existing.hero;
  }
  if (body.defaultItem !== undefined) {
    if (!isValidImageUrl(body.defaultItem)) fail(400, 'Invalid default image URL.');
    if (body.defaultItem.trim()) next.defaultItem = body.defaultItem.trim();
  } else if (existing.defaultItem) {
    next.defaultItem = existing.defaultItem;
  }
  if (body.categories && typeof body.categories === 'object') {
    const validCategories = await getActiveTaxonomySet('menu_category');
    for (const [cat, url] of Object.entries(body.categories)) {
      if (!validCategories.has(cat)) continue;
      if (!isValidImageUrl(url)) fail(400, `Invalid image for category ${cat}.`);
      if (url.trim()) next.categories[cat] = url.trim();
    }
  } else if (existing.categories && typeof existing.categories === 'object') {
    next.categories = { ...existing.categories };
  }
  if (body.items && typeof body.items === 'object') {
    for (const [key, url] of Object.entries(body.items)) {
      if (!key || key.length > 80) continue;
      if (!isValidImageUrl(url)) fail(400, `Invalid image for item ${key}.`);
      if (url.trim()) next.items[key] = url.trim();
    }
  }

  await db.query(
    `INSERT INTO app_settings(key, value, updated_at) VALUES ('menu_images', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(next)]
  );
  const config = await getCustomerConfig();
  emitMenuChanged();
  emitStaff('admin');
  res.json({ images: config.images });
});

app.post('/api/admin/tables', requireRole('admin'), async (req, res) => {
  const { label, qrSlug } = req.body ?? {};
  const cleanLabel = typeof label === 'string' ? label.trim().replace(/\s+/g, ' ') : '';
  const cleanSlug = typeof qrSlug === 'string' ? qrSlug.trim().toLowerCase() : '';
  if (
    cleanLabel.length < 2 || cleanLabel.length > 40
    || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)
    || cleanSlug.length < 3 || cleanSlug.length > 30
  ) {
    fail(400, 'Provide a table label (2-40 chars) and lowercase QR slug (3-30 chars, e.g. table-04).');
  }
  if (RESERVED_TABLE_SLUGS.has(cleanSlug)) {
    fail(400, 'That QR slug is reserved for system routes.');
  }
  const { rowCount: dupTable } = await db.query(
    `SELECT 1 FROM dining_tables
     WHERE LOWER(REGEXP_REPLACE(TRIM(label), '\\s+', ' ', 'g')) = LOWER($1)
        OR LOWER(qr_slug) = LOWER($2)
     LIMIT 1`,
    [cleanLabel, cleanSlug]
  );
  if (dupTable) {
    fail(409, 'A table with that label or QR slug already exists.');
  }
  try {
    await transaction(async client => {
      const { rows: [t] } = await client.query(
        'INSERT INTO dining_tables(label, qr_slug, current_qr_token) VALUES ($1, $2, $2) RETURNING id',
        [cleanLabel, cleanSlug]
      );
      await client.query('INSERT INTO table_qr_tokens(token, table_id) VALUES ($1, $2)', [cleanSlug, t.id]);
    });
  } catch (err) {
    if (err.code === '23505') fail(409, 'Table label or QR slug already exists.');
    throw err;
  }
  emitStaff('admin');
  emitStaff('cashier');
  emitStaff('administration');
  res.status(201).json({ ok: true });
});

app.post('/api/admin/tables/:id/rotate-qr', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid table id.');
  const rotated = await transaction(async client => {
    const { rows: [table] } = await client.query(
      'SELECT id, qr_slug, current_qr_token FROM dining_tables WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (!table) fail(404, 'Table not found.');
    const { rowCount: openSession } = await client.query(
      'SELECT 1 FROM dining_sessions WHERE table_id = $1 AND closed_at IS NULL LIMIT 1',
      [table.id]
    );
    if (openSession) fail(409, 'Close the active dining session before rotating this table QR.');
    const nextToken = generateQrToken(table.qr_slug);
    await client.query('UPDATE table_qr_tokens SET expired_at = now() WHERE token = $1 AND expired_at IS NULL', [table.current_qr_token]);
    await client.query('INSERT INTO table_qr_tokens(token, table_id) VALUES ($1, $2)', [nextToken, table.id]);
    await client.query(
      'UPDATE dining_tables SET current_qr_token = $2, qr_rotated_at = now() WHERE id = $1',
      [table.id, nextToken]
    );
    return { oldToken: table.current_qr_token, nextToken, slug: table.qr_slug };
  });
  emitQrExpired(rotated.oldToken);
  emitIpad(rotated.slug);
  emitStaff('admin');
  emitStaff('cashier');
  res.json({ currentQrToken: rotated.nextToken });
});

app.patch('/api/admin/tables/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid table id.');
  const { active, label } = req.body ?? {};
  const cleanLabel = typeof label === 'string' ? label.trim() : '';
  if (typeof active !== 'boolean' || cleanLabel.length < 2 || cleanLabel.length > 40) {
    fail(400, 'Invalid table update (label must be 2-40 characters).');
  }
  const updated = await transaction(async client => {
    const { rows: [table] } = await client.query(
      'SELECT id, qr_slug, current_qr_token FROM dining_tables WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (!table) fail(404, 'Table not found.');
    if (!active) {
      const { rowCount: openSession } = await client.query(
        'SELECT 1 FROM dining_sessions WHERE table_id = $1 AND closed_at IS NULL LIMIT 1',
        [table.id]
      );
      if (openSession) fail(409, 'Close the active dining session before disabling this table.');
    }
    await client.query(
      'UPDATE dining_tables SET label = $2, active = $3 WHERE id = $1',
      [table.id, cleanLabel, active]
    );
    return { qrSlug: table.qr_slug, qrToken: table.current_qr_token };
  });
  emitIpad(updated.qrSlug);
  emitTable(updated.qrToken);
  emitStaff('admin');
  emitStaff('cashier');
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/admin/staff', requireRole('admin'), async (req, res) => {
  const { name, username, role, passcode } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
  if (
    cleanName.length < 2 || cleanName.length > 60
    || !/^[\p{L}\p{M}][\p{L}\p{M} .'-]{1,59}$/u.test(cleanName)
  ) {
    fail(400, 'Full name must be 2-60 letters (spaces, dots, hyphens, and apostrophes allowed).');
  }
  if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(cleanUsername)) {
    fail(400, 'Username must be 3-30 chars, start with a letter or number, and use only letters, digits, ., _, or -.');
  }
  if (RESERVED_USERNAMES.has(cleanUsername)) {
    fail(400, 'That username is reserved and cannot be used.');
  }
  if (!STAFF_ROLES.has(role)) {
    fail(400, 'Select a valid staff role.');
  }
  assertValidPasscode(passcode, cleanUsername);

  const { rows: dupRows } = await db.query(
    `SELECT name, username, deleted_at
     FROM staff_accounts
     WHERE LOWER(username) = LOWER($1)
        OR LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($2)
     LIMIT 1`,
    [cleanUsername, cleanName]
  );
  if (dupRows.length > 0) {
    const dup = dupRows[0];
    const sameUser = String(dup.username).toLowerCase() === cleanUsername;
    const sameName = String(dup.name).trim().replace(/\s+/g, ' ').toLowerCase() === cleanName.toLowerCase();
    const archivedNote = dup.deleted_at ? ' (in archived accounts — restore it instead)' : '';
    if (sameUser && sameName) {
      fail(409, `A staff account with the same full name and username already exists${archivedNote}.`);
    }
    if (sameUser) {
      fail(409, `Username "${cleanUsername}" is already used${archivedNote}.`);
    }
    fail(409, `A staff account named "${cleanName}" already exists${archivedNote}.`);
  }

  try {
    const profile = defaultStaffProfileForRole(role);
    const cleanDept = typeof req.body?.department === 'string' && STAFF_DEPARTMENTS.has(req.body.department)
      ? req.body.department
      : profile.department;
    const cleanTitle = typeof req.body?.jobTitle === 'string' && req.body.jobTitle.trim()
      ? req.body.jobTitle.trim().slice(0, 60)
      : profile.jobTitle;
    const cleanPayType = typeof req.body?.payType === 'string' && PAY_TYPES.has(req.body.payType)
      ? req.body.payType
      : profile.payType;
    const cleanMonthly = Number.isInteger(req.body?.monthlySalaryMinor) && req.body.monthlySalaryMinor >= 0 && req.body.monthlySalaryMinor <= 1_000_000_000
      ? req.body.monthlySalaryMinor
      : 0;
    const cleanHourly = Number.isInteger(req.body?.hourlyRateMinor) && req.body.hourlyRateMinor >= 0 && req.body.hourlyRateMinor <= 100_000_000
      ? req.body.hourlyRateMinor
      : 0;
    const cleanBonus = Number.isInteger(req.body?.bonusMinor) && req.body.bonusMinor >= 0 && req.body.bonusMinor <= 1_000_000_000
      ? req.body.bonusMinor
      : 0;
    await db.query(
      `INSERT INTO staff_accounts(name, username, role, passcode_hash, department, job_title, pay_type, monthly_salary_minor, hourly_rate_minor, bonus_minor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [cleanName, cleanUsername, role, hashPasscode(passcode), cleanDept, cleanTitle, cleanPayType, cleanMonthly, cleanHourly, cleanBonus]
    );
  } catch (err) {
    if (err.code === '23505') fail(409, 'Username already exists (including archived accounts kept in the database).');
    throw err;
  }
  emitStaff('admin');
  emitStaff('administration');
  res.status(201).json({ ok: true });
});

app.patch('/api/admin/staff/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid staff id.');
  const { role, active, passcode } = req.body ?? {};
  if (!STAFF_ROLES.has(role) || typeof active !== 'boolean') {
    fail(400, 'Invalid role or active state.');
  }
  await transaction(async client => {
    const { rows: [target] } = await client.query('SELECT id, username, role, active, deleted_at FROM staff_accounts WHERE id = $1 FOR UPDATE', [req.params.id]);
    if (!target) fail(404, 'Staff account not found.');
    if (target.deleted_at) fail(409, 'This account is archived in the database. Restore it before editing.');
    if (Number(target.id) === Number(req.staff.id)) {
      if (!active) fail(409, 'You cannot disable your own active admin account.');
      if (role !== 'admin') fail(409, 'You cannot change your own admin role while signed in.');
    }
    if (target.role === 'admin' && target.active && (!active || role !== 'admin')) {
      const { rows: [countRow] } = await client.query(
        "SELECT COUNT(*)::int AS cnt FROM staff_accounts WHERE role = 'admin' AND active = true"
      );
      if (countRow.cnt <= 1) fail(409, 'Keep at least one active admin account.');
    }
    const shouldBump = !active || role !== target.role || (typeof passcode === 'string' && passcode.length > 0);
    if (typeof passcode === 'string' && passcode.length > 0) {
      assertValidPasscode(passcode, target.username);
      await client.query(
        'UPDATE staff_accounts SET role = $2, active = $3, passcode_hash = $4, token_version = token_version + 1 WHERE id = $1',
        [req.params.id, role, active, hashPasscode(passcode)]
      );
    } else {
      await client.query(
        `UPDATE staff_accounts
         SET role = $2, active = $3, token_version = token_version + CASE WHEN $4 THEN 1 ELSE 0 END
         WHERE id = $1`,
        [req.params.id, role, active, shouldBump]
      );
    }
    if (!active) {
      await client.query(
        `UPDATE staff_attendance
         SET clock_out = now(),
             status = 'off_duty',
             notes = LEFT(CASE WHEN notes = '' THEN 'Auto clock-out: account disabled' ELSE notes || ' | Auto clock-out: account disabled' END, 140)
         WHERE staff_id = $1 AND clock_out IS NULL`,
        [req.params.id]
      );
    }
  });
  emitStaff('admin');
  emitStaff('administration');
  res.sendStatus(204);
});

app.delete('/api/admin/staff/:id', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid staff id.');
  await transaction(async client => {
    const { rows: [target] } = await client.query(
      'SELECT id, role, active, deleted_at FROM staff_accounts WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (!target) fail(404, 'Staff account not found.');
    if (target.deleted_at) fail(409, 'Staff account is already deleted.');
    if (Number(target.id) === Number(req.staff.id)) {
      fail(409, 'You cannot delete your own active admin account.');
    }
    if (target.role === 'admin' && target.active) {
      const { rows: [countRow] } = await client.query(
        "SELECT COUNT(*)::int AS cnt FROM staff_accounts WHERE role = 'admin' AND active = true AND deleted_at IS NULL"
      );
      if (countRow.cnt <= 1) fail(409, 'Keep at least one active admin account.');
    }
    // Soft delete: disables login access, revokes active tokens, and auto-closes any open shift while keeping record in DB.
    await client.query(
      'UPDATE staff_accounts SET active = false, deleted_at = now(), token_version = token_version + 1 WHERE id = $1',
      [target.id]
    );
    await client.query(
      `UPDATE staff_attendance
       SET clock_out = now(),
           status = 'off_duty',
           notes = LEFT(CASE WHEN notes = '' THEN 'Auto clock-out: account deleted' ELSE notes || ' | Auto clock-out: account deleted' END, 140)
       WHERE staff_id = $1 AND clock_out IS NULL`,
      [target.id]
    );
  });
  emitStaff('admin');
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/administration/staff/:id/revoke', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid staff id.');
  const { rowCount } = await db.query(
    'UPDATE staff_accounts SET token_version = token_version + 1 WHERE id = $1 AND deleted_at IS NULL',
    [req.params.id]
  );
  if (!rowCount) fail(404, 'Staff account not found.');
  emitStaff('administration');
  emitStaff('admin');
  res.sendStatus(204);
});

app.post('/api/admin/staff/:id/restore', requireRole('admin'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid staff id.');
  await transaction(async client => {
    const { rows: [target] } = await client.query(
      'SELECT id, deleted_at FROM staff_accounts WHERE id = $1 FOR UPDATE',
      [req.params.id]
    );
    if (!target) fail(404, 'Staff account not found.');
    if (!target.deleted_at) fail(409, 'Staff account is not deleted.');
    await client.query(
      'UPDATE staff_accounts SET deleted_at = NULL, active = true WHERE id = $1',
      [target.id]
    );
  });
  emitStaff('admin');
  emitStaff('administration');
  res.sendStatus(204);
});

/* ---------------- Administration Endpoints ---------------- */

async function loadConsumptionReport(fromIso = null, toIso = null) {
  const [consRes, revSummaryRes, logRes] = await Promise.all([
    db.query(
      `SELECT mv.id, mv.name, mv.size, mv.category, mv.stock AS kitchen_stock,
              COALESCE(SUM(x.quantity), 0)::int AS portions_ordered,
              COALESCE(SUM(x.quantity::bigint * x.unit_price_minor), 0)::bigint AS revenue_minor,
              COUNT(DISTINCT x.order_id) FILTER (WHERE x.completion_status = 'early')::int AS early_count,
              COUNT(DISTINCT x.order_id) FILTER (WHERE x.completion_status = 'on_time')::int AS on_time_count,
              COUNT(DISTINCT x.order_id) FILTER (WHERE x.completion_status = 'late')::int AS late_count,
              MAX(x.placed_at) AS last_ordered_at
       FROM menu_variants mv
       LEFT JOIN (
         SELECT oi.variant_id, oi.quantity, oi.unit_price_minor,
                o.id AS order_id, o.placed_at, o.completion_status
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         WHERE ($1::timestamptz IS NULL OR o.placed_at >= $1)
           AND ($2::timestamptz IS NULL OR o.placed_at <= $2)
       ) x ON x.variant_id = mv.id
       GROUP BY mv.id
       ORDER BY portions_ordered DESC, last_ordered_at DESC NULLS LAST, mv.id`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT
         (SELECT COUNT(*)::int FROM orders o
          WHERE ($1::timestamptz IS NULL OR o.placed_at >= $1)
            AND ($2::timestamptz IS NULL OR o.placed_at <= $2)) AS total_orders,
         COALESCE((SELECT SUM(p.amount_minor) FROM payments p
          WHERE p.status = 'completed'
            AND ($1::timestamptz IS NULL OR p.created_at >= $1)
            AND ($2::timestamptz IS NULL OR p.created_at <= $2)), 0)::bigint AS collected_minor,
         COALESCE((SELECT SUM(b.total_minor) FROM session_bill_totals b
          JOIN dining_sessions s ON s.id = b.session_id
          WHERE ($1::timestamptz IS NULL OR s.opened_at >= $1)
            AND ($2::timestamptz IS NULL OR s.opened_at <= $2)), 0)::bigint AS billed_minor`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT oi.id, o.id AS order_id, t.label AS table_label,
              o.placed_at, o.ready_at, o.completion_status,
              COALESCE(mv.category, 'Menu') AS category,
              oi.item_name, oi.portion_size, oi.quantity,
              (oi.quantity::bigint * oi.unit_price_minor)::bigint AS line_total_minor,
              oi.addons_summary
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN dining_sessions s ON s.id = o.session_id
       JOIN dining_tables t ON t.id = s.table_id
       LEFT JOIN menu_variants mv ON mv.id = oi.variant_id
       WHERE ($1::timestamptz IS NULL OR o.placed_at >= $1)
         AND ($2::timestamptz IS NULL OR o.placed_at <= $2)
       ORDER BY o.placed_at DESC, oi.id DESC
       LIMIT 150`,
      [fromIso, toIso]
    )
  ]);

  return {
    consumption: consRes.rows.map(r => ({
      ...r,
      revenue_minor: Number(r.revenue_minor),
      last_ordered_at: r.last_ordered_at ?? null
    })),
    summary: {
      totalOrders: revSummaryRes.rows[0]?.total_orders ?? 0,
      collectedMinor: Number(revSummaryRes.rows[0]?.collected_minor ?? 0),
      billedMinor: Number(revSummaryRes.rows[0]?.billed_minor ?? 0)
    },
    consumptionLog: logRes.rows.map(r => ({
      ...r,
      id: String(r.id),
      order_id: String(r.order_id),
      line_total_minor: Number(r.line_total_minor),
      ready_at: r.ready_at ?? null,
      completion_status: r.completion_status ?? null,
      addons_summary: r.addons_summary ?? ''
    }))
  };
}

app.get('/api/administration/consumption', requireRole('administration'), async (req, res) => {
  const parseTs = raw => {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const d = new Date(raw.trim());
    if (Number.isNaN(d.getTime())) fail(400, 'Invalid date/time filter.');
    return d.toISOString();
  };
  const fromIso = parseTs(req.query.from);
  const toIso = parseTs(req.query.to);
  const report = await loadConsumptionReport(fromIso, toIso);
  res.json({ ...report, from: fromIso, to: toIso });
});

async function getPnlSettings() {
  const { rows: [row] } = await db.query("SELECT value FROM app_settings WHERE key = 'pnl_settings'");
  return normalizePnlSettings(row?.value);
}

async function computePayrollAndExpenses(fromIso, toIso, pnlSettings) {
  let periodDays = 30;
  if (fromIso && toIso) {
    periodDays = Math.max(1, (new Date(toIso).getTime() - new Date(fromIso).getTime()) / 86_400_000);
  } else if (fromIso) {
    periodDays = Math.max(1, (Date.now() - new Date(fromIso).getTime()) / 86_400_000);
  }
  const roundedDays = Math.round(periodDays * 10) / 10;
  const monthlyFactor = pnlSettings.prorateMonthly ? (periodDays / 30) : 1;

  const [staffRes, attAggRes, expRes] = await Promise.all([
    db.query(
      `SELECT id, name, username, role, active, department, job_title, pay_type,
              monthly_salary_minor, hourly_rate_minor, bonus_minor
       FROM staff_accounts
       WHERE deleted_at IS NULL
       ORDER BY department, id`
    ),
    db.query(
      `SELECT staff_id,
              COUNT(*)::int AS shift_count,
              COALESCE(SUM(GREATEST(0, EXTRACT(EPOCH FROM (clock_out - clock_in)) / 60.0)) FILTER (WHERE clock_out IS NOT NULL), 0)::double precision AS completed_minutes,
              COALESCE(SUM(GREATEST(0, EXTRACT(EPOCH FROM (now() - clock_in)) / 60.0)) FILTER (WHERE clock_out IS NULL), 0)::double precision AS open_minutes,
              BOOL_OR(clock_out IS NULL) AS is_clocked_in,
              MAX(clock_in) AS last_clock_in
       FROM staff_attendance
       WHERE ($1::timestamptz IS NULL OR clock_in >= $1)
         AND ($2::timestamptz IS NULL OR clock_in <= $2)
       GROUP BY staff_id`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT id, name, category, amount_minor, recurrence, expense_date, include_in_pnl, notes, created_at, updated_at
       FROM operating_expenses
       ORDER BY id DESC`
    )
  ]);

  const attMap = new Map(attAggRes.rows.map(r => [String(r.staff_id), r]));
  const sectionBuckets = new Map(
    PAYROLL_SECTIONS.map(sec => [
      sec.key,
      {
        key: sec.key,
        label: sec.label,
        subtitle: sec.subtitle,
        staffCount: 0,
        hoursWorked: 0,
        monthlySalariesMinor: 0,
        hourlyWagesMinor: 0,
        bonusesMinor: 0,
        totalPayMinor: 0,
        clockedInCount: 0,
        members: []
      }
    ])
  );

  let monthlySalariesMinor = 0;
  let hourlyWagesMinor = 0;
  let liveOpenShiftWagesMinor = 0;
  let bonusesMinor = 0;
  let totalQrHours = 0;
  let clockedInCount = 0;

  for (const s of staffRes.rows) {
    const profile = defaultStaffProfileForRole(s.role);
    const deptKey = STAFF_DEPARTMENTS.has(s.department) ? s.department : profile.department;
    const payType = PAY_TYPES.has(s.pay_type) ? s.pay_type : profile.payType;
    const jobTitle = s.job_title && String(s.job_title).trim() ? String(s.job_title).trim() : profile.jobTitle;
    const monthlySalaryMinor = Number(s.monthly_salary_minor ?? 0);
    const hourlyRateMinor = Number(s.hourly_rate_minor ?? 0);
    const bonusMinor = Number(s.bonus_minor ?? 0);

    const agg = attMap.get(String(s.id));
    const completedMinutes = Number(agg?.completed_minutes ?? 0);
    const openMinutes = Number(agg?.open_minutes ?? 0);
    const shiftCount = Number(agg?.shift_count ?? 0);
    const isClockedIn = Boolean(agg?.is_clocked_in);
    const countedMinutes = completedMinutes + (pnlSettings.includeOpenShifts ? openMinutes : 0);
    const hoursWorked = Math.round((countedMinutes / 60) * 100) / 100;
    const openHours = Math.round((openMinutes / 60) * 100) / 100;

    let basePayMinor = 0;
    let bonusAppliedMinor = 0;
    let openWageMinor = 0;
    if (s.active) {
      if (payType === 'monthly') {
        basePayMinor = Math.round(monthlySalaryMinor * monthlyFactor);
        bonusAppliedMinor = Math.round(bonusMinor * monthlyFactor);
        monthlySalariesMinor += basePayMinor;
      } else {
        basePayMinor = Math.round((countedMinutes / 60) * hourlyRateMinor);
        openWageMinor = Math.round((openMinutes / 60) * hourlyRateMinor);
        bonusAppliedMinor = bonusMinor;
        hourlyWagesMinor += basePayMinor;
        liveOpenShiftWagesMinor += openWageMinor;
      }
      bonusesMinor += bonusAppliedMinor;
      totalQrHours += hoursWorked;
      if (isClockedIn) clockedInCount += 1;
    }

    const totalPayMinor = basePayMinor + bonusAppliedMinor;
    const bucket = sectionBuckets.get(deptKey) ?? sectionBuckets.get('service');
    bucket.staffCount += 1;
    bucket.hoursWorked = Math.round((bucket.hoursWorked + hoursWorked) * 100) / 100;
    if (payType === 'monthly') bucket.monthlySalariesMinor += basePayMinor;
    else bucket.hourlyWagesMinor += basePayMinor;
    bucket.bonusesMinor += bonusAppliedMinor;
    bucket.totalPayMinor += totalPayMinor;
    if (isClockedIn) bucket.clockedInCount += 1;
    bucket.members.push({
      id: String(s.id),
      name: s.name,
      username: s.username,
      role: s.role,
      active: Boolean(s.active),
      department: deptKey,
      jobTitle,
      payType,
      monthlySalaryMinor,
      hourlyRateMinor,
      bonusMinor,
      bonusAppliedMinor,
      shiftCount,
      completedMinutes: Math.round(completedMinutes),
      openMinutes: Math.round(openMinutes),
      hoursWorked,
      openHours,
      isClockedIn,
      lastClockIn: agg?.last_clock_in ?? null,
      liveOpenWageMinor: openWageMinor,
      basePayMinor,
      totalPayMinor
    });
  }

  const fromDateStr = fromIso ? new Date(fromIso).toISOString().slice(0, 10) : null;
  const toDateStr = toIso ? new Date(toIso).toISOString().slice(0, 10) : null;
  const operatingExpenses = expRes.rows.map(e => {
    const rawDate = e.expense_date instanceof Date
      ? e.expense_date.toISOString().slice(0, 10)
      : String(e.expense_date ?? '').slice(0, 10);
    const amountMinor = Number(e.amount_minor ?? 0);
    const includeInPnl = Boolean(e.include_in_pnl);
    const recurrence = e.recurrence === 'one_time' ? 'one_time' : 'monthly';
    let appliedMinor = 0;
    if (includeInPnl) {
      if (recurrence === 'monthly') {
        appliedMinor = Math.round(amountMinor * monthlyFactor);
      } else {
        const inRange = (!fromDateStr || rawDate >= fromDateStr) && (!toDateStr || rawDate <= toDateStr);
        appliedMinor = inRange ? amountMinor : 0;
      }
    }
    return {
      id: String(e.id),
      name: e.name,
      category: EXPENSE_CATEGORIES.has(e.category) ? e.category : 'other',
      amountMinor,
      appliedMinor,
      recurrence,
      expenseDate: rawDate,
      includeInPnl,
      notes: e.notes ?? ''
    };
  });

  const totalPayrollMinor = monthlySalariesMinor + hourlyWagesMinor + bonusesMinor;
  return {
    periodDays: roundedDays,
    operatingExpenses,
    payroll: {
      totalPayrollMinor,
      monthlySalariesMinor,
      hourlyWagesMinor,
      liveOpenShiftWagesMinor,
      bonusesMinor,
      totalQrHours: Math.round(totalQrHours * 100) / 100,
      clockedInCount,
      periodDays: roundedDays,
      sections: PAYROLL_SECTIONS.map(sec => sectionBuckets.get(sec.key))
    }
  };
}

async function loadPnlReport(fromIso = null, toIso = null) {
  const [pnlRes, histRes, refundsRes, payBreakRes, voidsRes, peakHoursRes, dishMarginsRes, addonCogsRes, wasteLogRes, pnlSettings] = await Promise.all([
    db.query(
      `SELECT
         COALESCE((SELECT SUM(p.amount_minor) FROM payments p
                   WHERE p.status = 'completed'
                     AND ($1::timestamptz IS NULL OR p.created_at >= $1)
                     AND ($2::timestamptz IS NULL OR p.created_at <= $2)), 0)::bigint AS revenue_minor,
         COALESCE((SELECT SUM(p.tip_minor) FROM payments p
                   WHERE p.status = 'completed'
                     AND ($1::timestamptz IS NULL OR p.created_at >= $1)
                     AND ($2::timestamptz IS NULL OR p.created_at <= $2)), 0)::bigint AS tips_minor,
         COALESCE((SELECT SUM(p.amount_minor) FROM payments p
                   WHERE p.status = 'refunded'
                     AND ($1::timestamptz IS NULL OR p.refunded_at >= $1)
                     AND ($2::timestamptz IS NULL OR p.refunded_at <= $2)), 0)::bigint AS refunded_minor,
         (SELECT COUNT(*)::int FROM payments p
          WHERE p.status = 'refunded'
            AND ($1::timestamptz IS NULL OR p.refunded_at >= $1)
            AND ($2::timestamptz IS NULL OR p.refunded_at <= $2)) AS refund_count,
         COALESCE((SELECT SUM(oi.quantity::bigint * oi.unit_price_minor) FROM order_items oi
                   WHERE oi.voided_at IS NOT NULL AND COALESCE(oi.void_type, 'void') = 'void'
                     AND ($1::timestamptz IS NULL OR oi.voided_at >= $1)
                     AND ($2::timestamptz IS NULL OR oi.voided_at <= $2)), 0)::bigint AS voided_minor,
         COALESCE((SELECT SUM(oi.quantity::bigint * oi.unit_price_minor) FROM order_items oi
                   WHERE oi.voided_at IS NOT NULL AND oi.void_type = 'comp'
                     AND ($1::timestamptz IS NULL OR oi.voided_at >= $1)
                     AND ($2::timestamptz IS NULL OR oi.voided_at <= $2)), 0)::bigint AS comped_minor,
         (SELECT COUNT(*)::int FROM order_items oi
          WHERE oi.voided_at IS NOT NULL
            AND ($1::timestamptz IS NULL OR oi.voided_at >= $1)
            AND ($2::timestamptz IS NULL OR oi.voided_at <= $2)) AS void_count,
         COALESCE((SELECT SUM(b.total_minor) FROM session_bill_totals b
                   JOIN dining_sessions s ON s.id = b.session_id
                   WHERE ($1::timestamptz IS NULL OR COALESCE(s.closed_at, s.opened_at) >= $1)
                     AND ($2::timestamptz IS NULL OR COALESCE(s.closed_at, s.opened_at) <= $2)), 0)::bigint AS billed_minor,
         COALESCE((SELECT SUM(
                     CASE
                       WHEN b.total_minor <= 0 THEN 0
                       ELSE ROUND(b.tax_minor * LEAST(1.0, b.paid_minor::numeric / b.total_minor))
                     END
                   )
                   FROM session_bill_totals b
                   JOIN dining_sessions s ON s.id = b.session_id
                   WHERE b.paid_minor > 0
                     AND ($1::timestamptz IS NULL OR EXISTS (SELECT 1 FROM payments p2 WHERE p2.session_id = s.id AND p2.status = 'completed' AND p2.created_at >= $1))
                     AND ($2::timestamptz IS NULL OR EXISTS (SELECT 1 FROM payments p2 WHERE p2.session_id = s.id AND p2.status = 'completed' AND p2.created_at <= $2))), 0)::bigint AS tax_collected_minor,
         COALESCE((SELECT SUM(
                     CASE
                       WHEN b.total_minor <= 0 THEN 0
                       ELSE ROUND(b.service_minor * LEAST(1.0, b.paid_minor::numeric / b.total_minor))
                     END
                   )
                   FROM session_bill_totals b
                   JOIN dining_sessions s ON s.id = b.session_id
                   WHERE b.paid_minor > 0
                     AND ($1::timestamptz IS NULL OR EXISTS (SELECT 1 FROM payments p2 WHERE p2.session_id = s.id AND p2.status = 'completed' AND p2.created_at >= $1))
                     AND ($2::timestamptz IS NULL OR EXISTS (SELECT 1 FROM payments p2 WHERE p2.session_id = s.id AND p2.status = 'completed' AND p2.created_at <= $2))), 0)::bigint AS service_collected_minor,
         COALESCE((SELECT SUM(
                     oi.quantity::numeric * COALESCE(
                       (SELECT NULLIF(SUM(rl.quantity * i2.unit_cost_minor), 0)
                        FROM recipe_lines rl
                        JOIN inventory_items i2 ON i2.id = rl.inventory_item_id
                        WHERE rl.variant_id = oi.variant_id),
                       mv.unit_cost_minor,
                       ROUND(oi.unit_price_minor * 0.34)
                     )
                   )
                   FROM order_items oi
                   JOIN orders o ON o.id = oi.order_id
                   LEFT JOIN menu_variants mv ON mv.id = oi.variant_id
                   WHERE oi.voided_at IS NULL
                     AND ($1::timestamptz IS NULL OR o.placed_at >= $1)
                     AND ($2::timestamptz IS NULL OR o.placed_at <= $2)), 0)::bigint AS cogs_minor,
         COALESCE((SELECT SUM(
                     COALESCE(
                       NULLIF(m.waste_cost_minor, 0),
                       ROUND(ABS(m.storage_delta) * COALESCE(NULLIF(i.unit_cost_minor, 0), mv.unit_cost_minor, 0)) +
                       ROUND(ABS(m.kitchen_delta) * COALESCE(mv.unit_cost_minor, 0))
                     )
                   )
                   FROM stock_movements m
                   LEFT JOIN inventory_items i ON i.id = m.inventory_item_id
                   LEFT JOIN menu_variants mv ON mv.id = m.variant_id
                   WHERE m.movement_type = 'waste'
                     AND ($1::timestamptz IS NULL OR m.created_at >= $1)
                     AND ($2::timestamptz IS NULL OR m.created_at <= $2)), 0)::bigint AS waste_cost_minor`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT s.id AS session_id, t.label AS table_label, s.opened_at, s.closed_at,
              s.tax_mode, s.tax_label, s.tax_rate_pct,
              COUNT(DISTINCT o.id)::int AS order_count,
              COALESCE(b.subtotal_minor, 0)::bigint AS subtotal_minor,
              COALESCE(b.tax_minor, 0)::bigint AS tax_minor,
              COALESCE(b.service_minor, 0)::bigint AS service_minor,
              COALESCE(b.total_minor, 0)::bigint AS total_minor,
              COALESCE(b.paid_minor, 0)::bigint AS paid_minor,
              COALESCE((SELECT SUM(p.amount_minor) FROM payments p WHERE p.session_id = s.id AND p.status = 'refunded'), 0)::bigint AS refunded_minor,
              (SELECT COUNT(*)::int FROM payments p WHERE p.session_id = s.id AND p.status = 'refunded') AS refund_count,
              COALESCE((SELECT SUM(oi2.quantity::bigint * oi2.unit_price_minor) FROM order_items oi2 JOIN orders o2 ON o2.id = oi2.order_id WHERE o2.session_id = s.id AND oi2.voided_at IS NOT NULL), 0)::bigint AS voided_minor,
              (SELECT COUNT(*)::int FROM order_items oi2 JOIN orders o2 ON o2.id = oi2.order_id WHERE o2.session_id = s.id AND oi2.voided_at IS NOT NULL) AS void_count
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
       LEFT JOIN orders o ON o.session_id = s.id
       LEFT JOIN session_bill_totals b ON b.session_id = s.id
       WHERE s.closed_at IS NOT NULL
         AND ($1::timestamptz IS NULL OR s.closed_at >= $1)
         AND ($2::timestamptz IS NULL OR s.closed_at <= $2)
       GROUP BY s.id, t.label, s.tax_mode, s.tax_label, s.tax_rate_pct,
                b.subtotal_minor, b.tax_minor, b.service_minor, b.total_minor, b.paid_minor
       ORDER BY s.closed_at DESC
       LIMIT 100`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT p.id, p.session_id, t.label AS table_label, p.amount_minor, p.method,
              p.recorded_by, p.created_at, p.refunded_at, p.refunded_by, p.refund_reason
       FROM payments p
       JOIN dining_sessions s ON s.id = p.session_id
       JOIN dining_tables t ON t.id = s.table_id
       WHERE p.status = 'refunded'
         AND ($1::timestamptz IS NULL OR p.refunded_at >= $1)
         AND ($2::timestamptz IS NULL OR p.refunded_at <= $2)
       ORDER BY p.refunded_at DESC, p.id DESC
       LIMIT 100`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT method,
              COUNT(*) FILTER (WHERE status = 'completed' AND ($1::timestamptz IS NULL OR created_at >= $1) AND ($2::timestamptz IS NULL OR created_at <= $2))::int AS count,
              COALESCE(SUM(amount_minor) FILTER (WHERE status = 'completed' AND ($1::timestamptz IS NULL OR created_at >= $1) AND ($2::timestamptz IS NULL OR created_at <= $2)), 0)::bigint AS collected_minor,
              COALESCE(SUM(tip_minor) FILTER (WHERE status = 'completed' AND ($1::timestamptz IS NULL OR created_at >= $1) AND ($2::timestamptz IS NULL OR created_at <= $2)), 0)::bigint AS tip_minor,
              COUNT(*) FILTER (WHERE status = 'refunded' AND ($1::timestamptz IS NULL OR refunded_at >= $1) AND ($2::timestamptz IS NULL OR refunded_at <= $2))::int AS refund_count,
              COALESCE(SUM(amount_minor) FILTER (WHERE status = 'refunded' AND ($1::timestamptz IS NULL OR refunded_at >= $1) AND ($2::timestamptz IS NULL OR refunded_at <= $2)), 0)::bigint AS refunded_minor
       FROM payments
       GROUP BY method`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT oi.id, oi.order_id, o.session_id, t.label AS table_label,
              oi.item_name, oi.portion_size, oi.quantity,
              (oi.quantity::bigint * oi.unit_price_minor)::bigint AS amount_minor,
              COALESCE(oi.void_type, 'void') AS void_type,
              oi.voided_at, oi.voided_by, oi.void_reason
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN dining_sessions s ON s.id = o.session_id
       JOIN dining_tables t ON t.id = s.table_id
       WHERE oi.voided_at IS NOT NULL
         AND ($1::timestamptz IS NULL OR oi.voided_at >= $1)
         AND ($2::timestamptz IS NULL OR oi.voided_at <= $2)
       ORDER BY oi.voided_at DESC, oi.id DESC
       LIMIT 100`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT EXTRACT(HOUR FROM o.placed_at)::int AS hour,
              COUNT(DISTINCT o.id)::int AS order_count,
              COALESCE(SUM(CASE WHEN oi.voided_at IS NULL THEN oi.quantity::bigint * oi.unit_price_minor ELSE 0 END), 0)::bigint AS revenue_minor
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE ($1::timestamptz IS NULL OR o.placed_at >= $1)
         AND ($2::timestamptz IS NULL OR o.placed_at <= $2)
       GROUP BY EXTRACT(HOUR FROM o.placed_at)::int
       ORDER BY hour ASC`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT oi.item_name,
              COALESCE(mv.category, 'Other') AS category,
              SUM(oi.quantity)::int AS portions,
              SUM(oi.quantity::bigint * oi.unit_price_minor)::bigint AS revenue_minor,
              SUM(oi.quantity::numeric * COALESCE(
                (SELECT NULLIF(SUM(rl.quantity * i2.unit_cost_minor), 0)
                 FROM recipe_lines rl
                 JOIN inventory_items i2 ON i2.id = rl.inventory_item_id
                 WHERE rl.variant_id = oi.variant_id),
                mv.unit_cost_minor,
                ROUND(oi.unit_price_minor * 0.34)
              ))::bigint AS cogs_minor
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN menu_variants mv ON mv.id = oi.variant_id
       WHERE oi.voided_at IS NULL
         AND ($1::timestamptz IS NULL OR o.placed_at >= $1)
         AND ($2::timestamptz IS NULL OR o.placed_at <= $2)
       GROUP BY oi.item_name, COALESCE(mv.category, 'Other')
       ORDER BY revenue_minor DESC
       LIMIT 15`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT oi.item_name,
              COALESCE(mv.category, 'Other') AS category,
              oi.quantity AS item_qty,
              oia.grams,
              ma.name AS addon_name,
              ma.section AS addon_section,
              rl.quantity AS line_qty,
              i2.unit_cost_minor
       FROM order_item_addons oia
       JOIN order_items oi ON oi.id = oia.order_item_id
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN menu_variants mv ON mv.id = oi.variant_id
       JOIN menu_addons ma ON ma.id = oia.addon_id
       JOIN recipe_lines rl ON rl.addon_id = oia.addon_id
       JOIN inventory_items i2 ON i2.id = rl.inventory_item_id
       WHERE oi.voided_at IS NULL
         AND ($1::timestamptz IS NULL OR o.placed_at >= $1)
         AND ($2::timestamptz IS NULL OR o.placed_at <= $2)`,
      [fromIso, toIso]
    ),
    db.query(
      `SELECT m.id, m.variant_id, m.storage_delta, m.kitchen_delta,
              m.reason, m.performed_by, m.created_at, m.acknowledged_at,
              m.waste_category,
              COALESCE(
                NULLIF(m.waste_cost_minor, 0),
                ROUND(ABS(m.storage_delta) * COALESCE(NULLIF(i.unit_cost_minor, 0), mv.unit_cost_minor, 0)) +
                ROUND(ABS(m.kitchen_delta) * COALESCE(mv.unit_cost_minor, 0))
              )::bigint AS cost_minor,
              COALESCE(mv.name || ' (' || mv.size || ')', i.name, 'Unknown item') AS item_name,
              CASE WHEN m.variant_id IS NOT NULL THEN 'portions' ELSE COALESCE(i.unit, 'units') END AS unit
       FROM stock_movements m
       LEFT JOIN inventory_items i ON i.id = m.inventory_item_id
       LEFT JOIN menu_variants mv ON mv.id = m.variant_id
       WHERE m.movement_type = 'waste'
         AND ($1::timestamptz IS NULL OR m.created_at >= $1)
         AND ($2::timestamptz IS NULL OR m.created_at <= $2)
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 100`,
      [fromIso, toIso]
    ),
    getPnlSettings()
  ]);

  const addonCogsByDish = new Map();
  let addonCogsRaw = 0;
  for (const r of addonCogsRes.rows) {
    const servingGrams = addonServingGrams({ name: r.addon_name, section: r.addon_section });
    const cost = Number(r.item_qty) * (Number(r.grams) / servingGrams) * Number(r.line_qty) * Number(r.unit_cost_minor ?? 0);
    addonCogsRaw += cost;
    const dishKey = `${r.item_name}\0${r.category}`;
    addonCogsByDish.set(dishKey, (addonCogsByDish.get(dishKey) ?? 0) + cost);
  }
  const addonCogsMinor = Math.round(addonCogsRaw);

  const pnlRow = pnlRes.rows[0] ?? {};
  const revenueMinor = Number(pnlRow.revenue_minor ?? 0);
  const tipsMinor = Number(pnlRow.tips_minor ?? 0);
  const refundedMinor = Number(pnlRow.refunded_minor ?? 0);
  const refundCount = Number(pnlRow.refund_count ?? 0);
  const voidedMinor = Number(pnlRow.voided_minor ?? 0);
  const compedMinor = Number(pnlRow.comped_minor ?? 0);
  const voidCount = Number(pnlRow.void_count ?? 0);
  const billedMinor = Number(pnlRow.billed_minor ?? 0);
  const taxCollectedMinor = Number(pnlRow.tax_collected_minor ?? 0);
  const serviceCollectedMinor = Number(pnlRow.service_collected_minor ?? 0);
  const netRevenueMinor = Math.max(0, revenueMinor - taxCollectedMinor);
  const cogsMinor = Number(pnlRow.cogs_minor ?? 0) + addonCogsMinor;
  const wasteCostMinor = Number(pnlRow.waste_cost_minor ?? 0);
  const grossProfitMinor = netRevenueMinor - cogsMinor - wasteCostMinor;
  const grossMarginPct = netRevenueMinor > 0 ? Math.round((grossProfitMinor / netRevenueMinor) * 1000) / 10 : 0;

  const { payroll, operatingExpenses, periodDays } = await computePayrollAndExpenses(fromIso, toIso, pnlSettings);
  const effectiveBaseRevenue = pnlSettings.deductKdv ? netRevenueMinor : revenueMinor;
  const appliedWasteMinor = pnlSettings.includeWaste ? wasteCostMinor : 0;
  const appliedPayrollMinor = pnlSettings.includePayroll ? payroll.totalPayrollMinor : 0;
  const operatingExpensesMinor = operatingExpenses.reduce((sum, e) => sum + e.appliedMinor, 0);
  const appliedOperatingExpensesMinor = pnlSettings.includeOperatingExpenses ? operatingExpensesMinor : 0;
  const totalExpensesMinor = appliedPayrollMinor + appliedOperatingExpensesMinor;
  const netProfitMinor = effectiveBaseRevenue - cogsMinor - appliedWasteMinor - totalExpensesMinor;
  const netMarginPct = effectiveBaseRevenue > 0 ? Math.round((netProfitMinor / effectiveBaseRevenue) * 1000) / 10 : 0;
  const foodCostPct = effectiveBaseRevenue > 0 ? Math.round(((cogsMinor + appliedWasteMinor) / effectiveBaseRevenue) * 1000) / 10 : 0;
  const laborCostPct = effectiveBaseRevenue > 0 ? Math.round((appliedPayrollMinor / effectiveBaseRevenue) * 1000) / 10 : 0;

  const payMap = new Map(payBreakRes.rows.map(r => [r.method, r]));
  const paymentBreakdown = ['cash', 'card', 'mobile', 'apple_pay'].map(method => {
    const r = payMap.get(method);
    const collectedMinor = Number(r?.collected_minor ?? 0);
    const refMinor = Number(r?.refunded_minor ?? 0);
    return {
      method,
      count: Number(r?.count ?? 0),
      collectedMinor,
      tipMinor: Number(r?.tip_minor ?? 0),
      refundCount: Number(r?.refund_count ?? 0),
      refundedMinor: refMinor,
      // collected_minor already filters status = 'completed', so refunded payments are already excluded.
      netMinor: collectedMinor
    };
  });

  return {
    pnlSettings,
    payroll,
    operatingExpenses,
    profitAndLoss: {
      revenueMinor,
      tipsMinor,
      refundedMinor,
      refundCount,
      voidedMinor,
      compedMinor,
      voidCount,
      billedMinor,
      taxCollectedMinor,
      serviceCollectedMinor,
      netRevenueMinor,
      cogsMinor,
      wasteCostMinor,
      grossProfitMinor,
      grossMarginPct,
      payrollMinor: payroll.totalPayrollMinor,
      monthlySalariesMinor: payroll.monthlySalariesMinor,
      hourlyWagesMinor: payroll.hourlyWagesMinor,
      liveOpenShiftWagesMinor: payroll.liveOpenShiftWagesMinor,
      bonusesMinor: payroll.bonusesMinor,
      totalQrHours: payroll.totalQrHours,
      operatingExpensesMinor,
      appliedPayrollMinor,
      appliedOperatingExpensesMinor,
      totalExpensesMinor,
      netProfitMinor,
      netMarginPct,
      foodCostPct,
      laborCostPct,
      periodDays
    },
    refunds: refundsRes.rows.map(r => ({
      id: String(r.id),
      sessionId: String(r.session_id),
      tableLabel: r.table_label,
      amountMinor: Number(r.amount_minor),
      method: r.method,
      recordedBy: r.recorded_by,
      createdAt: r.created_at,
      refundedAt: r.refunded_at,
      refundedBy: r.refunded_by ?? 'staff',
      refundReason: r.refund_reason ?? ''
    })),
    voids: voidsRes.rows.map(r => ({
      id: String(r.id),
      orderId: String(r.order_id),
      sessionId: String(r.session_id),
      tableLabel: r.table_label,
      itemName: r.item_name,
      portionSize: r.portion_size,
      quantity: Number(r.quantity),
      amountMinor: Number(r.amount_minor),
      voidType: r.void_type === 'comp' ? 'comp' : 'void',
      voidedAt: r.voided_at,
      voidedBy: r.voided_by ?? 'staff',
      voidReason: r.void_reason ?? ''
    })),
    peakHours: peakHoursRes.rows.map(r => ({
      hour: Number(r.hour),
      orderCount: Number(r.order_count),
      revenueMinor: Number(r.revenue_minor)
    })),
    dishMargins: dishMarginsRes.rows.map(r => {
      const rev = Number(r.revenue_minor);
      const addonCogs = Math.round(addonCogsByDish.get(`${r.item_name}\0${r.category}`) ?? 0);
      const cogs = Number(r.cogs_minor) + addonCogs;
      const profit = rev - cogs;
      return {
        itemName: r.item_name,
        category: r.category,
        portions: Number(r.portions),
        revenueMinor: rev,
        cogsMinor: cogs,
        profitMinor: profit,
        marginPct: rev > 0 ? Math.round((profit / rev) * 1000) / 10 : 0
      };
    }),
    wasteLog: wasteLogRes.rows.map(r => ({
      id: String(r.id),
      sourceType: r.variant_id ? 'dish' : 'supply',
      itemName: r.item_name,
      unit: r.unit,
      quantity: r.variant_id ? Math.abs(Number(r.kitchen_delta)) : Math.abs(Number(r.storage_delta || r.kitchen_delta)),
      wasteCategory: WASTE_CATEGORIES.has(r.waste_category) ? r.waste_category : 'other',
      costMinor: Number(r.cost_minor ?? 0),
      reason: r.reason ?? '',
      performedBy: r.performed_by,
      createdAt: r.created_at,
      acknowledgedAt: r.acknowledged_at ?? null
    })),
    wasteByCategory: (() => {
      const map = new Map();
      for (const r of wasteLogRes.rows) {
        const cat = WASTE_CATEGORIES.has(r.waste_category) ? r.waste_category : 'other';
        const cur = map.get(cat) ?? { category: cat, count: 0, costMinor: 0 };
        cur.count += 1;
        cur.costMinor += Number(r.cost_minor ?? 0);
        map.set(cat, cur);
      }
      return [...map.values()].sort((a, b) => b.costMinor - a.costMinor);
    })(),
    paymentBreakdown,
    orderHistory: histRes.rows.map(r => ({
      sessionId: String(r.session_id),
      tableLabel: r.table_label,
      openedAt: r.opened_at,
      closedAt: r.closed_at,
      orderCount: r.order_count,
      subtotalMinor: Number(r.subtotal_minor ?? 0),
      taxMinor: Number(r.tax_minor ?? 0),
      serviceMinor: Number(r.service_minor ?? 0),
      taxMode: r.tax_mode ?? 'tax_free',
      taxLabel: r.tax_label ?? 'KDV',
      taxRatePct: Number(r.tax_rate_pct ?? 0),
      totalMinor: Number(r.total_minor),
      paidMinor: Number(r.paid_minor),
      refundedMinor: Number(r.refunded_minor ?? 0),
      refundCount: Number(r.refund_count ?? 0),
      voidedMinor: Number(r.voided_minor ?? 0),
      voidCount: Number(r.void_count ?? 0)
    }))
  };
}

function makeAttendanceToken() {
  return `att-${randomBytes(6).toString('hex')}`;
}

async function getOrCreateAttendanceQr() {
  const { rows: [row] } = await db.query("SELECT value FROM app_settings WHERE key = 'attendance_qr'");
  if (row?.value?.token) {
    return {
      token: String(row.value.token),
      rotatedAt: String(row.value.rotatedAt ?? new Date().toISOString()),
      shiftStartTime: /^\d{2}:\d{2}$/.test(String(row.value.shiftStartTime ?? '')) ? String(row.value.shiftStartTime) : '09:00'
    };
  }
  const initial = { token: makeAttendanceToken(), rotatedAt: new Date().toISOString(), shiftStartTime: '09:00' };
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at)
     VALUES ('attendance_qr', $1::jsonb, now())
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify(initial)]
  );
  const { rows: [saved] } = await db.query("SELECT value FROM app_settings WHERE key = 'attendance_qr'");
  return saved?.value ?? initial;
}

app.get('/api/administration/pnl', requireRole('administration'), async (req, res) => {
  const parseTs = raw => {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const d = new Date(raw.trim());
    if (Number.isNaN(d.getTime())) fail(400, 'Invalid date/time filter.');
    return d.toISOString();
  };
  const fromIso = parseTs(req.query.from);
  const toIso = parseTs(req.query.to);
  const report = await loadPnlReport(fromIso, toIso);
  res.json({ ...report, from: fromIso, to: toIso });
});

app.get('/api/administration/overview', requireRole('administration'), async (_, res) => {
  const [invRes, archivedInvRes, allTaxonomies, movRes, consumptionReport, attRes, staffRes, revRes, pnlReport, billingSettings, openSesRes, attendanceQr] = await Promise.all([
    db.query(
      `SELECT i.id, i.name, i.sku, i.product_type, i.unit, i.storage_quantity, i.reorder_level, i.unit_cost_minor, i.variant_id, i.updated_at,
              NULL::int AS kitchen_stock, NULL::text AS category, NULL::text AS size
       FROM inventory_items i
       WHERE i.variant_id IS NULL AND i.deleted_at IS NULL
       ORDER BY i.product_type, i.id`
    ),
    db.query(
      `SELECT i.id, i.name, i.sku, i.product_type, i.unit, i.storage_quantity, i.reorder_level, i.unit_cost_minor, i.variant_id, i.deleted_at, i.updated_at,
              NULL::int AS kitchen_stock, NULL::text AS category, NULL::text AS size
       FROM inventory_items i
       WHERE i.variant_id IS NULL AND i.deleted_at IS NOT NULL
       ORDER BY i.deleted_at DESC, i.id DESC`
    ),
    getTaxonomyRows({ includeArchived: true }),
    db.query(
      `SELECT m.id, m.movement_type, m.storage_delta, m.kitchen_delta, m.reason, m.performed_by, m.created_at,
              m.acknowledged_at, i.unit,
              COALESCE(i.name, mv.name || ' (' || mv.size || ')') AS item_name
       FROM stock_movements m
       LEFT JOIN inventory_items i ON i.id = m.inventory_item_id
       LEFT JOIN menu_variants mv ON mv.id = m.variant_id
       ORDER BY m.id DESC
       LIMIT 100`
    ),
    loadConsumptionReport(null, null),
    db.query(
      `SELECT a.id, a.staff_id, s.name AS staff_name, s.username, s.role,
              a.shift_date, a.clock_in, a.clock_out, a.status, a.notes
       FROM staff_attendance a
       JOIN staff_accounts s ON s.id = a.staff_id
       ORDER BY a.id DESC
       LIMIT 60`
    ),
    db.query('SELECT id, name, username, role, active, department, job_title, pay_type, monthly_salary_minor, hourly_rate_minor, bonus_minor FROM staff_accounts WHERE active = true AND deleted_at IS NULL ORDER BY id'),
    db.query(
      `SELECT r.id, r.rating, r.food_rating, r.service_rating, r.comment, r.status, r.created_at,
              t.label AS table_label
       FROM customer_reviews r
       LEFT JOIN dining_tables t ON t.id = r.table_id
       ORDER BY r.id DESC
       LIMIT 60`
    ),
    loadPnlReport(null, null),
    getBillingSettings(),
    db.query(
      `SELECT s.id AS session_id, t.label AS table_label, s.opened_at, s.payment_confirmed_at,
              s.tax_mode, s.tax_label, s.tax_rate_pct, s.service_label, s.service_charge_pct, s.billing_override,
              COALESCE(b.total_minor, 0)::bigint AS total_minor,
              COALESCE(b.paid_minor, 0)::bigint AS paid_minor,
              COALESCE(b.subtotal_minor, 0)::bigint AS subtotal_minor,
              COALESCE(b.tax_minor, 0)::bigint AS tax_minor,
              COALESCE(b.service_minor, 0)::bigint AS service_minor,
              COALESCE(b.cover_fee_minor, 0)::bigint AS eff_cover_fee_minor,
              COALESCE(b.discount_minor, 0)::bigint AS eff_discount_minor
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
       LEFT JOIN session_bill_totals b ON b.session_id = s.id
       WHERE s.closed_at IS NULL
       ORDER BY s.id DESC`
    ),
    getOrCreateAttendanceQr()
  ]);

  res.json({
    inventory: invRes.rows.map(r => ({
      ...r,
      id: String(r.id),
      storage_quantity: Number(r.storage_quantity),
      reorder_level: Number(r.reorder_level)
    })),
    archivedInventory: archivedInvRes.rows.map(r => ({
      ...r,
      id: String(r.id),
      storage_quantity: Number(r.storage_quantity),
      reorder_level: Number(r.reorder_level)
    })),
    productTypes: allTaxonomies.filter(c => c.kind === 'product_type' && !c.deleted_at),
    archivedProductTypes: allTaxonomies.filter(c => c.kind === 'product_type' && Boolean(c.deleted_at)),
    movements: movRes.rows.map(r => ({
      ...r,
      id: String(r.id),
      storage_delta: Number(r.storage_delta),
      kitchen_delta: Number(r.kitchen_delta)
    })),
    kitchenAlerts: movRes.rows
      .filter(r => r.movement_type === 'transfer_to_kitchen' && !r.acknowledged_at && Number(r.storage_delta) < 0)
      .map(r => {
        const inv = invRes.rows.find(i => i.name === r.item_name);
        return {
          id: String(r.id),
          item_name: r.item_name,
          unit: r.unit ?? inv?.unit ?? 'units',
          quantity_taken: Math.abs(Number(r.storage_delta)),
          remaining_quantity: inv ? Number(inv.storage_quantity) : null,
          low_stock: inv ? Number(inv.storage_quantity) <= Number(inv.reorder_level) : false,
          reason: r.reason,
          performed_by: r.performed_by,
          created_at: r.created_at
        };
      }),
    consumption: consumptionReport.consumption,
    summary: consumptionReport.summary,
    consumptionLog: consumptionReport.consumptionLog,
    orderHistory: pnlReport.orderHistory,
    profitAndLoss: pnlReport.profitAndLoss,
    pnlSettings: pnlReport.pnlSettings,
    payroll: pnlReport.payroll,
    operatingExpenses: pnlReport.operatingExpenses,
    refunds: pnlReport.refunds,
    voids: pnlReport.voids,
    wasteAlerts: (pnlReport.wasteLog ?? []).filter(w => !w.acknowledgedAt),
    wasteLog: pnlReport.wasteLog,
    wasteByCategory: pnlReport.wasteByCategory,
    peakHours: pnlReport.peakHours,
    dishMargins: pnlReport.dishMargins,
    paymentBreakdown: pnlReport.paymentBreakdown,
    attendanceQr,
    billingSettings,
    openSessions: openSesRes.rows.map(r => ({
      sessionId: String(r.session_id),
      tableLabel: r.table_label,
      openedAt: r.opened_at,
      paymentConfirmedAt: r.payment_confirmed_at,
      totalMinor: Number(r.total_minor),
      paidMinor: Number(r.paid_minor),
      balanceMinor: Math.max(0, Number(r.total_minor) - Number(r.paid_minor)),
      billing: mapSessionBilling(r)
    })),
    attendance: attRes.rows.map(r => ({ ...r, id: String(r.id), staff_id: String(r.staff_id) })),
    staff: staffRes.rows.map(r => ({
      ...r,
      id: String(r.id),
      monthly_salary_minor: Number(r.monthly_salary_minor ?? 0),
      hourly_rate_minor: Number(r.hourly_rate_minor ?? 0),
      bonus_minor: Number(r.bonus_minor ?? 0)
    })),
    reviews: revRes.rows.map(r => ({ ...r, id: String(r.id) }))
  });
});

app.put('/api/administration/pnl-settings', requireRole('administration'), async (req, res) => {
  const next = normalizePnlSettings(req.body);
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at)
     VALUES ('pnl_settings', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(next)]
  );
  emitStaff('administration');
  res.json(next);
});

async function handleUpdateStaffCompensation(req, res) {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid staff id.');
  const { department, jobTitle, payType, monthlySalaryMinor, hourlyRateMinor, bonusMinor } = req.body ?? {};
  const { rows: [existing] } = await db.query(
    'SELECT id, department, job_title, pay_type, monthly_salary_minor, hourly_rate_minor, bonus_minor FROM staff_accounts WHERE id = $1 AND deleted_at IS NULL',
    [req.params.id]
  );
  if (!existing) fail(404, 'Staff account not found.');

  const nextDept = department !== undefined ? department : existing.department;
  const nextPayType = payType !== undefined ? payType : existing.pay_type;
  const nextTitle = jobTitle !== undefined ? String(jobTitle).trim().slice(0, 60) : existing.job_title;
  const nextMonthly = monthlySalaryMinor !== undefined ? Number(monthlySalaryMinor) : Number(existing.monthly_salary_minor ?? 0);
  const nextHourly = hourlyRateMinor !== undefined ? Number(hourlyRateMinor) : Number(existing.hourly_rate_minor ?? 0);
  const nextBonus = bonusMinor !== undefined ? Number(bonusMinor) : Number(existing.bonus_minor ?? 0);

  if (!STAFF_DEPARTMENTS.has(nextDept)) fail(400, 'Select a valid department: kitchen, service, or management.');
  if (!PAY_TYPES.has(nextPayType)) fail(400, 'Select a valid pay type: monthly or hourly.');
  if (!Number.isInteger(nextMonthly) || nextMonthly < 0 || nextMonthly > 1_000_000_000) fail(400, 'Enter a valid monthly salary.');
  if (!Number.isInteger(nextHourly) || nextHourly < 0 || nextHourly > 100_000_000) fail(400, 'Enter a valid hourly rate.');
  if (!Number.isInteger(nextBonus) || nextBonus < 0 || nextBonus > 1_000_000_000) fail(400, 'Enter a valid bonus amount.');

  const { rows: [updated] } = await db.query(
    `UPDATE staff_accounts
     SET department = $2, job_title = $3, pay_type = $4,
         monthly_salary_minor = $5, hourly_rate_minor = $6, bonus_minor = $7
     WHERE id = $1
     RETURNING id, name, username, role, active, department, job_title, pay_type, monthly_salary_minor, hourly_rate_minor, bonus_minor`,
    [existing.id, nextDept, nextTitle, nextPayType, nextMonthly, nextHourly, nextBonus]
  );
  emitStaff('administration');
  emitStaff('admin');
  res.json({
    ...updated,
    id: String(updated.id),
    monthly_salary_minor: Number(updated.monthly_salary_minor),
    hourly_rate_minor: Number(updated.hourly_rate_minor),
    bonus_minor: Number(updated.bonus_minor)
  });
}

app.patch('/api/administration/staff/:id/compensation', requireRole('administration'), handleUpdateStaffCompensation);

app.post('/api/administration/expenses', requireRole('administration'), async (req, res) => {
  const { name, category = 'other', amountMinor, recurrence = 'monthly', expenseDate, includeInPnl = true, notes = '' } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 80) : '';
  const cleanAmt = Number(amountMinor);
  const cleanDate = typeof expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate.trim())
    ? expenseDate.trim()
    : new Date().toISOString().slice(0, 10);
  if (cleanName.length < 2) fail(400, 'Enter an expense name (at least 2 characters).');
  if (!EXPENSE_CATEGORIES.has(category)) fail(400, 'Select a valid expense category.');
  if (!EXPENSE_RECURRENCES.has(recurrence)) fail(400, 'Select monthly or one_time recurrence.');
  if (!Number.isInteger(cleanAmt) || cleanAmt < 0 || cleanAmt > 10_000_000_000) fail(400, 'Enter a valid expense amount.');

  const { rowCount: dupExp } = await db.query(
    `SELECT 1 FROM operating_expenses
     WHERE LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1)
       AND category = $2
       AND recurrence = $3
       AND (recurrence = 'monthly' OR expense_date = $4::date)
     LIMIT 1`,
    [cleanName, category, recurrence, cleanDate]
  );
  if (dupExp) {
    fail(409, `An operating expense named "${cleanName}" already exists in this category.`);
  }

  const { rows: [created] } = await db.query(
    `INSERT INTO operating_expenses(name, category, amount_minor, recurrence, expense_date, include_in_pnl, notes)
     VALUES ($1, $2, $3, $4, $5::date, $6, $7)
     RETURNING id, name, category, amount_minor, recurrence, expense_date, include_in_pnl, notes`,
    [cleanName, category, cleanAmt, recurrence, cleanDate, Boolean(includeInPnl), String(notes ?? '').trim().slice(0, 160)]
  );
  emitStaff('administration');
  res.status(201).json({
    id: String(created.id),
    name: created.name,
    category: created.category,
    amountMinor: Number(created.amount_minor),
    recurrence: created.recurrence,
    expenseDate: created.expense_date instanceof Date ? created.expense_date.toISOString().slice(0, 10) : String(created.expense_date).slice(0, 10),
    includeInPnl: Boolean(created.include_in_pnl),
    notes: created.notes ?? ''
  });
});

app.patch('/api/administration/expenses/:id', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid expense id.');
  const { rows: [existing] } = await db.query(
    'SELECT id, name, category, amount_minor, recurrence, expense_date, include_in_pnl, notes FROM operating_expenses WHERE id = $1',
    [req.params.id]
  );
  if (!existing) fail(404, 'Operating expense not found.');
  const body = req.body ?? {};
  const nextName = body.name !== undefined ? String(body.name).trim().replace(/\s+/g, ' ').slice(0, 80) : existing.name;
  const nextCat = body.category !== undefined ? body.category : existing.category;
  const nextAmt = body.amountMinor !== undefined ? Number(body.amountMinor) : Number(existing.amount_minor);
  const nextRec = body.recurrence !== undefined ? body.recurrence : existing.recurrence;
  const existingDate = existing.expense_date instanceof Date ? existing.expense_date.toISOString().slice(0, 10) : String(existing.expense_date).slice(0, 10);
  const nextDate = typeof body.expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.expenseDate.trim()) ? body.expenseDate.trim() : existingDate;
  const nextInclude = body.includeInPnl !== undefined ? Boolean(body.includeInPnl) : Boolean(existing.include_in_pnl);
  const nextNotes = body.notes !== undefined ? String(body.notes).trim().slice(0, 160) : (existing.notes ?? '');

  if (nextName.length < 2) fail(400, 'Enter an expense name (at least 2 characters).');
  if (!EXPENSE_CATEGORIES.has(nextCat)) fail(400, 'Select a valid expense category.');
  if (!EXPENSE_RECURRENCES.has(nextRec)) fail(400, 'Select monthly or one_time recurrence.');
  if (!Number.isInteger(nextAmt) || nextAmt < 0 || nextAmt > 10_000_000_000) fail(400, 'Enter a valid expense amount.');

  const { rowCount: dupExp } = await db.query(
    `SELECT 1 FROM operating_expenses
     WHERE id <> $5
       AND LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1)
       AND category = $2
       AND recurrence = $3
       AND (recurrence = 'monthly' OR expense_date = $4::date)
     LIMIT 1`,
    [nextName, nextCat, nextRec, nextDate, existing.id]
  );
  if (dupExp) {
    fail(409, `Another operating expense named "${nextName}" already exists in this category.`);
  }

  const { rows: [updated] } = await db.query(
    `UPDATE operating_expenses
     SET name = $2, category = $3, amount_minor = $4, recurrence = $5, expense_date = $6::date, include_in_pnl = $7, notes = $8, updated_at = now()
     WHERE id = $1
     RETURNING id, name, category, amount_minor, recurrence, expense_date, include_in_pnl, notes`,
    [existing.id, nextName, nextCat, nextAmt, nextRec, nextDate, nextInclude, nextNotes]
  );
  emitStaff('administration');
  res.json({
    id: String(updated.id),
    name: updated.name,
    category: updated.category,
    amountMinor: Number(updated.amount_minor),
    recurrence: updated.recurrence,
    expenseDate: updated.expense_date instanceof Date ? updated.expense_date.toISOString().slice(0, 10) : String(updated.expense_date).slice(0, 10),
    includeInPnl: Boolean(updated.include_in_pnl),
    notes: updated.notes ?? ''
  });
});

app.delete('/api/administration/expenses/:id', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid expense id.');
  const { rowCount } = await db.query('DELETE FROM operating_expenses WHERE id = $1', [req.params.id]);
  if (!rowCount) fail(404, 'Operating expense not found.');
  emitStaff('administration');
  res.sendStatus(204);
});

app.put('/api/administration/billing-settings', requireRole('administration'), async (req, res) => {
  const body = req.body ?? {};
  if (!['tax_free', 'exclusive', 'inclusive'].includes(body.taxMode)) {
    fail(400, 'Choose a valid tax mode: tax_free, exclusive, or inclusive.');
  }
  const rateNum = Number(body.taxRatePct);
  const svcNum = Number(body.serviceChargePct ?? 0);
  const coverNum = Number(body.coverFeeMinor ?? 0);
  if (
    !Number.isFinite(rateNum) || rateNum < 0 || rateNum > 100
    || !Number.isFinite(svcNum) || svcNum < 0 || svcNum > 50
    || !Number.isInteger(coverNum) || coverNum < 0 || coverNum > 1_000_000
  ) {
    fail(400, 'Enter valid tax rate (0–100%), service charge (0–50%), and cover fee.');
  }
  const next = normalizeBillingSettings({
    taxMode: body.taxMode,
    taxLabel: body.taxLabel,
    taxRatePct: rateNum,
    serviceLabel: body.serviceLabel,
    serviceChargePct: svcNum,
    coverFeeMinor: coverNum
  });
  const applyToOpen = body.applyToOpenSessions !== false;

  const affectedTokens = await transaction(async client => {
    await client.query(
      `INSERT INTO app_settings(key, value, updated_at)
       VALUES ('billing_settings', $1::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
      [JSON.stringify(next)]
    );
    if (!applyToOpen) return [];
    const { rows } = await client.query(
      `UPDATE dining_sessions s
       SET tax_mode = $1,
           tax_label = $2,
           tax_rate_pct = $3,
           service_label = $4,
           service_charge_pct = $5,
           cover_fee_minor = $6
       FROM dining_tables t
       WHERE t.id = s.table_id
         AND s.closed_at IS NULL
         AND s.payment_confirmed_at IS NULL
         AND s.billing_override = false
       RETURNING t.current_qr_token`,
      [next.taxMode, next.taxLabel, next.taxRatePct, next.serviceLabel, next.serviceChargePct, next.coverFeeMinor]
    );
    return rows.map(r => r.current_qr_token);
  });

  emitMenuChanged();
  for (const tok of affectedTokens) emitTable(tok);
  emitStaff('administration');
  emitStaff('cashier');
  res.json({ billingSettings: next });
});

app.patch('/api/staff/sessions/:id/billing', requireRole('administration', 'cashier'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid dining session id.');
  const { taxMode, taxRatePct, waiveService, discountMinor, resetToDefault } = req.body ?? {};

  const qrToken = await transaction(async client => {
    const { rows: [session] } = await client.query(
      `SELECT s.*, t.current_qr_token
       FROM dining_sessions s
       JOIN dining_tables t ON t.id = s.table_id
       WHERE s.id = $1 FOR UPDATE OF s`,
      [Number(req.params.id)]
    );
    if (!session) fail(404, 'Dining session not found.');
    if (session.closed_at || session.payment_confirmed_at) {
      fail(409, 'Cannot change tax or discount after payment is confirmed or session is closed.');
    }

    const globalCfg = await getBillingSettings(client);
    if (resetToDefault === true) {
      await client.query(
        `UPDATE dining_sessions
         SET tax_mode = $2,
             tax_label = $3,
             tax_rate_pct = $4,
             service_label = $5,
             service_charge_pct = $6,
             cover_fee_minor = $7,
             discount_minor = 0,
             billing_override = false
         WHERE id = $1`,
        [
          session.id,
          globalCfg.taxMode,
          globalCfg.taxLabel,
          globalCfg.taxRatePct,
          globalCfg.serviceLabel,
          globalCfg.serviceChargePct,
          globalCfg.coverFeeMinor
        ]
      );
      return session.current_qr_token;
    }

    let nextMode = session.tax_mode;
    let nextRate = Number(session.tax_rate_pct);
    let nextTaxLabel = session.tax_label;
    if (taxMode !== undefined) {
      if (!['tax_free', 'exclusive', 'inclusive'].includes(taxMode)) fail(400, 'Invalid tax mode.');
      nextMode = taxMode;
      if (taxMode !== 'tax_free' && nextRate <= 0 && taxRatePct === undefined) {
        nextRate = globalCfg.taxRatePct > 0 ? globalCfg.taxRatePct : 10;
        nextTaxLabel = globalCfg.taxLabel;
      }
    }
    if (taxRatePct !== undefined) {
      const r = Number(taxRatePct);
      if (!Number.isFinite(r) || r < 0 || r > 100) fail(400, 'Invalid tax rate.');
      nextRate = Math.round(r * 100) / 100;
    }

    let nextSvcPct = Number(session.service_charge_pct);
    if (waiveService === true) nextSvcPct = 0;
    else if (waiveService === false) nextSvcPct = globalCfg.serviceChargePct;

    let nextDiscount = Number(session.discount_minor);
    if (discountMinor !== undefined) {
      if (!Number.isInteger(discountMinor) || discountMinor < 0 || discountMinor > 100_000_000) {
        fail(400, 'Enter a valid non-negative discount amount.');
      }
      nextDiscount = discountMinor;
    }

    await client.query(
      `UPDATE dining_sessions
       SET tax_mode = $2,
           tax_label = $3,
           tax_rate_pct = $4,
           service_charge_pct = $5,
           discount_minor = $6,
           billing_override = true
       WHERE id = $1`,
      [session.id, nextMode, nextTaxLabel, nextRate, nextSvcPct, nextDiscount]
    );
    return session.current_qr_token;
  });

  emitTable(qrToken);
  emitStaff('cashier');
  emitStaff('administration');
  res.sendStatus(204);
});

app.post('/api/administration/product-types', requireRole('administration'), async (req, res) => {
  const created = await createTaxonomyEntry({ ...(req.body ?? {}), kind: 'product_type' });
  emitStaff('administration');
  emitStaff('kitchen');
  res.status(201).json(created);
});

app.patch('/api/administration/product-types/:id', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid product type id.');
  await updateTaxonomyEntry(Number(req.params.id), req.body);
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.post('/api/administration/product-types/:id/move', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid product type id.');
  await moveTaxonomyEntry(Number(req.params.id), req.body?.direction);
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.delete('/api/administration/product-types/:id', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid product type id.');
  await deleteTaxonomyEntry(Number(req.params.id));
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.post('/api/administration/product-types/:id/restore', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid product type id.');
  const { rowCount } = await db.query(
    "UPDATE menu_categories SET deleted_at = NULL, active = true WHERE id = $1 AND kind = 'product_type' AND deleted_at IS NOT NULL",
    [Number(req.params.id)]
  );
  if (!rowCount) fail(404, 'Archived product type not found.');
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.post('/api/administration/inventory', requireRole('administration'), async (req, res) => {
  const { name, sku, productType = 'General', unit, storageQuantity, reorderLevel, unitCostMinor = 0 } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  const cleanType = typeof productType === 'string' && productType.trim() ? productType.trim() : 'General';
  const cleanUnit = typeof unit === 'string' ? unit.trim() : '';
  const cleanSku = typeof sku === 'string' && sku.trim()
    ? sku.trim().toUpperCase().slice(0, 30)
    : `RAW-${cleanName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'SUP'}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const qtyNum = Number(storageQuantity);
  const reorderNum = Number(reorderLevel);
  const costNum = Number(unitCostMinor);
  if (
    cleanName.length < 2 || cleanName.length > 80
    || !cleanUnit || cleanUnit.length > 24
    || !Number.isFinite(qtyNum) || qtyNum < 0
    || !Number.isFinite(reorderNum) || reorderNum < 0
    || !Number.isFinite(costNum) || costNum < 0 || costNum > 10_000_000
  ) {
    fail(400, 'Provide valid product name, unit, quantity, unit cost, and low-stock alert level.');
  }
  const cleanQty = Math.round(qtyNum * 100) / 100;
  const cleanReorder = Math.round(reorderNum * 100) / 100;
  const cleanCost = Math.round(costNum);
  const { rows: [dupInv] } = await db.query(
    `SELECT id, deleted_at FROM inventory_items
     WHERE variant_id IS NULL
       AND (LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1) OR LOWER(sku) = LOWER($2))
     LIMIT 1`,
    [cleanName, cleanSku]
  );
  if (dupInv) {
    fail(
      409,
      dupInv.deleted_at
        ? `Supply "${cleanName}" is currently in Archived — restore it instead.`
        : `A supply product named "${cleanName}" or SKU "${cleanSku}" already exists.`
    );
  }
  try {
    await transaction(async client => {
      const { rows: [item] } = await client.query(
        `INSERT INTO inventory_items(name, sku, product_type, unit, storage_quantity, reorder_level, unit_cost_minor)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [cleanName, cleanSku, cleanType, cleanUnit, cleanQty, cleanReorder, cleanCost]
      );
      if (cleanQty > 0) {
        await client.query(
          `INSERT INTO stock_movements(inventory_item_id, movement_type, storage_delta, kitchen_delta, reason, performed_by, acknowledged_at)
           VALUES ($1, 'restock', $2, 0, 'Initial storage entry', $3, now())`,
          [item.id, cleanQty, req.staff.username]
        );
      }
    });
  } catch (err) {
    if (err.code === '23505') fail(409, 'A product with that name or SKU already exists.');
    throw err;
  }
  emitStaff('administration');
  emitStaff('kitchen');
  res.status(201).json({ ok: true });
});

app.patch('/api/administration/inventory/:id', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid inventory item id.');
  const { name, productType = 'General', unit, reorderLevel, unitCostMinor } = req.body ?? {};
  const cleanName = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  const cleanType = typeof productType === 'string' && productType.trim() ? productType.trim() : 'General';
  const cleanUnit = typeof unit === 'string' ? unit.trim() : '';
  const reorderNum = Number(reorderLevel);
  const hasCost = unitCostMinor !== undefined && unitCostMinor !== null;
  const costNum = hasCost ? Number(unitCostMinor) : 0;
  if (
    cleanName.length < 2 || cleanName.length > 80
    || !cleanUnit || !Number.isFinite(reorderNum) || reorderNum < 0
    || (hasCost && (!Number.isFinite(costNum) || costNum < 0 || costNum > 10_000_000))
  ) {
    fail(400, 'Provide valid supply details.');
  }
  const cleanReorder = Math.round(reorderNum * 100) / 100;
  const { rows: [dupInv] } = await db.query(
    `SELECT id, deleted_at FROM inventory_items
     WHERE variant_id IS NULL
       AND id <> $2
       AND LOWER(REGEXP_REPLACE(TRIM(name), '\\s+', ' ', 'g')) = LOWER($1)
     LIMIT 1`,
    [cleanName, req.params.id]
  );
  if (dupInv) {
    fail(
      409,
      dupInv.deleted_at
        ? `Another supply "${cleanName}" exists in Archived.`
        : `Another supply product already uses the name "${cleanName}".`
    );
  }
  const { rowCount } = await db.query(
    `UPDATE inventory_items
     SET name = $2, product_type = $3, unit = $4, reorder_level = $5,
         unit_cost_minor = CASE WHEN $6::boolean THEN $7::int ELSE unit_cost_minor END,
         updated_at = now()
     WHERE id = $1 AND variant_id IS NULL AND deleted_at IS NULL`,
    [req.params.id, cleanName, cleanType, cleanUnit, cleanReorder, hasCost, Math.round(costNum)]
  );
  if (!rowCount) fail(404, 'Product not found.');
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.delete('/api/administration/inventory/:id', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid inventory item id.');
  const { rowCount } = await db.query(
    'UPDATE inventory_items SET deleted_at = now(), updated_at = now() WHERE id = $1 AND variant_id IS NULL AND deleted_at IS NULL',
    [req.params.id]
  );
  if (!rowCount) fail(404, 'Product not found.');
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.post('/api/administration/inventory/:id/restore', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid inventory item id.');
  const { rowCount } = await db.query(
    'UPDATE inventory_items SET deleted_at = NULL, updated_at = now() WHERE id = $1 AND variant_id IS NULL AND deleted_at IS NOT NULL',
    [req.params.id]
  );
  if (!rowCount) fail(404, 'Archived product not found.');
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.post('/api/administration/kitchen-alerts/acknowledge', requireRole('administration'), async (req, res) => {
  const movementId = req.body?.movementId;
  const alertType = req.body?.alertType ?? 'all';
  if (movementId != null && !/^\d+$/.test(String(movementId))) {
    fail(400, 'Invalid movement id.');
  }
  if (movementId != null) {
    await db.query(
      'UPDATE stock_movements SET acknowledged_at = COALESCE(acknowledged_at, now()) WHERE id = $1',
      [movementId]
    );
  } else if (alertType === 'waste') {
    await db.query(
      "UPDATE stock_movements SET acknowledged_at = now() WHERE movement_type = 'waste' AND acknowledged_at IS NULL"
    );
  } else if (alertType === 'take') {
    await db.query(
      "UPDATE stock_movements SET acknowledged_at = now() WHERE movement_type = 'transfer_to_kitchen' AND variant_id IS NULL AND acknowledged_at IS NULL"
    );
  } else {
    await db.query(
      "UPDATE stock_movements SET acknowledged_at = now() WHERE movement_type IN ('transfer_to_kitchen', 'waste') AND acknowledged_at IS NULL"
    );
  }
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.post('/api/administration/inventory/:id/movement', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid inventory item id.');
  const { type, quantity, reason, wasteCategory } = req.body ?? {};
  const cleanWasteCat = type === 'waste'
    ? (typeof wasteCategory === 'string' && WASTE_CATEGORIES.has(wasteCategory) ? wasteCategory : 'spoiled')
    : '';
  const qty = Math.round(Number(quantity) * 100) / 100;
  if (
    !['restock', 'transfer_to_kitchen', 'adjustment', 'waste'].includes(type)
    || !Number.isFinite(qty) || qty <= 0 || qty > 10000
  ) {
    fail(400, 'Choose a valid movement type and positive quantity.');
  }
  const cleanReason = typeof reason === 'string' && reason.trim()
    ? reason.trim().slice(0, 140)
    : (type === 'transfer_to_kitchen' ? 'Used in kitchen prep' : type.replace(/_/g, ' '));

  const updatedVariant = await transaction(async client => {
    const { rows: [item] } = await client.query(
      'SELECT * FROM inventory_items WHERE id = $1 AND deleted_at IS NULL FOR UPDATE',
      [req.params.id]
    );
    if (!item) fail(404, 'Inventory item not found.');

    const currentStorage = Number(item.storage_quantity);
    let storageDelta = 0;
    let kitchenDelta = 0;

    if (type === 'restock') {
      storageDelta = qty;
      await client.query(
        'UPDATE inventory_items SET storage_quantity = storage_quantity + $2, updated_at = now() WHERE id = $1',
        [item.id, qty]
      );
    } else if (type === 'transfer_to_kitchen') {
      if (currentStorage < qty) fail(409, 'Not enough storage stock for this movement.');
      storageDelta = -qty;
      await client.query(
        'UPDATE inventory_items SET storage_quantity = storage_quantity - $2, updated_at = now() WHERE id = $1',
        [item.id, qty]
      );
      if (item.variant_id) {
        kitchenDelta = qty;
        await client.query(
          'UPDATE menu_variants SET stock = stock + $2 WHERE id = $1',
          [item.variant_id, qty]
        );
      }
    } else if (type === 'waste') {
      if (currentStorage < qty) fail(409, 'Waste quantity exceeds available storage stock.');
      storageDelta = -qty;
      await client.query(
        'UPDATE inventory_items SET storage_quantity = storage_quantity - $2, updated_at = now() WHERE id = $1',
        [item.id, qty]
      );
    } else if (type === 'adjustment') {
      storageDelta = Math.round((qty - currentStorage) * 100) / 100;
      await client.query(
        'UPDATE inventory_items SET storage_quantity = $2, updated_at = now() WHERE id = $1',
        [item.id, qty]
      );
    }

    const wasteCostMinor = type === 'waste'
      ? Math.round(qty * Number(item.unit_cost_minor ?? 0))
      : 0;

    await client.query(
      `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by, acknowledged_at, waste_category, waste_cost_minor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9)`,
      [item.id, item.variant_id, type, storageDelta, kitchenDelta, cleanReason, req.staff.username, cleanWasteCat, wasteCostMinor]
    );
    return Boolean(item.variant_id && kitchenDelta !== 0);
  });

  if (updatedVariant) emitMenuChanged();
  emitStaff('administration');
  emitStaff('kitchen');
  res.sendStatus(204);
});

app.post('/api/administration/attendance', requireRole('administration'), async (req, res) => {
  const { action, staffId, attendanceId, status, notes } = req.body ?? {};
  if (action === 'clock_out') {
    if (!/^\d+$/.test(String(attendanceId ?? ''))) fail(400, 'Invalid attendance record.');
    await db.query(
      "UPDATE staff_attendance SET clock_out = now(), status = 'off_duty' WHERE id = $1 AND clock_out IS NULL",
      [attendanceId]
    );
    emitStaff('administration');
    return res.sendStatus(204);
  }

  if (!/^\d+$/.test(String(staffId ?? '')) || !['present', 'late'].includes(status ?? 'present')) {
    fail(400, 'Select a valid staff member and shift status.');
  }
  const { rows: [staffRow] } = await db.query(
    'SELECT id, active, deleted_at FROM staff_accounts WHERE id = $1',
    [staffId]
  );
  if (!staffRow) fail(404, 'Staff account not found.');
  if (staffRow.deleted_at || !staffRow.active) {
    fail(403, 'This staff account is disabled or deleted and cannot start a shift.');
  }
  const { rowCount: alreadyOpen } = await db.query(
    'SELECT 1 FROM staff_attendance WHERE staff_id = $1 AND clock_out IS NULL LIMIT 1',
    [staffId]
  );
  if (alreadyOpen) {
    fail(409, 'This staff member already has an active open shift. Clock them out first.');
  }
  await db.query(
    'INSERT INTO staff_attendance(staff_id, status, notes) VALUES ($1, $2, $3)',
    [staffId, status ?? 'present', typeof notes === 'string' ? notes.trim().slice(0, 140) : '']
  );
  emitStaff('administration');
  res.status(201).json({ ok: true });
});

/* ---------------- Staff Attendance QR Code Endpoints ---------------- */

app.get('/api/administration/attendance-qr', requireRole('administration'), async (_, res) => {
  res.json(await getOrCreateAttendanceQr());
});

app.post('/api/administration/attendance-qr/rotate', requireRole('administration'), async (_, res) => {
  const current = await getOrCreateAttendanceQr();
  const next = { token: makeAttendanceToken(), rotatedAt: new Date().toISOString(), shiftStartTime: current.shiftStartTime };
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at)
     VALUES ('attendance_qr', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(next)]
  );
  emitStaff('administration');
  res.json(next);
});

app.patch('/api/administration/attendance-qr/settings', requireRole('administration'), async (req, res) => {
  const { shiftStartTime } = req.body ?? {};
  if (typeof shiftStartTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(shiftStartTime.trim())) {
    fail(400, 'Enter a valid cutoff time in HH:MM format (e.g. 09:00).');
  }
  const current = await getOrCreateAttendanceQr();
  const next = { ...current, shiftStartTime: shiftStartTime.trim() };
  await db.query(
    `INSERT INTO app_settings(key, value, updated_at)
     VALUES ('attendance_qr', $1::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = now()`,
    [JSON.stringify(next)]
  );
  emitStaff('administration');
  res.json(next);
});

app.get('/api/attendance-qr/:token', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const current = await getOrCreateAttendanceQr();
  if (req.params.token !== current.token) {
    return res.status(410).json({ error: 'This attendance QR code has expired. Please scan the current QR code at the restaurant.' });
  }
  res.json({ valid: true, rotatedAt: current.rotatedAt, shiftStartTime: current.shiftStartTime });
});

app.post('/api/attendance-qr/:token/scan', async (req, res) => {
  const current = await getOrCreateAttendanceQr();
  if (req.params.token !== current.token) {
    return res.status(410).json({ error: 'This attendance QR code has expired. Please scan the current QR code at the restaurant.' });
  }

  let account = null;
  const authHeader = req.get('Authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (bearer) {
    account = await authenticateToken(bearer);
  }
  if (!account) {
    const { username, passcode } = req.body ?? {};
    if (typeof username !== 'string' || typeof passcode !== 'string' || !username.trim() || !passcode) {
      fail(400, 'Enter your staff username and passcode.');
    }
    const cleanUsername = username.trim().toLowerCase();
    const throttleKey = getLoginThrottleKey(req, `att:${cleanUsername}`);
    checkLoginThrottle(throttleKey);
    const { rows: [found] } = await db.query(
      'SELECT id, name, username, role, passcode_hash, active, deleted_at FROM staff_accounts WHERE LOWER(username) = LOWER($1)',
      [cleanUsername]
    );
    if (!found || !verifyPasscode(passcode, found.passcode_hash)) {
      recordLoginFailure(throttleKey);
      fail(401, 'Invalid username or passcode.');
    }
    if (found.deleted_at || !found.active) {
      fail(403, 'This staff account is disabled or deleted and cannot start or end a shift.');
    }
    loginFailures.delete(throttleKey);
    account = found;
  } else if (account.deleted_at || !account.active) {
    fail(403, 'This staff account is disabled or deleted and cannot start or end a shift.');
  }

  const cleanNote = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 120) : '';
  const { rows: [openShift] } = await db.query(
    `SELECT id, clock_in, notes FROM staff_attendance
     WHERE staff_id = $1 AND clock_out IS NULL
     ORDER BY id DESC LIMIT 1`,
    [account.id]
  );

  if (openShift) {
    const mergedNote = cleanNote
      ? (openShift.notes ? `${openShift.notes} | Out: ${cleanNote}` : `QR clock-out: ${cleanNote}`).slice(0, 140)
      : openShift.notes;
    const { rows: [updated] } = await db.query(
      `UPDATE staff_attendance
       SET clock_out = now(), status = 'off_duty', notes = $2
       WHERE id = $1
       RETURNING id, clock_in, clock_out`,
      [openShift.id, mergedNote]
    );
    const durationMinutes = Math.max(0, Math.round((new Date(updated.clock_out).getTime() - new Date(updated.clock_in).getTime()) / 60_000));
    emitStaff('administration');
    return res.json({
      action: 'clock_out',
      staffName: account.name,
      role: account.role,
      clockIn: updated.clock_in,
      clockOut: updated.clock_out,
      durationMinutes
    });
  }

  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const shiftStatus = hhmm > current.shiftStartTime ? 'late' : 'present';
  const { rows: [created] } = await db.query(
    `INSERT INTO staff_attendance(staff_id, shift_date, clock_in, status, notes)
     VALUES ($1, CURRENT_DATE, now(), $2, $3)
     RETURNING id, clock_in, status`,
    [account.id, shiftStatus, cleanNote || 'QR check-in']
  );
  emitStaff('administration');
  res.status(201).json({
    action: 'clock_in',
    staffName: account.name,
    role: account.role,
    status: created.status,
    clockIn: created.clock_in
  });
});

app.patch('/api/administration/reviews/:id', requireRole('administration'), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid review id.');
  const { status } = req.body ?? {};
  if (!['new', 'reviewed', 'archived'].includes(status)) fail(400, 'Invalid review status.');
  const { rowCount } = await db.query('UPDATE customer_reviews SET status = $2 WHERE id = $1', [req.params.id, status]);
  if (!rowCount) fail(404, 'Review not found.');
  emitStaff('administration');
  res.sendStatus(204);
});

/* ---------------- Recipes: raw supply usage per dish / ingredient ---------------- */

const RECIPE_ROLES = ['administration'];

function round3(value) {
  return Math.round(value * 1000) / 1000;
}

// Deducts raw supplies for every dish and craft ingredient on an order, inside the caller's transaction.
// Never blocks the kitchen: if a supply runs short it deducts what is left and records the shortfall.
async function deductRecipeSupplies(client, orderId, staffUsername) {
  const { rows: items } = await client.query(
    'SELECT id, variant_id, quantity FROM order_items WHERE order_id = $1 ORDER BY id',
    [orderId]
  );
  if (!items.length) return [];

  const itemById = new Map(items.map(i => [String(i.id), i]));
  const variantIds = [...new Set(items.filter(i => i.variant_id != null).map(i => i.variant_id))];
  const { rows: variantLines } = variantIds.length
    ? await client.query(
        'SELECT variant_id, inventory_item_id, quantity FROM recipe_lines WHERE variant_id = ANY($1::int[])',
        [variantIds]
      )
    : { rows: [] };
  const { rows: selections } = await client.query(
    `SELECT s.order_item_id, s.addon_id, s.grams, a.name, a.section
     FROM order_item_addons s
     JOIN menu_addons a ON a.id = s.addon_id
     WHERE s.order_item_id = ANY($1::bigint[])`,
    [items.map(i => String(i.id))]
  );
  const addonIds = [...new Set(selections.map(s => s.addon_id))];
  const { rows: addonLines } = addonIds.length
    ? await client.query(
        'SELECT addon_id, inventory_item_id, quantity FROM recipe_lines WHERE addon_id = ANY($1::int[])',
        [addonIds]
      )
    : { rows: [] };

  const need = new Map();
  const addNeed = (supplyId, amount) => {
    const key = String(supplyId);
    need.set(key, (need.get(key) ?? 0) + amount);
  };
  for (const item of items) {
    for (const line of variantLines) {
      if (line.variant_id === item.variant_id) addNeed(line.inventory_item_id, Number(line.quantity) * item.quantity);
    }
  }
  for (const sel of selections) {
    const item = itemById.get(String(sel.order_item_id));
    if (!item) continue;
    const servings = sel.grams / addonServingGrams({ name: sel.name, section: sel.section });
    for (const line of addonLines) {
      if (line.addon_id === sel.addon_id) addNeed(line.inventory_item_id, Number(line.quantity) * servings * item.quantity);
    }
  }
  if (!need.size) return [];

  const supplyIds = [...need.keys()].sort((a, b) => Number(a) - Number(b));
  const { rows: supplies } = await client.query(
    `SELECT id, name, unit, storage_quantity
     FROM inventory_items
     WHERE id = ANY($1::bigint[]) AND variant_id IS NULL AND deleted_at IS NULL
     ORDER BY id FOR UPDATE`,
    [supplyIds]
  );

  const results = [];
  for (const supply of supplies) {
    const needed = round3(need.get(String(supply.id)) ?? 0);
    if (needed <= 0) continue;
    const available = Number(supply.storage_quantity);
    const deducted = round3(Math.min(available, needed));
    const short = round3(needed - deducted);
    if (deducted > 0) {
      await client.query(
        'UPDATE inventory_items SET storage_quantity = storage_quantity - $2, updated_at = now() WHERE id = $1',
        [supply.id, deducted]
      );
    }
    const reason = `Order #${orderId} recipe usage${short > 0 ? ` — short by ${short} ${supply.unit}` : ''}`;
    await client.query(
      `INSERT INTO stock_movements(inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by, acknowledged_at)
       VALUES ($1, NULL, 'order_deduction', $2, 0, $3, $4, now())`,
      [supply.id, -deducted, reason, staffUsername]
    );
    results.push({ supplyId: String(supply.id), name: supply.name, unit: supply.unit, deducted, short });
  }
  return results;
}

app.get('/api/recipes', requireRole(...RECIPE_ROLES), async (_, res) => {
  res.set('Cache-Control', 'no-store');
  const [dishRes, addonRes, supplyRes, lineRes, taxRes] = await Promise.all([
    db.query(
      `SELECT id, item_key, category, name, size, price, craft_base, active
       FROM menu_variants
       WHERE deleted_at IS NULL
       ORDER BY (craft_base IS NOT NULL), category, sort_order, name, id`
    ),
    db.query(
      `SELECT id, name, section, price, active
       FROM menu_addons
       WHERE deleted_at IS NULL
       ORDER BY section, sort_order, id`
    ),
    db.query(
      `SELECT id, name, sku, product_type, unit, storage_quantity, reorder_level, unit_cost_minor
       FROM inventory_items
       WHERE variant_id IS NULL AND deleted_at IS NULL
       ORDER BY product_type, name, id`
    ),
    db.query(
      `SELECT r.id, r.variant_id, r.addon_id, r.inventory_item_id, r.quantity, i.name AS supply_name, i.unit, i.deleted_at
       FROM recipe_lines r
       JOIN inventory_items i ON i.id = r.inventory_item_id
       ORDER BY r.id`
    ),
    db.query(
      `SELECT kind, key, label
       FROM menu_categories
       WHERE deleted_at IS NULL AND kind IN ('menu_category', 'craft_base', 'addon_section')
       ORDER BY sort_order, id`
    )
  ]);
  const categories = taxRes.rows.filter(r => r.kind === 'menu_category').map(r => ({ key: r.key, label: r.label }));
  const craftStyles = taxRes.rows.filter(r => r.kind === 'craft_base').map(r => ({ key: r.key, label: r.label }));
  const addonSections = taxRes.rows.filter(r => r.kind === 'addon_section').map(r => ({ key: r.key, label: r.label }));
  res.json({
    dishes: dishRes.rows.map(d => ({ ...d, price: Number(d.price ?? 0) })),
    addons: addonRes.rows.map(a => ({ ...a, price: Number(a.price ?? 0), servingGrams: addonServingGrams(a) })),
    supplies: supplyRes.rows.map(s => ({
      id: String(s.id),
      name: s.name,
      sku: s.sku,
      product_type: s.product_type,
      unit: s.unit,
      storage_quantity: Number(s.storage_quantity),
      reorder_level: Number(s.reorder_level),
      unit_cost_minor: Number(s.unit_cost_minor ?? 0)
    })),
    lines: lineRes.rows.map(r => ({
      id: String(r.id),
      variantId: r.variant_id,
      addonId: r.addon_id,
      inventoryItemId: String(r.inventory_item_id),
      supplyName: r.supply_name,
      unit: r.unit,
      quantity: Number(r.quantity),
      archived: Boolean(r.deleted_at)
    })),
    categories,
    craftStyles,
    addonSections
  });
});

async function replaceRecipe(kind, targetId, rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length > 30) {
    fail(400, 'Provide up to 30 recipe lines.');
  }
  const seen = new Set();
  const lines = rawLines.map(line => {
    const supplyId = String(line?.inventoryItemId ?? '');
    const qty = round3(Number(line?.quantity));
    if (!/^\d+$/.test(supplyId) || !Number.isFinite(qty) || qty <= 0 || qty > 100000) {
      fail(400, 'Each recipe line needs a supply and a quantity greater than zero.');
    }
    if (seen.has(supplyId)) fail(400, 'Each supply can appear only once per recipe.');
    seen.add(supplyId);
    return { supplyId, qty };
  });

  await transaction(async client => {
    const { rowCount } = await client.query(
      kind === 'variant'
        ? 'SELECT 1 FROM menu_variants WHERE id = $1 AND deleted_at IS NULL'
        : 'SELECT 1 FROM menu_addons WHERE id = $1 AND deleted_at IS NULL',
      [targetId]
    );
    if (!rowCount) fail(404, kind === 'variant' ? 'Dish not found.' : 'Ingredient not found.');
    if (lines.length) {
      const { rows } = await client.query(
        'SELECT id FROM inventory_items WHERE id = ANY($1::bigint[]) AND variant_id IS NULL AND deleted_at IS NULL',
        [lines.map(l => l.supplyId)]
      );
      if (rows.length !== lines.length) fail(404, 'A selected supply does not exist or is archived.');
    }
    const column = kind === 'variant' ? 'variant_id' : 'addon_id';
    await client.query(`DELETE FROM recipe_lines WHERE ${column} = $1`, [targetId]);
    for (const line of lines) {
      await client.query(
        `INSERT INTO recipe_lines(${column}, inventory_item_id, quantity) VALUES ($1, $2, $3)`,
        [targetId, line.supplyId, line.qty]
      );
    }
  });
  emitStaff('admin');
  emitStaff('administration');
}

app.put('/api/recipes/variant/:id', requireRole(...RECIPE_ROLES), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid dish id.');
  await replaceRecipe('variant', Number(req.params.id), req.body?.lines);
  res.sendStatus(204);
});

app.put('/api/recipes/addon/:id', requireRole(...RECIPE_ROLES), async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) fail(400, 'Invalid ingredient id.');
  await replaceRecipe('addon', Number(req.params.id), req.body?.lines);
  res.sendStatus(204);
});

function resolveAppCommit() {
  const envCommit = (process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || process.env.SOURCE_VERSION || '').trim();
  if (envCommit) return envCommit;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown';
  }
}

const APP_COMMIT_FULL = resolveAppCommit();
const APP_COMMIT_SHORT = APP_COMMIT_FULL !== 'unknown' ? APP_COMMIT_FULL.slice(0, 7) : 'unknown';
const APP_BRANCH = (process.env.RENDER_GIT_BRANCH || 'main').trim() || 'main';
const SERVER_STARTED_AT = new Date().toISOString();

app.get('/api/health', (_, res) => {
  res.json({
    ok: true,
    commit: APP_COMMIT_SHORT,
    commitFull: APP_COMMIT_FULL,
    branch: APP_BRANCH,
    startedAt: SERVER_STARTED_AT
  });
});

const distDir = fileURLToPath(new URL('./dist', import.meta.url));
if (existsSync(distDir)) {
  app.use('/assets', express.static(join(distDir, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(distDir, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) {
        res.setHeader('Cache-Control', 'no-cache');
      }
    }
  }));
  app.get(/^(?!\/api(?:\/|$)|\/socket\.io(?:\/|$)).*/, (_, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(distDir, 'index.html'));
  });
}

app.use((error, req, res, next) => {
  if (!error.status) console.error(error);
  res.status(error.status ?? 500).json({
    error: error.status ? error.message : 'Server error.',
    ...(error.expired ? { expired: true, tableLabel: error.tableLabel } : {})
  });
});

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
await db.init();
server.listen(PORT, HOST, () => {
  console.log(`DineCraft API listening on http://${HOST}:${PORT}`);
  if (DATABASE_URL !== 'pglite://memory') {
    const baseUrl = (process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || `http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}`).replace(/\/+$/, '');
    const lanIp = getLanIp();
    const scanBase = lanIp && !process.env.RENDER_EXTERNAL_URL ? `http://${lanIp}:${PORT}` : baseUrl;
    void (async () => {
      try {
        const [tablesRes, attQr] = await Promise.all([
          db.query('SELECT label, qr_slug, current_qr_token FROM dining_tables WHERE active = true ORDER BY id'),
          getOrCreateAttendanceQr()
        ]);
        console.log('\n=== DineCraft Links ===');
        console.log(`  Kitchen Console      : ${baseUrl}/kitchen                  (kitchen / kitchen123 · assistchef / kitchen123)`);
        console.log(`  Chef Order Display   : ${baseUrl}/kitchen/display          (or ${baseUrl}/chef)`);
        console.log(`  Cashier Console      : ${baseUrl}/cashier                  (cashier / cashier123 · waiter / cashier123)`);
        console.log(`  Admin Console        : ${baseUrl}/admin                    (admin / admin123)`);
        console.log(`  Administration       : ${baseUrl}/administration           (director / director123)`);
        if (attQr?.token) {
          console.log(`  Staff Attendance QR  : ${scanBase}/attendance/${encodeURIComponent(attQr.token)} (Shift start: ${attQr.shiftStartTime})`);
        }
        for (const t of tablesRes.rows) {
          const tok = t.current_qr_token || t.qr_slug;
          console.log(`  ${t.label} iPad (QR) : ${scanBase}/ipad/${encodeURIComponent(t.qr_slug)}`);
          console.log(`  ${t.label} Guest QR  : ${scanBase}/table/${encodeURIComponent(tok)}`);
        }
        console.log('Run `npm run links` anytime to print all links + scannable terminal QR codes.');
        console.log('=======================\n');
      } catch {
        // Keep startup quiet if link lookup fails
      }
    })();
  }
});

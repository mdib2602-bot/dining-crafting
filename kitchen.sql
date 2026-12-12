BEGIN;

ALTER TABLE orders ADD COLUMN estimate_minutes int NOT NULL DEFAULT 1 CHECK (estimate_minutes > 0);
ALTER TABLE orders ADD COLUMN started_at timestamptz;
ALTER TABLE orders ADD COLUMN ready_at timestamptz;
ALTER TABLE orders ADD COLUMN completion_status text CHECK (completion_status IN ('early', 'on_time', 'late'));

CREATE TABLE menu_variants (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_key text NOT NULL,
  category text NOT NULL,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  size text NOT NULL,
  price integer NOT NULL CHECK (price >= 0),
  unit_cost_minor integer NOT NULL DEFAULT 0 CHECK (unit_cost_minor >= 0),
  calories integer NOT NULL DEFAULT 0 CHECK (calories >= 0),
  protein_g integer NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
  fiber_g integer NOT NULL DEFAULT 0 CHECK (fiber_g >= 0),
  minutes integer NOT NULL CHECK (minutes > 0),
  capacity integer NOT NULL CHECK (capacity > 0),
  stock integer NOT NULL CHECK (stock >= 0),
  meal_role text NOT NULL DEFAULT 'main' CHECK (meal_role IN ('main', 'side', 'drink', 'extra')),
  craft_base text,
  sort_order integer NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE menu_addons (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  price integer NOT NULL CHECK (price >= 0),
  unit_cost_minor integer NOT NULL DEFAULT 0 CHECK (unit_cost_minor >= 0),
  calories integer NOT NULL DEFAULT 0 CHECK (calories >= 0),
  protein_g integer NOT NULL DEFAULT 0 CHECK (protein_g >= 0),
  fiber_g integer NOT NULL DEFAULT 0 CHECK (fiber_g >= 0),
  section text NOT NULL DEFAULT 'extra',
  minutes integer NOT NULL DEFAULT 0 CHECK (minutes >= 0),
  craft_bases text[] NOT NULL DEFAULT '{}',
  sort_order integer NOT NULL DEFAULT 0,
  deleted_at timestamptz,
  active boolean NOT NULL DEFAULT true
);

ALTER TABLE order_items ADD COLUMN variant_id int REFERENCES menu_variants(id);

CREATE TABLE staff_accounts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  username text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('kitchen', 'cashier', 'admin', 'administration')),
  passcode_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inventory_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL UNIQUE,
  sku text NOT NULL UNIQUE,
  product_type text NOT NULL DEFAULT 'General',
  unit text NOT NULL DEFAULT 'portions',
  storage_quantity integer NOT NULL DEFAULT 0 CHECK (storage_quantity >= 0),
  reorder_level integer NOT NULL DEFAULT 15 CHECK (reorder_level >= 0),
  variant_id int UNIQUE REFERENCES menu_variants(id),
  deleted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stock_movements (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inventory_item_id bigint REFERENCES inventory_items(id),
  variant_id int REFERENCES menu_variants(id),
  movement_type text NOT NULL CHECK (movement_type IN ('restock', 'transfer_to_kitchen', 'order_deduction', 'adjustment', 'waste')),
  storage_delta integer NOT NULL DEFAULT 0,
  kitchen_delta integer NOT NULL DEFAULT 0,
  reason text NOT NULL DEFAULT '',
  performed_by text NOT NULL DEFAULT 'system',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_attendance (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  staff_id bigint NOT NULL REFERENCES staff_accounts(id),
  shift_date date NOT NULL DEFAULT CURRENT_DATE,
  clock_in timestamptz NOT NULL DEFAULT now(),
  clock_out timestamptz,
  status text NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'late', 'off_duty')),
  notes text NOT NULL DEFAULT ''
);

CREATE TABLE customer_reviews (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_id bigint REFERENCES dining_tables(id),
  session_id bigint REFERENCES dining_sessions(id),
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  food_rating integer NOT NULL CHECK (food_rating BETWEEN 1 AND 5),
  service_rating integer NOT NULL CHECK (service_rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO dining_tables (label, qr_slug, current_qr_token) VALUES
('Table 01', 'table-01', 'table-01'),
('Table 02', 'table-02', 'table-02'),
('Table 03', 'table-03', 'table-03');

INSERT INTO table_qr_tokens (token, table_id)
SELECT current_qr_token, id FROM dining_tables;

INSERT INTO menu_variants (item_key, category, name, description, size, price, calories, protein_g, fiber_g, minutes, capacity, stock, meal_role) VALUES
('chicken-sandwich', 'Sandwiches', 'Grilled chicken sandwich', 'Char-grilled herb chicken, crisp greens, and garlic aioli on toasted brioche.', 'Regular', 18000, 520, 34, 4, 6, 2, 40, 'main'),
('chicken-sandwich', 'Sandwiches', 'Grilled chicken sandwich', 'Double-cut char-grilled herb chicken with toasted brioche and herb slaw.', 'Large', 22000, 710, 46, 5, 8, 2, 40, 'main'),
('crispy-fries', 'Sides', 'Crispy fries', 'Hand-cut golden potatoes tossed in rosemary sea salt.', 'Regular', 7000, 320, 4, 4, 5, 2, 40, 'side'),
('crispy-fries', 'Sides', 'Crispy fries', 'Generous sharing portion of rosemary sea-salt golden fries.', 'Large', 10500, 480, 6, 6, 6, 2, 35, 'side'),
('margherita-pizza', 'Pizza', 'Wood-fired Margherita', 'San Marzano tomato, fresh buffalo mozzarella, and sweet basil.', 'Medium', 24000, 680, 28, 5, 9, 2, 30, 'main'),
('margherita-pizza', 'Pizza', 'Wood-fired Margherita', '14-inch stone-baked sourdough crust with mozzarella and basil.', 'Large', 31000, 940, 39, 7, 11, 2, 25, 'main'),
('pepperoni-pizza', 'Pizza', 'Herb Pepperoni Pizza', 'Crisp beef pepperoni, aged provolone, oregano, and chili honey.', 'Medium', 27500, 790, 34, 4, 10, 2, 25, 'main'),
('pepperoni-pizza', 'Pizza', 'Herb Pepperoni Pizza', '14-inch stone-baked crust loaded with crisp pepperoni and honey.', 'Large', 35000, 1080, 47, 6, 12, 2, 20, 'main'),
('brisket-melt', 'Sandwiches', 'Smoked Brisket Melt', 'Slow-braised brisket, caramelized onions, and aged cheddar.', 'Regular', 21500, 640, 38, 3, 7, 2, 30, 'main'),
('brisket-melt', 'Sandwiches', 'Smoked Brisket Melt', 'Extra brisket and melted cheddar on artisan sourdough.', 'Large', 26500, 860, 52, 4, 8, 2, 24, 'main'),
('halloumi-bites', 'Appetizers', 'Crispy Halloumi Bites', 'Golden fried Cypriot halloumi with pomegranate glaze and mint.', 'Regular', 14500, 390, 18, 2, 5, 3, 35, 'extra'),
('halloumi-bites', 'Appetizers', 'Crispy Halloumi Bites', 'Table-sized platter of crispy halloumi and pomegranate glaze.', 'Shareable', 21000, 580, 27, 3, 6, 2, 25, 'extra'),
('garlic-focaccia', 'Appetizers', 'Roasted Garlic Focaccia', 'Warm rosemary focaccia brushed with roasted garlic olive oil.', 'Regular', 11000, 290, 8, 3, 4, 4, 40, 'extra'),
('herb-salad', 'Sides', 'Charred Herb Salad', 'Baby greens, roasted chickpeas, cucumber, and lemon vinaigrette.', 'Regular', 9500, 190, 6, 7, 3, 4, 35, 'side'),
('mint-lemonade', 'Drinks', 'Mint Lemonade', 'Freshly pressed lemon, crushed garden mint, and cane syrup.', 'Regular', 6500, 110, 0, 1, 2, 6, 60, 'drink'),
('mint-lemonade', 'Drinks', 'Mint Lemonade', 'Tall chilled pitcher glass of fresh mint lemonade.', 'Large', 8500, 160, 0, 1, 2, 6, 50, 'drink'),
('peach-iced-tea', 'Drinks', 'Sparkling Peach Iced Tea', 'Cold-brewed black tea infused with white peach and soda.', 'Regular', 7000, 95, 0, 0, 2, 6, 55, 'drink'),
('peach-iced-tea', 'Drinks', 'Sparkling Peach Iced Tea', 'Tall sparkling peach iced tea over clear ice.', 'Large', 9000, 140, 0, 0, 2, 6, 45, 'drink');

INSERT INTO menu_addons (name, price, calories, protein_g, fiber_g) VALUES
('Extra Buffalo Mozzarella', 3500, 110, 7, 0),
('Avocado & Chickpea Topping', 3000, 95, 3, 5),
('Charred Herb Chicken Boost', 5500, 160, 24, 0),
('Roasted Garlic Aioli', 1500, 90, 0, 0);

UPDATE menu_variants SET unit_cost_minor = ROUND(price * 0.35);

INSERT INTO staff_accounts (name, username, role, passcode_hash) VALUES
('Chef Mira', 'kitchen', 'kitchen', 'cb44a363e590786927af2fd397c3a367:b023e3620903f8a6faee7a56e5999a5b796ec7af5d057ee55096755c0f7d9da3b773df2b174b50acd8e634dbd4f776aa8169a22d0fa0473d6106bcf4ff1cc0e5'),
('Samira Frontdesk', 'cashier', 'cashier', 'f4ffb85ce995bcfed4ba5356ce976afb:60aed3ec75ea5b217699931e61b1147e1d7725132fbef4ebcb992611f64594c39457164a672acd0736625d899c783c8d950973e3859e4d7027242e140136089a'),
('Tariq Admin', 'admin', 'admin', '4f8bf193c3849e4168204cc7737660e4:9ea41a9bed9af0a63b94c5a817b55dd84db6b83c3dcaa611ed9b2f5528960ee914eb91dbb36ce23a4a017801f7041aaa4a5d1c89f33921f8b2fe3db761fe5a21'),
('Leyla Operations', 'director', 'administration', '22161db049dbf12d4f1dbd52fb57bba5:de7739b5ca8d1fab93f80b25de7ccfb7118feb831ab6fe511038133cb86d9c918b9554a0cec0b425c467a03f5756a05350fa1c645b95d106e2b20aa455983d15');

INSERT INTO inventory_items (name, sku, unit, storage_quantity, reorder_level, variant_id)
SELECT name || ' (' || size || ')', 'SKU-' || LPAD(id::text, 3, '0'), 'portions', 80, 15, id
FROM menu_variants;

INSERT INTO inventory_items (name, sku, product_type, unit, storage_quantity, reorder_level, variant_id) VALUES
('Cold-Pressed Olive Oil', 'RAW-OIL-01', 'Oils & Sauces', 'liters', 24, 6, NULL),
('Stoneground Pizza Flour', 'RAW-FLR-02', 'Dry Goods & Breads', 'kg', 95, 25, NULL);

INSERT INTO stock_movements (inventory_item_id, variant_id, movement_type, storage_delta, kitchen_delta, reason, performed_by)
SELECT id, variant_id, 'restock', storage_quantity, COALESCE((SELECT stock FROM menu_variants m WHERE m.id = inventory_items.variant_id), 0), 'Initial opening stock', 'system'
FROM inventory_items;

INSERT INTO staff_attendance (staff_id, shift_date, clock_in, status, notes)
SELECT id, CURRENT_DATE, now() - interval '2 hours', 'present', 'Scheduled opening shift'
FROM staff_accounts;

INSERT INTO customer_reviews (table_id, rating, food_rating, service_rating, comment, status) VALUES
(1, 5, 5, 5, 'Wood-fired Margherita arrived crisp and hot, and ordering from two phones was effortless.', 'reviewed'),
(2, 4, 5, 4, 'Great halloumi bites and mint lemonade. Kitchen timing estimate was spot on.', 'new'),
(1, 5, 4, 5, 'Loved seeing calories and protein for each size in the meal builder.', 'new');

COMMIT;

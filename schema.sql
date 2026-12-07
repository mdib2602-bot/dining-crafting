BEGIN;

CREATE TABLE dining_tables (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    label text NOT NULL UNIQUE,
    qr_slug text NOT NULL UNIQUE,
    current_qr_token text NOT NULL UNIQUE,
    assigned_party text NOT NULL DEFAULT '',
    qr_rotated_at timestamptz NOT NULL DEFAULT now(),
    active boolean NOT NULL DEFAULT true
);

CREATE TABLE table_qr_tokens (
    token text PRIMARY KEY,
    table_id bigint NOT NULL REFERENCES dining_tables(id),
    issued_at timestamptz NOT NULL DEFAULT now(),
    expired_at timestamptz
);

CREATE TABLE dining_sessions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    table_id bigint NOT NULL REFERENCES dining_tables(id),
    qr_token text,
    replacement_qr_token text,
    opened_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz,
    bill_requested_at timestamptz,
    bill_request_note text NOT NULL DEFAULT '',
    payment_confirmed_at timestamptz,
    CHECK (closed_at IS NULL OR closed_at >= opened_at)
);

CREATE UNIQUE INDEX one_open_session_per_table
    ON dining_sessions (table_id) WHERE closed_at IS NULL;

CREATE TABLE waitlist_entries (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    party_name text NOT NULL,
    party_size integer NOT NULL CHECK (party_size > 0),
    status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'seated', 'cancelled')),
    assigned_table_id bigint REFERENCES dining_tables(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE orders (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id bigint NOT NULL REFERENCES dining_sessions(id),
    qr_token text,
    device_id text NOT NULL DEFAULT '',
    request_id uuid NOT NULL,
    placed_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (session_id, request_id)
);

CREATE TABLE order_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id bigint NOT NULL REFERENCES orders(id),
    item_name text NOT NULL,
    portion_size text NOT NULL,
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_price_minor integer NOT NULL CHECK (unit_price_minor >= 0),
    meal_group text,
    addons_summary text NOT NULL DEFAULT ''
);

CREATE INDEX order_items_by_order ON order_items (order_id);

CREATE TABLE payments (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id bigint NOT NULL REFERENCES dining_sessions(id),
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    method text NOT NULL CHECK (method IN ('cash', 'card', 'mobile', 'apple_pay')),
    note text NOT NULL DEFAULT '',
    recorded_by text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX payments_by_session ON payments (session_id);

CREATE VIEW session_bill_totals AS
SELECT s.id AS session_id,
       COALESCE((SELECT SUM(i.quantity::bigint * i.unit_price_minor)
                 FROM orders o
                 JOIN order_items i ON i.order_id = o.id
                 WHERE o.session_id = s.id), 0) AS total_minor,
       COALESCE((SELECT SUM(p.amount_minor)
                 FROM payments p
                 WHERE p.session_id = s.id), 0) AS paid_minor
FROM dining_sessions s;

COMMIT;

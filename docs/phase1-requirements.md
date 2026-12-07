# DineCraft — Phase 1 Software Requirements Specification

> **Note:** This specification has been updated to reflect the approved replaceable-QR and first-order session-creation workflow across all five views, all 59 feature entries, shared data rules, diagrams, acceptance tests, and semester milestones. *(Note on source baseline: no pre-existing external graduation-report document was present in the workspace, so the section structure, 59 feature IDs `C-01`–`C-15`, `K-01`–`K-08`, `P-01`–`P-12`, `A-01`–`A-12`, `M-01`–`M-12`, and diagram numbers are formatted as a complete, self-contained Phase 1 baseline ready to paste into the report.)*

---

## 1. Project Scope, Vision, and Engineering Principles

### 1.1 System Purpose
DineCraft is a full-stack restaurant operations platform connecting table-side guest ordering, kitchen preparation timing, cashier billing and checkout, administrative catalog/QR management, and executive operations reporting through one shared backend and relational database.

### 1.2 Core Architectural & Software Engineering Principles
- **Separation of Concerns & Role Isolation:** Five independent web views (`Customer`, `Kitchen`, `Cashier and Payment`, `Admin`, and `Administration`) operate on distinct routes and layouts. The Customer view exposes zero staff navigation, links, or controls. Admin configuration and Administration reporting remain strictly separated.
- **Transactional Integrity & Concurrency Control:** All state-mutating operations (session creation on first accepted order, stock deduction, payment recording, session closure, and QR token rotation) execute inside ACID database transactions using row-level locking (`SELECT ... FOR UPDATE`) and uniqueness constraints so concurrent requests never corrupt bills or inventory.
- **Idempotency & Fault Tolerance:** Order submissions, kitchen preparation starts, and session closures carry idempotency semantics so network retries never create duplicate orders, double-deduct stock, or rotate a table's QR token twice.
- **Commit-Before-Broadcast Consistency:** Real-time Socket.IO events are emitted only **after** a database transaction commits, preventing phantom UI updates on rollback. Reconnecting clients reload authoritative state from REST endpoints.
- **Boundary-Value & Acceptance Verification:** Timing windows, concurrency races, role boundaries, and expired-QR isolation are verified through repeatable acceptance tests.

### 1.3 Five Independent Views & Routes

| Route | View | Primary Responsibility | Access Control |
|---|---|---|---|
| `/table/:qrToken` | **Customer** | Immediate QR menu access, nutrition/meal builder, device cart, shared bill, order status, and bill request | Public via current active `qr_token` only; zero staff UI |
| `/kitchen` | **Kitchen** | Order ticket queue, atomic stock deduction, batch countdown, and traffic-light timing | Authenticated role: `kitchen` |
| `/cashier` | **Cashier and Payment** | Table status, seating/waitlist assignment, bill requests, split/full payments, Close Session + QR rotation, and Order History | Authenticated role: `cashier` |
| `/admin` | **Admin** | Menu, prices, nutrition, preparation settings, stable table & replaceable QR token management, and staff accounts | Authenticated role: `admin` |
| `/administration` | **Administration** | Storage stock, inventory movements, consumption reports, Order History, automatic Profit & Loss, attendance, and reviews | Authenticated role: `administration` |

---

## 2. Approved QR Entry, Dining Session, and Checkout Workflow

1. **Immediate QR Menu Access:** Scanning a table's current QR token opens the Customer menu immediately, even when the table has no active dining session. Guests can browse categories, inspect nutrition, customize meals, and build a cart without cashier approval, a waiting screen, or a separate visit code.
2. **Session Creation on First Accepted Order:** The first valid, accepted order for a table's current QR token automatically creates the dining session and its shared bill. Browsing, building a cart, seating/waitlist assignment, and rejected orders leave the table without an open session.
3. **Independent Carts, Simultaneous First Orders & Idempotent Retries:** Each guest device maintains an independent cart. Valid orders from multiple devices scanning the same current QR token attach to the same active session and shared bill. If two valid first orders arrive simultaneously for a table with no open session, the backend serializes table access (`FOR UPDATE` + partial unique index on open sessions), creates **one** session and **one** shared bill, and records both orders once. Retrying an identical submission (`request_id`) returns confirmation without duplicating the order.
4. **Commit-Before-Broadcast Socket.IO Updates:** Each confirmed order and its billing effect are committed to the database before Socket.IO emits updates. Kitchen receives the new ticket, joined guest devices on that QR/session receive the updated shared bill, and Cashier receives the updated table balance. Reconnecting clients automatically reload the latest state from the API.
5. **Guest-Initiated Checkout & Payment Options:** Guests decide when to request the bill (`Bring the bill`), alerting the Cashier so a waiter can deliver the itemized bill. Checkout supports partial/split payments, payment confirmation locking (stopping new orders once payment is confirmed), and Apple Pay when configured (clearly labeled when running as a demo simulation).
6. **Paid Session Closure & Automatic QR Replacement:** Once the bill is fully paid (and kitchen tickets completed), the cashier selects **Close Session**. Inside one atomic transaction, the system closes the session, preserves the paid bill in Order History, expires the old QR token, and generates and displays a new QR token on the table iPad. Retrying **Close Session** for the already-closed session is idempotent and keeps the exact same replacement QR token without rotating again.
7. **Next Party Isolation & Expired QR Handling:** The next party scans the new QR token on the table iPad to open the menu immediately; their first accepted order creates a fresh session and empty bill. Scanning or refreshing an expired QR token displays a clear prompt instructing guests to scan the current QR code on the table iPad. Delayed orders, retries, service/bill requests, payment actions, and Socket.IO subscriptions tied to the expired QR or closed session are rejected and cannot affect the new party's session or bill.

---

## 3. Feature Catalog (59 Agreed Features Across Five Views)

### 3.1 Customer View (`C-01` – `C-15`)

| ID | Feature | Requirement Specification |
|---|---|---|
| **C-01** | **Immediate QR Menu Access & Expired QR Prompt** | Scanning the table's current replaceable QR opens the Customer menu immediately with no cashier approval, waiting screen, or visit code. If the QR token is expired, display a clear prompt to scan the current QR code on the table iPad. |
| **C-02** | **Photo-Led Category Browsing** | Provide mobile-friendly browsing across Pizza, Sandwiches, Appetizers, Sides, and Drinks using replaceable imagery via `public/menu-images.json`. |
| **C-03** | **Serving Size & Nutrition Display** | Display price, calories, protein, and fiber for the selected serving size on every food card and recalculate all four when size changes. |
| **C-04** | **Interactive Meal Builder & Ingredient Customization** | Allow guests to combine mains, sides, drinks, appetizers, and ingredient add-ons with live recalculation of total price, calories, protein, and fiber. |
| **C-05** | **Independent Device Cart & First-Order Session Creation** | Maintain an independent cart per device. Browsing, cart edits, and rejected orders do not create a session. The first accepted order automatically creates the dining session and shared bill, safely handling simultaneous first orders from multiple phones and idempotent retries. |
| **C-06** | **Live Shared Table Bill & Scoped Sync** | Display confirmed orders from all devices in the active session on one shared bill updated via Socket.IO only after database commit; reload state on reconnect; isolate from expired QR tokens and closed sessions. |
| **C-07** | **Live Order Preparation Status** | Show each confirmed order's kitchen progress (`Waiting to start`, preparing, `Ready`) in real time. |
| **C-08** | **Guest-Initiated Bill Request (`Bring the bill`)** | Allow guests to request the itemized bill at any time with an optional note, alerting the Cashier for waiter delivery. |
| **C-09** | **Apple Pay Checkout (When Configured)** | Offer Apple Pay when enabled by server configuration; clearly label any demo simulation so guests know no live charge is processed. |
| **C-10** | **Post-Payment Order Lock Notice** | Once payment is confirmed for the active session, disable further ordering and notify guests that the session is locked for checkout. |
| **C-11** | **Automatic Session-End Reset** | When the cashier closes the paid session, clear device cart state and transition the table iPad automatically to the newly generated QR welcome screen. |
| **C-12** | **Out-of-Stock & Validation Feedback** | Indicate unavailable items and show clear API error banners with a one-tap **Retry** action. |
| **C-13** | **Dietary & Allergen / Portion Clarity** | Present clear portion labels (`Regular`, `Medium`, `Large`, `Shareable`) and concise dish descriptions on cards. |
| **C-14** | **Table Feedback & Rating Submission** | Allow guests to submit overall, food, and service ratings with optional comments linked to the table/session. |
| **C-15** | **Strict Customer UI Isolation** | Guarantee zero staff links, tabs, login controls, or dashboards anywhere in the Customer layout or routes. |

### 3.2 Kitchen View (`K-01` – `K-08`)

| ID | Feature | Requirement Specification |
|---|---|---|
| **K-01** | **Role-Protected Kitchen Queue** | Require `kitchen` role authentication for `/kitchen`, `/api/kitchen/*`, and Socket.IO `staff:kitchen` subscriptions. |
| **K-02** | **Real-Time Ticket Arrival** | Receive new confirmed orders via Socket.IO immediately after database commit with table label, items, sizes, meal groups, and add-ons. |
| **K-03** | **Sequential Batch Time Estimation** | Compute `estimate_minutes` from item, serving size, quantity, and batch capacity using $\sum \lceil \text{quantity} / \text{capacity} \rceil \times \text{minutes}$. |
| **K-04** | **Atomic Stock Deduction on Start** | Display new orders as `Waiting to start` (`gray`). Start countdown only after atomic stock deduction succeeds; on failure, roll back, keep waiting, and display the reason. |
| **K-05** | **Idempotent Start Retry** | Retrying `Start preparation` on an already-started order preserves the original `started_at` timestamp and deducts stock only once. |
| **K-06** | **Deadline & Traffic-Light Countdown** | Calculate deadline as `started_at + estimate_minutes`. Display `On track` (`green`, $> 120\text{s}$ left), `Due soon` (`yellow`, $0\text{s}$ to $120\text{s}$ left inclusive), and `Overdue` (`red`, $< 0\text{s}$). |
| **K-07** | **Ready Classification Storage** | Marking an order `Ready` stops the countdown and stores `Ready early` ($> 2\text{ min}$ before deadline), `Ready on time` (exactly $2\text{ min}$ before deadline through deadline inclusive), or `Ready late` (after deadline). |
| **K-08** | **Live Portion Stock Visibility** | Show remaining kitchen portion stock alongside ticket line items so kitchen staff spot shortages before starting tickets. |

### 3.3 Cashier and Payment View (`P-01` – `P-12`)

| ID | Feature | Requirement Specification |
|---|---|---|
| **P-01** | **Live Table & Session Dashboard** | Display all active tables with stable `table_id`, current QR status, assigned party/seating status, and active session status (`Idle / Menu Ready` before first order vs. `Active Session` once the first accepted order commits). |
| **P-02** | **Seating & Waitlist Assignment** | Allow hosts/cashiers to manage waitlist entries and assign a seated party to a table without blocking QR menu browsing; dining session creation still occurs on the first accepted order. |
| **P-03** | **Incoming Bill Request Alerts** | Highlight guest `Bring the bill` alerts in real time via Socket.IO with timestamp, table label, balance due, and guest notes for waiter delivery. |
| **P-04** | **Itemized Shared Bill Inspection** | Display every confirmed order line item across all devices in the session with quantities, sizes, add-ons, unit prices, and kitchen readiness status. |
| **P-05** | **Full & Partial / Split Payment Recording** | Record cash, card, mobile, and Apple Pay payments (including partial and multi-method split payments) tied to the validated active `session_id`. |
| **P-06** | **Payment Confirmation Order Lock** | Automatically confirm payment (`payment_confirmed_at`) once collected payments cover the bill total, stopping further customer orders for that session. |
| **P-07** | **Apple Pay Status Visibility** | Display guest-completed Apple Pay (or clearly labeled demo simulation) payments on the session ledger in real time. |
| **P-08** | **Pre-Closure Safety Checks** | Prevent closing a session while unpaid balance remains or unready kitchen orders are still in progress, displaying clear reasons. |
| **P-09** | **Close Session & Automatic QR Rotation** | When the bill is fully paid and the cashier selects **Close Session**, atomically close the session, archive the paid bill in history, expire the old QR token, and push a new replacement QR token to the table iPad. Retrying closure keeps the same replacement QR token. |
| **P-10** | **Table iPad QR Sync Notification** | Emit a targeted update to the table iPad display on session closure so the replacement QR appears automatically for the next party. |
| **P-11** | **Order History (Cashier)** | Provide a searchable/filterable **Order History** view of closed and paid sessions with itemized orders, payment methods, timestamps, and totals. |
| **P-12** | **Role-Protected Cashier Access** | Require `cashier` role authentication for `/cashier`, `/api/cashier/*`, and Socket.IO `staff:cashier` subscriptions. |

### 3.4 Admin View (`A-01` – `A-12`)

| ID | Feature | Requirement Specification |
|---|---|---|
| **A-01** | **Stable Table & Replaceable QR Token Management** | Maintain a stable `table_id` per dining table with one current, replaceable `qr_token`. Support viewing/displaying the current QR for table iPads, printing/exporting QR SVGs, viewing token rotation status, and manual emergency rotation when needed. |
| **A-02** | **Menu Item & Category Management** | Create, edit, and activate/hide menu items across Pizza, Sandwiches, Appetizers, Sides, and Drinks. |
| **A-03** | **Serving Size & Pricing Configuration** | Manage multiple serving sizes per dish and update prices in minor currency units. |
| **A-04** | **Nutrition Profile Management** | Configure calories, protein (`g`), and fiber (`g`) per menu variant and per ingredient add-on. |
| **A-05** | **Ingredient Add-On & Meal Slot Configuration** | Manage Meal Builder slots (`main`, `side`, `drink`, `extra`) and customizable ingredient add-ons. |
| **A-06** | **Kitchen Preparation & Batch Capacity Settings** | Configure preparation `minutes` and batch `capacity` per item and serving size to drive kitchen estimates. |
| **A-07** | **Menu Photo Configuration** | Preserve hero, default, category, and per-item photo mapping through `public/menu-images.json`. |
| **A-08** | **Dining Table CRUD** | Create new tables, rename table labels, and enable/disable tables while keeping historical `table_id` links intact. |
| **A-09** | **Staff Account Directory & Creation** | Create staff accounts with salted scrypt-hashed passcodes and assign one of the four staff roles (`kitchen`, `cashier`, `admin`, `administration`). |
| **A-10** | **Staff Role, Activation & Passcode Updates** | Enable/disable staff accounts, update roles, and reset passcodes with a safeguard preventing lockout of the last active admin. |
| **A-11** | **Payment & Feature Configuration** | Control Apple Pay availability and explicit demo-simulation labeling flags via server configuration. |
| **A-12** | **Role-Protected Admin Access** | Require `admin` role authentication for `/admin`, `/api/admin/*`, and Socket.IO `staff:admin` subscriptions, separate from Administration reporting. |

### 3.5 Administration View (`M-01` – `M-12`)

| ID | Feature | Requirement Specification |
|---|---|---|
| **M-01** | **Storage Inventory Registry** | Track back-of-house storage stock (`inventory_items`) for both menu-linked portions and raw ingredients with SKU and units. |
| **M-02** | **Storage-to-Kitchen Stock Transfers** | Transfer stock atomically from back-of-house storage to kitchen portion stock (`menu_variants.stock`) with validation. |
| **M-03** | **Restock, Waste & Adjustment Movements** | Record supplier restocks, spoilage/waste deductions, and manual stock count adjustments. |
| **M-04** | **Stock Movements Audit Ledger** | Maintain an immutable audit trail (`stock_movements`) capturing automatic kitchen `order_deduction` events alongside manual restocks, transfers, and waste. |
| **M-05** | **Low-Stock Reorder Alerts** | Flag items at or below `reorder_level` so operations staff replenish storage before kitchen stockouts occur. |
| **M-06** | **Consumption Reports** | Aggregate portions ordered, revenue, and stock remaining per menu item and category. |
| **M-07** | **Kitchen SLA & Timing Performance Report** | Summarize `Ready early`, `Ready on time`, and `Ready late` counts per dish/period using the exact two-minute timing window. |
| **M-08** | **Staff Attendance Tracking** | Record staff shift check-ins (`present`, `late`), clock-outs (`off_duty`), and shift notes. |
| **M-09** | **Customer Reviews & Moderation** | Review guest ratings (overall, food, service) and comments with status filtering (`new`, `reviewed`, `archived`). |
| **M-10** | **Order History (Administration)** | Inspect historical completed orders, sessions, line items, and fulfillment outcomes across dates and tables for operational auditing. |
| **M-11** | **Automatic Profit & Loss (P&L) Reporting** | Automatically compute revenue (from confirmed payments/orders), cost of goods sold (from ingredient/portion unit costs and stock deductions/waste), operating expenses, gross margin, and net profit/loss over selectable periods. |
| **M-12** | **Role-Protected Administration Access** | Require `administration` role authentication for `/administration`, `/api/administration/*`, and Socket.IO `staff:administration` subscriptions, separate from Admin configuration. |

---

## 4. Shared Data Model & Integrity Rules

- **Stable Table Identity + Replaceable QR Token:**
  - `dining_tables`: `id` (stable primary key), `label`, `active`, `current_qr_token` (UUID/opaque token, unique), `qr_rotated_at`.
  - `table_qr_tokens` (or token history on `dining_sessions.qr_token`): records issued tokens, `issued_at`, `expired_at`, and `session_id` so expired tokens are explicitly recognized and rejected with an `"Expired QR — scan the current code on the table iPad"` response.
- **One Open Session Per Table (`one_open_session_per_table`):**
  - Partial unique index on `dining_sessions (table_id) WHERE closed_at IS NULL`.
  - `dining_sessions` stores `id`, `table_id`, `qr_token`, `opened_at`, `bill_requested_at`, `payment_confirmed_at`, `closed_at`, and `replacement_qr_token` (ensuring idempotent **Close Session** retries return the exact same replacement QR without rotating again).
- **Idempotent First-Order Creation & Order Submission:**
  - `orders` enforces `UNIQUE (qr_token, request_id)` (and `UNIQUE (session_id, request_id)`).
  - Inside `POST /api/table/:qrToken/orders`:
    1. `BEGIN` transaction and `SELECT ... FROM dining_tables WHERE current_qr_token = $1 FOR UPDATE`. If not found, check expired tokens and return `410 Gone` (`"This QR code has expired. Please scan the current code on the table iPad."`).
    2. Look up open session (`closed_at IS NULL`). If found and `payment_confirmed_at IS NOT NULL`, return `409 Conflict`.
    3. If no open session exists, validate items/add-ons first (so invalid/rejected orders **never** create a session!), then create the dining session bound to `(table_id, current_qr_token)`.
    4. Check `(session_id, request_id)` idempotency; if already present, commit no-op and return `204`.
    5. Insert `orders` and `order_items`, `COMMIT`, and **only then** emit Socket.IO notifications.
- **Kitchen Timing Rule (Exact Two-Minute Window):**
  - For a deadline of `12:10:00`:
    - `12:07:59` (`remaining = 121s > 120s`) → `On track` (`green`) / `Ready early`
    - `12:08:00` (`remaining = 120s <= 120s`) → `Due soon` (`yellow`) / `Ready on time`
    - `12:10:00` (`remaining = 0s >= 0s`) → `Due soon` (`yellow`) / `Ready on time`
    - `12:10:01` (`remaining = -1s < 0s`) → `Overdue` (`red`) / `Ready late`

---

## 5. System Diagrams

### Diagram 1 — Five-View Architecture & Replaceable QR Access

```mermaid
flowchart LR
  iPad["Table iPad Display<br/>(Shows Current qr_token)"] -.->|Guests scan current QR| Cust["Customer View<br/>/table/:qrToken<br/>(Zero Staff Navigation)"]
  Cust -->|Immediate Menu + Cart<br/>Session on 1st Accepted Order| API["Express API + Socket.IO"]

  Staff["Staff Auth<br/>(Scrypt + Role Token)"] --> Kit["/kitchen (kitchen)"]
  Staff --> Cash["/cashier (cashier)"]
  Staff --> Adm["/admin (admin)"]
  Staff --> Ops["/administration (administration)"]

  Kit -->|staff:kitchen| API
  Cash -->|staff:cashier| API
  Adm -->|staff:admin| API
  Ops -->|staff:administration| API

  API -->|ACID Transactions| DB[("PostgreSQL<br/>Stable table_id +<br/>Replaceable qr_token")]
```

### Diagram 2 — Shared Ordering Sequence (Immediate Menu, Simultaneous First Orders, Commit-Before-Broadcast, Retry & Reconnect)

```mermaid
sequenceDiagram
  autonumber
  participant P1 as Phone 1 (/table/QR1)
  participant P2 as Phone 2 (/table/QR1)
  participant API as Express API
  participant DB as PostgreSQL (TX)
  participant IO as Socket.IO Server
  participant Cash as Cashier (/cashier)
  participant Kit as Kitchen (/kitchen)

  Note over P1,P2: Table has NO active session yet. Both phones scan current QR1 and browse immediately with independent carts.
  P1->>API: GET /api/table/QR1 (menu + status: no session yet)
  P2->>API: GET /api/table/QR1 (menu + status: no session yet)
  P1->>IO: subscribe:table (QR1)
  P2->>IO: subscribe:table (QR1)
  Cash->>IO: subscribe:staff (token, role="cashier")
  Kit->>IO: subscribe:staff (token, role="kitchen")

  Note over P1,P2: Simultaneous first orders arrive from Phone 1 and Phone 2
  par Phone 1 First Order
    P1->>API: POST /api/table/QR1/orders {requestId: R1, items}
    API->>DB: BEGIN + Lock dining_tables (current_qr_token = QR1) FOR UPDATE
    API->>DB: Validate items -> Create Session S1 (1st accepted order) -> INSERT Order O1
    DB-->>API: COMMIT O1 in S1
    API-->>P1: 204 Confirmed (sessionId: S1)
  and Phone 2 First Order (waits on row lock)
    P2->>API: POST /api/table/QR1/orders {requestId: R2, items}
    API->>DB: Acquires lock -> Finds open Session S1 -> INSERT Order O2 into S1
    DB-->>API: COMMIT O2 in S1
    API-->>P2: 204 Confirmed (sessionId: S1)
  end

  Note over API,Kit: Socket.IO broadcasts ONLY after each DB COMMIT succeeds
  API->>IO: emit table:changed -> room qr:QR1 (S1 shared bill)
  API->>IO: emit cashier:changed -> room staff:cashier
  API->>IO: emit kitchen:changed -> room staff:kitchen
  IO-->>P1: Reload shared bill (O1 + O2)
  IO-->>P2: Reload shared bill (O1 + O2)
  IO-->>Cash: Reload table balance (O1 + O2)
  IO-->>Kit: Reload tickets (O1, O2)

  Note over P1,DB: Retry of R1 counts once (idempotent)
  P1->>API: POST /api/table/QR1/orders {requestId: R1, items}
  API->>DB: UNIQUE (S1, R1) found -> No-Op
  API-->>P1: 204 Confirmed (no duplicate order)

  Note over P2,API: Reconnecting client reloads authoritative state
  P2->>IO: reconnect -> subscribe:table (QR1)
  P2->>API: GET /api/table/QR1 (latest orders & shared bill)
```

### Diagram 3 — Kitchen Stock Deduction & Two-Minute Timing State Diagram

```mermaid
stateDiagram-v2
  [*] --> WaitingToStart: Order committed\n(gray · ceil(qty/cap)*min)

  WaitingToStart --> WaitingToStart: Start failed (insufficient stock)\n409 kept waiting + reason shown
  WaitingToStart --> OnTrack: Atomic stock deduction + started_at\nremaining > 120s (e.g. 12:07:59 / 12:10:00)

  OnTrack --> OnTrack: Retry start (idempotent, preserves started_at)
  OnTrack --> DueSoon: 0s <= remaining <= 120s\n(12:08:00 .. 12:10:00 inclusive)
  DueSoon --> Overdue: remaining < 0s\n(12:10:01+ after deadline)

  OnTrack --> ReadyEarly: Mark ready (> 2 min left)\n12:07:59 -> Ready early
  DueSoon --> ReadyOnTime: Mark ready (<= 2 min left through deadline)\n12:08:00 & 12:10:00 -> Ready on time
  Overdue --> ReadyLate: Mark ready (after deadline)\n12:10:01 -> Ready late
```

### Diagram 4 — Guest Checkout, Paid Session Closure, QR Rotation & Old-Party Isolation

```mermaid
sequenceDiagram
  autonumber
  participant Old as Party 1 (QR1 / Session S1)
  participant iPad as Table iPad Display
  participant API as Express API + DB
  participant Cash as Cashier (/cashier)
  participant Next as Party 2 (QR2)

  Old->>API: POST /table/QR1/bill-request {sessionId: S1}
  API-->>Cash: Bill requested alert (waiter delivery)
  alt Split / Full Cashier Payment or Apple Pay
    Cash->>API: POST /cashier/tables/T1/payments {sessionId: S1, amount, method}
  end
  API->>API: payment_confirmed_at = now() -> Lock new orders for S1

  Cash->>API: POST /cashier/tables/T1/close {sessionId: S1}
  API->>API: TX: Close S1, save Order History, expire QR1, generate QR2
  API-->>iPad: table-ipad:changed -> Display new QR2 automatically
  API-->>Old: qr:QR1 expired -> Reset screen & prompt to scan current iPad QR

  Note over Cash,API: Retrying Close Session for S1 keeps the exact same QR2
  Cash->>API: Retry POST /cashier/tables/T1/close {sessionId: S1}
  API-->>Cash: 204 Idempotent (QR2 unchanged)

  Next->>API: GET /table/QR2 (menu opens immediately, no session yet)
  Next->>API: POST /table/QR2/orders (1st accepted order creates Session S2)
  Old->>API: Delayed order / bill-request / payment using QR1 or S1
  API-->>Old: 410 / 409 Rejected (Party 2 Session S2 unaffected)
```

---

## 6. Acceptance Tests

| Test ID | Target Requirements | Acceptance Criteria |
|---|---|---|
| **AT-01** | `C-01`, `C-05`, `P-01` | **Immediate Menu Access Before Session Exists:** Scanning the current QR on an idle table opens the full menu immediately with zero waiting screen or cashier approval. Browsing, modifying the cart, and submitting an invalid/rejected order leave the table with **no** dining session in the database. |
| **AT-02** | `C-05`, `C-06` | **Simultaneous First Orders from Two Phones:** Two phones scan the same current QR on an idle table, build independent carts, and submit valid first orders concurrently. Exactly **one** dining session and **one** shared bill are created, both orders are recorded once, and Socket.IO updates both phones, Kitchen, and Cashier only after DB commit. |
| **AT-03** | `C-05`, `C-06` | **Duplicate Submission & Reconnect Handling:** Retrying an identical order submission (`request_id`) returns success without creating a duplicate order or changing the bill total. Disconnecting and reconnecting a guest device reloads the authoritative shared bill and order status. |
| **AT-04** | `C-02`, `C-03`, `C-04` | **Size-Specific Nutrition & Meal Builder Recalculation:** All five categories (`Pizza`, `Sandwiches`, `Appetizers`, `Sides`, `Drinks`) are browsable on mobile. Changing serving size, meal options, or ingredient add-ons immediately recalculates price, calories, protein, and fiber. |
| **AT-05** | `K-03`, `K-04`, `K-05` | **Batch Estimation, Stock Failure & Idempotent Start:** Batch duration equals $\sum \lceil \text{qty}/\text{capacity} \rceil \times \text{minutes}$. Insufficient stock keeps the order in `Waiting to start` with the reason shown. Retrying a successful start preserves `started_at` and deducts stock once. |
| **AT-06** | `K-06`, `K-07` | **Exact Two-Minute Kitchen Timing Boundaries:** For a `12:10:00` deadline: `12:07:59` displays `On track` / records `Ready early`; `12:08:00` and `12:10:00` display `Due soon` / record `Ready on time`; `12:10:01` displays `Overdue` / records `Ready late`. |
| **AT-07** | `C-15`, `K-01`, `P-12`, `A-12`, `M-12` | **Role-Restricted Views & Customer Isolation:** All five routes open independently; Customer contains zero staff links/controls; unauthenticated requests return `401`; cross-role HTTP and Socket.IO subscription attempts return `403` / rejection; Admin and Administration remain separate. |
| **AT-08** | `C-08`, `C-09`, `C-10`, `P-05`, `P-06`, `P-11` | **Guest-Initiated Checkout, Split Payment & Order Lock:** `Bring the bill` alerts Cashier; Apple Pay is clearly labeled when in demo simulation; split/full payments confirm checkout, lock new orders (`409`), and record the bill for Order History. |
| **AT-09** | `P-09`, `P-10`, `A-01`, `C-11` | **Paid Closure & Automatic QR Replacement:** Clicking **Close Session** on a fully paid table closes the session, preserves the paid bill in Cashier and Administration Order History, expires the old QR token, and displays a new QR token on the table iPad. Retrying **Close Session** keeps the exact same replacement QR. |
| **AT-10** | `C-01`, `C-06`, `P-09`, `A-01` | **Expired QR & Old-Party Isolation After Reuse:** The next party scans the new QR to open the menu immediately and starts a fresh session on their first accepted order. Scanning the expired QR prompts guests to scan the current iPad code. Delayed orders, retries, bill requests, payments, and Socket.IO subscriptions from the previous party are rejected and cannot affect the new party's bill. |
| **AT-11** | `M-01`–`M-11` | **Administration Operations, Order History & Automatic P&L:** Kitchen order deductions appear in `stock_movements`, closed bills appear in Administration Order History, and automatic Profit & Loss reflects collected revenue, cost of goods/waste, and net margin. |

---

## 7. Semester Delivery Timeline & Milestones

| Milestone | Semester Window | Deliverables & Verification Gates |
|---|---|---|
| **Milestone 1 — Phase 1 Specification & Domain Model** | Weeks 1–3 | Finalize 59-feature catalog, replaceable-QR & first-order session lifecycle, relational schema (`dining_tables`, `dining_sessions`, `orders`, `payments`, `inventory_items`, `stock_movements`), role matrix, and system diagrams (`Diagrams 1–4`). |
| **Milestone 2 — Core Customer QR & Shared Ordering** | Weeks 4–6 | Implement `/table/:qrToken` immediate menu access, 5 categories, per-size nutrition, Meal Builder + add-ons, independent device carts, transactional first-order session creation, and commit-before-broadcast Socket.IO sync (`AT-01`–`AT-04`). |
| **Milestone 3 — Kitchen Timing & Cashier Checkout** | Weeks 7–10 | Implement `/kitchen` batch estimation, atomic stock deduction, exact two-minute timing window, `/cashier` seating/waitlist assignment, bill requests, split payments, Apple Pay (with demo label), Order History, and **Close Session** with idempotent QR rotation (`AT-05`, `AT-06`, `AT-08`, `AT-09`, `AT-10`). |
| **Milestone 4 — Admin, Administration & P&L** | Weeks 11–13 | Implement `/admin` menu/nutrition/prep/table QR/staff management and `/administration` storage stock, stock movements, consumption & SLA reports, attendance, reviews, Order History, and automatic Profit & Loss (`AT-07`, `AT-11`). |
| **Milestone 5 — Hardening, Acceptance Testing & Report Finalization** | Weeks 14–16 | Execute full automated acceptance suite (`AT-01`–`AT-11`), mobile/tablet usability checks, security & concurrency regression testing, and final graduation report package. |

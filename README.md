# DineCraft

Full-stack restaurant ordering, kitchen display, cashier & payments, admin catalog/QR/staff management, and administration operations console.

## Routes

- `/table/:tableCode` — Customer QR entry, photo-led menu (`Pizza`, `Sandwiches`, `Appetizers`, `Sides`, `Drinks`), per-size nutrition (`calories`, `protein`, `fiber`), live Meal Builder, per-device cart, live order status, shared table bill, and bill request (no staff navigation).
- `/kitchen` — Role-protected Kitchen queue, stock deduction on preparation start, batch countdown, traffic-light timing (`gray`, `green`, `yellow`, `red`), and early/on-time/late recording.
- `/cashier` — Role-protected Cashier & payment console for table sessions, bill requests, itemized bills, partial/full payments, and session closure.
- `/admin` — Role-protected Admin console for menu items, prices, nutrition, prep settings, scannable table QR codes, and staff accounts.
- `/administration` — Role-protected Administration console for storage inventory, stock movements, consumption reports, staff attendance, and customer reviews.

## Run locally

Requires Node.js 22+, PostgreSQL, and a database named `dinecraft`.

1. Run `npm ci`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `STAFF_KEY`.
3. Run `psql "<DATABASE_URL>" -v ON_ERROR_STOP=1 -f schema.sql -f kitchen.sql`.
4. Run `npm run api` and, in a second terminal, `npm run dev`.

### Seeded staff accounts

| Role | Username | Passcode |
|---|---|---|
| `kitchen` | `kitchen` | `kitchen123` |
| `cashier` | `cashier` | `cashier123` |
| `admin` | `admin` | `admin123` |
| `administration` | `director` | `director123` |

## Recipes & automatic stock use

Open **Admin → Recipes** (`/admin/recipes`) or **Administration → Recipes** and give each dish, craft base and craft ingredient a recipe: the raw supplies it uses (for example `150 g` of Chicken Breast per portion; ingredients are per serving). When the kitchen presses **Start preparation**, the supplies are deducted from storage automatically and logged as `order_deduction` in the stock movements. If a supply runs short, the kitchen is never blocked: what is left is deducted and the shortfall is recorded and flagged for Administration.

## Change the menu photos

Place your photos in `public/`, then edit `public/menu-images.json`:

- `hero` controls the large photo at the top.
- `defaultItem` controls the fallback photo for menu cards.
- `categories` (optional) maps category names (`Pizza`, `Sandwiches`, `Appetizers`, `Sides`, `Drinks`) to photos.
- `items` maps menu variant IDs to individual photos.

# SELLO — Testing

| Suite | Command | What it covers | Last result |
| --- | --- | --- | --- |
| Unit & PGlite DB Security | `npm test` | Money math, cart totals, Zod validation, CSV parse/preview, receipt text/PDF/QR, offline queue, routing, plan entitlements, IndexedDB Free POS, and PGlite PostgreSQL `001`–`007` security/RLS/loyalty tests (`db-security.test.ts`) | **59 passed** (5 files) |
| Database integration | `TEST_DATABASE_URL=… npm run test:db` | Real PostgreSQL with Supabase-like roles and RLS: isolation, RPC authorization, checkout, concurrency, credit, refunds, receipts, summary, import | **36 passed** (PostgreSQL 16; requires `TEST_DATABASE_URL`) |
| End-to-end (browser) | `BASE=… npm run test:e2e` | The full user journey in Chrome against the real app and real database | **20/20 steps passed** |
| E2E — email confirmation | `node tests/e2e/confirm-email.mjs` | Sign-up with confirmation ON, blocked sign-in + resend, confirmation link, cart survives reload, no tokens/PII in localStorage | **5/5 passed** |
| Type check | `npm run typecheck` | Whole project, strict TS | **0 errors** |
| Build | `npm run build` | Production Worker bundle (`vite build`) | **passes** |
| Lint | `npm run lint` | ESLint | **0 rule errors**; Prettier formatting differences remain in pre-existing files (see below) |
| UI regression | see below | Original vs new, pixel diff, 3 sizes | **identical** except intended additions |

## Unit tests (`src/test/*.test.ts`)
- `domain.test.ts` — minor-unit money (no float drift, half-up rounding like Postgres), strict
  amount parsing, cart totals and discount clamping, variant prices and stock, catalogue refresh,
  barcode lookup, every Zod schema (incl. proof that clients cannot send prices), result unwrapping.
- `receipt-csv-offline.test.ts` — RFC-4180 CSV (quotes, newlines, BOM), formula-injection
  neutralising, header mapping, import preview (invalid rows, duplicates), template; WhatsApp
  text/number; PDF byte structure and xref offsets; image-PDF fallback for Malayalam/Hindi; local QR;
  offline queue ordering, retry vs conflict, forced resolution, per-user isolation; DB/Auth error
  mapping without leaking internals; open-redirect protection.
- `app-routing.test.tsx` — every route resolves (including `/subscription`, `/business`, `/admin`, `/install`).
- `entitlements-local.test.ts` — `resolveEntitlements` across `free`, `pro`, `business`, `trial`, `expired`, `suspended`, `cancelled`, `pending`; `localPosStore` 10-product cap + duplicate barcode/price validation, local cash checkout + credit blocking (`PLAN_REQUIRED_PRO`), local refund restock, local daily summary, migration bundle export, and Business/Platform/Admin Zod schemas.
- `barcode-scanner.test.ts` & `scanner-ui.test.tsx` — Barcode normalization, UPC-A/EAN-13 leading-zero lookup matching, native `BarcodeDetector` format intersection & error probing, ZXing `TRY_HARDER` config, React `Scanner` lifecycle (permission denial, missing camera, front/rear camera switching & stream cleanup, runtime native → ZXing circuit-breaker fallback, duplicate-scan cooldown, `"Scan same again"`, manual Code 128, and USB wedge input).
- `scan-workflows.test.tsx` — End-to-end UI tests for **Sell Recent Scanned Products Panel** (empty state, 2 distinct product limit, re-scan reordering + qty increment, `+`/`−` stock guard & min-1 floor, Trash remove, direct `Checkout` → completed sale, UPC-A/EAN-13 manual search) and **Products Scan-to-Add Workflow** (unknown scan → prefilled barcode → inline category creation → validation → save & duplicate scan rejection → Edit existing product, plus Free 10-product limit enforcement and UPC-A/EAN-13 duplicate blocking).
- `db-security.test.ts` — real PostgreSQL (`PGlite` with `pgcrypto` + `pg_trgm`) running `001`–`007`: blocks `anon` from `SECURITY DEFINER` RPCs, blocks pending/unapproved `create_shop` and admin RPCs, blocks Free-plan cloud writes (`FREE_LOCAL_ONLY`), prevents `pending`-status cloud bypass (`SUBSCRIPTION_BLOCKED`), verifies cross-tenant isolation, and proves end-to-end checkout → loyalty earn → `get_business_analytics` → `get_customer_loyalty_detail` → refund loyalty reversal.

## Database integration tests (`tests/db/`)
Creates a throwaway database, applies `database/test/supabase_stub.sql` (imitates Supabase's
`auth.uid()`, roles and default grants) and the three schema files, then runs SQL as
`authenticated` (with a JWT `sub`) or `anon`, exactly as PostgREST does. Highlights:
- **RLS with two users/shops**: B cannot read or modify A's products, customers, sales, items,
  payments, stock movements, categories, audit logs or receipt tokens; cannot move rows between
  shops; cannot use A's shop via any RPC; anonymous users can read nothing.
- **No direct financial writes**: even the owner cannot insert/update/delete sales or payments,
  change prices or stock, the sale counter, or memberships except through RPCs.
- **Checkout**: server-side prices; tampered carts rejected; atomic rollback (no sale, no stock
  change, no number consumed); idempotent local transaction id; **6 concurrent checkouts for 3 units
  → exactly 3 succeed**, stock 0; per-shop numbering; stock ignored when tracking off; audited force.
- Credit, partial and full payments, overpayment rejection, oldest-first allocation, derived
  balances; refunds (refund ledger rows, exact restock) and voids; double-refund rejection.
- Receipt tokens (random, hashed, minimal public data, expired/revoked/malformed → nothing).
- Daily summary with an Asia/Kolkata midnight boundary; payments by method from payment records.
- CSV import all-or-nothing, skip/update duplicates, category creation, import stock movements.

Requirements: any PostgreSQL 15+ the test user can create databases on.

## End-to-end (`tests/e2e/journey.mjs`)
Steps: register (checks the session cookie is **httpOnly** and no tokens are in `localStorage`) →
create shop → category → products (stock, barcode, options; duplicate-barcode error) → rename and
delete a category (products kept) → Sell:
search, add, adjust quantity → checkout cash → success → WhatsApp link with secure receipt URL → QR →
PDF bytes contain the total → public receipt page in a fresh browser (and invalid token) → sales
history and detail → add customer → credit sale → record UPI payment and verify balance → edit
customer → stock edit and movement history → refund restores stock → daily summary → settings
persist → USB-scanner (keyboard) barcode → **offline sale queued, synced once, no duplicate** →
second user sees none of the first shop's data; signed-out users are redirected → sign out (cookies
cleared), wrong password, sign in → password recovery via a PKCE email link.

**How it was run here:** Chrome headless against the app, with `VITE_SUPABASE_*` pointing at
`scripts/local-supabase.mjs` — a local backend that implements the subset of Supabase's Auth/REST
HTTP API SELLO uses, on top of a real PostgreSQL engine with SELLO's real schema, RLS and RPCs. It
passed 20/20 both on PostgreSQL 16 (`DATABASE_URL`) and on the embedded engine used by
`npm run dev:local` (`MAIL_FILE=… BASE=http://127.0.0.1:3000 npm run test:e2e`). The hosted Supabase services themselves were not available in the build
environment, so **run the journey once against a Supabase test project before going live**:

```bash
# Supabase test project with schema applied and "Confirm email" turned OFF
VITE_SUPABASE_URL=… VITE_SUPABASE_PUBLISHABLE_KEY=… npm run dev
BASE=http://localhost:3000 CHROME_PATH="/path/to/chrome" npm run test:e2e
```
(The password-recovery step only runs when `MAIL_FILE` exists, i.e. with the shim.)
`tests/e2e/confirm-email.mjs` needs a shim started with `AUTOCONFIRM=false` (instructions in the file).

## UI regression
The original app (baseline commit, localStorage prototype) and the new app were run side by side
with the same products, categories and customers, and screenshots were pixel-compared at mobile
(390×844), tablet (820×1180) and desktop (1366×900) with animations disabled.

| Screen | Mobile | Tablet | Desktop |
| --- | --- | --- | --- |
| Welcome, Sign in, Sign up | 0.00% | 0.00% | 0.00% |
| Sell, Sell (category filter) | 0.00% | 0.00% | 0.00% |
| Cart, Checkout | 0.00% | 0.00% | 0.00% |
| Success + receipt | 0.00% | 0.12%¹ | 0.00% |
| Products, Add product | 0.00% | 0.00% | 0.00% |
| Edit product | 2.23%² | 0.24%² | 0.02%² |
| Sales, Customers, More, Daily summary | 0.00% | 0.00% | 0.00% |
| Customer detail | 0.03%³ | 0.01%³ | 0.01%³ |
| Shop & settings | 7.00%⁴ | 6.83%⁴ | 5.38%⁴ |

¹ Sale number differs (#1002 vs #1001) — data, not design.
² Intentional: the product sheet's form now scrolls inside the sheet so Save/Delete stay reachable
  with long option lists (the original overflowed the screen by ~10 px on phones).
³ The "Edit" link added inline to the existing phone line (row height preserved).
⁴ Intentional, mandate §20: Phone, Default payment and Receipt message fields, built from the
  existing Field/Input/Segmented components.

Screens that are new by necessity (auth callback, reset password, public receipt, option picker,
CSV import preview, offline sales, record-payment form, category edit) reuse existing components,
spacing and type.

## Lint status
`npm run lint` reports no ESLint rule errors. It still reports Prettier formatting differences in
files that already had them in the original Lovable export (415 before this work); edited existing
screens keep their original compact formatting so the change diff stays reviewable. New files are
Prettier-formatted. Run `npm run format` if you want the whole repo reformatted (no visual effect).

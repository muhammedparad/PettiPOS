# Changelog

## 1.3.0 — Scan-to-Sell Recent Panel, Scan-to-Add Inventory & Scanner Fixes (2026-11-27)

### Added
- **Sell Page — Recent Scanned Products Panel (`src/routes/sell.tsx`, `src/lib/state/cart.tsx`, `src/components/sello/Cart.tsx`)**: Compact responsive card pinned directly to `CartProvider` state displaying the 2 most recently added/scanned distinct products, with live unit price & subtotal, stock-checked `+`/`−` controls (`−` disabled at qty 1), `Trash2` removal with Undo toast, minimal empty state, and a direct `Checkout` button that launches the existing `CartPanel` checkout flow across desktop, tablet, and mobile.
- **Products Page — Scan Barcode to Add (`src/routes/products.tsx`, `src/components/sello/Scanner.tsx`)**: Reuses the shared `Scanner` (`onCapture` mode) from both the Products header and inside `ProductSheet`; checks normalized + UPC-A/EAN-13 leading-zero matches before creation; opens a `"Product already exists"` prompt with one-tap **Edit existing product**; pre-fills normalized barcode into `Add product` with inline category creation, validation, authoritative duplicate protection (`localPosStore` + Postgres triggers), Free-tier 10-product limit enforcement, and **Save & scan next**.
- **Tests (`src/test/scan-workflows.test.tsx`, `src/test/barcode-scanner.test.ts`, `src/test/scanner-ui.test.tsx`)**: Automated coverage for Sell recent panel ordering/controls/checkout, Products scan-to-add & duplicate/limit checks, and camera/native/ZXing scanner decoding.

## 1.2.1 — Full Security Audit & Remediation (2026-11-27)

### Security & Bug Fixes
- `database/007_security_remediation.sql`: fixed `sale_items` snapshot column mismatches and nested `jsonb_agg` runtime bugs in `get_business_analytics` and `get_customer_loyalty_detail`; fixed `get_shop_plan_tier` to block `pending`/`expired`/`suspended` plans; limited Free→Pro trial to one per shop; enforced `is_account_approved()` inside `my_shop_ids`, `is_shop_member`, `is_shop_owner`, `_require_member`, and `create_shop`; revoked `PUBLIC`/`anon` `EXECUTE` privileges across all `004`–`007` functions; extended cloud-write triggers to `product_variants`, `payments`, `stock_movements`, and `receipt_tokens`.
- `src/lib/server/run.server.ts` & `src/lib/api/{business,platform,shop,auth}.functions.ts`: switched `requireUser()` to `supabase.auth.getUser()`; enforced approval & subscription checks in `requireShop()`; added Zod schemas (`parseInput`) across Business, Platform, and Admin endpoints; fixed `createShopFn` `shopType` & subscription init error propagation; aligned `resendConfirmationFn` redirect to `/pending`.
- `src/lib/local-pos/store.ts`: fixed `dailySummary` response shape parity and added duplicate barcode/variant + positive-price guards.
- `src/server.ts` & `public/_headers`: added `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, and `Permissions-Policy` headers.
- Added `src/test/db-security.test.ts` (real PostgreSQL via PGlite testing `001`–`007` RLS, grants, approvals, plan isolation, analytics, and loyalty) and expanded Zod schema tests in `src/test/entitlements-local.test.ts`.
- Created `SECURITY-AUDIT.md`.

## 1.2.0 — PettiPOS SaaS Plans, Local Free Mode & Business Suite (2026-11-27)

### Added
- `database/004_saas_platform.sql`, `005_business_loyalty_analytics.sql`, `006_plan_entitlements_and_offers.sql`: multi-plan SaaS platform (`starter-free`, `pro`, `business`), Super Admin approval & audit logs, Business loyalty points ledger/rules/offers/analytics (`costCoveragePct`), database-enforced `FREE_LOCAL_ONLY` write triggers (`trg_guard_free_*`), `request_plan_transition`, and idempotent `migrate_local_data_to_cloud`.
- Centralized plan entitlement engine (`src/lib/domain/entitlements.ts`) & dedicated error codes (`FREE_LOCAL_ONLY`, `PLAN_LIMIT_PRODUCTS`, `PLAN_REQUIRED_PRO`, `PLAN_REQUIRED_BUSINESS`, `SUBSCRIPTION_BLOCKED`, `SUBSCRIPTION_EXPIRED`).
- Local-only IndexedDB operational POS (`src/lib/local-pos/store.ts`) for Free plan (`₹0`): max 10 products, local billing/refunds/daily summary, local credit blocking, zero cloud operational sync, and device-storage warning strip in `AppShell`.
- Subscription, upgrade/downgrade & Free → Cloud migration screen (`/subscription`), Business & Loyalty Hub (`/business` with checkout phone lookup, active offers, segmentation & cost-honest profit/inventory analytics), Super Admin portal (`/admin`), and public marketing website (`/`).
- PWA manifest + service worker (`manifest.webmanifest`, `sw.js`, `/install`) and persistent PettiPOS Launch Intro animation.
- Unit tests (`src/test/entitlements-local.test.ts` + `src/test/app-routing.test.tsx`): **53 unit tests passing**, `tsc --noEmit` 0 errors, `vite build` passes.

## 1.1.0 — Local mode (2026-11-26)

### Added
- `npm run dev:local` and `run-local.cmd` (Windows double-click): run PettiPOS on
  http://127.0.0.1:3000 with an embedded PostgreSQL database (PGlite) using the real schema and
  security rules; data persists in `.sello-local/`. Development/demo only.
- `scripts/local-supabase.mjs`: local Supabase-compatible backend (also used by the E2E tests).

## 1.0.0 — Production backend (2026-11-26)

Turns the initial UI prototype into a working, multi-shop POS backed by Supabase. **The visual design is unchanged**; behaviour runs on Supabase.

### Added
- Supabase database (`database/`): 12 tables, RLS on all, least-privilege grants, authoritative
  RPCs for shop setup, products/variants, stock, checkout, refunds/voids, payments, receipts,
  daily summary and CSV import; audit log.
- Real authentication with httpOnly cookie sessions: sign up, email confirmation, sign in, sign out,
  password recovery (`/auth/callback`, `/reset-password`), session restore and expiry handling.
- Server function API layer (`src/lib/api`), client services (`src/lib/services`), React Query
  hooks, cart and offline providers.
- Product options/variants, cost price, units, stock movement history, category rename/delete.
- Payments against credit (per sale and per customer), payment history, customer editing and notes.
- Secure receipt links and public receipt page (`/r/<token>`); local QR; real PDF; WhatsApp link.
- CSV import preview with validation and duplicate handling; template download.
- Daily summary from payment records with shop-local dates; refunds/outstanding lines.
- Settings: shop phone, default payment, receipt message; time zone captured at setup.
- USB/Bluetooth scanner support; barcode lookup via search box; scanner fallback messages.
- Offline sale queue with idempotent sync and conflict resolution (*More → Offline sales*).
- Tests: 41 unit, 36 database integration (real Postgres + RLS), 20-step browser E2E; docs.

### Changed
- Checkout, refunds, stock and balances are computed in the database (no float math in the browser).
- Deleting a sold product now deactivates it; history is preserved.
- Refunding an unpaid credit sale records it as **voided** (no money returned).
- Setup copy no longer promises sample products (none are created).
- Product sheet content scrolls within the sheet (keeps Save reachable with long option lists).
- Navigation/header hidden when printing.

### Removed
- `src/lib/store.tsx` localStorage prototype store and its mock data.
- Third-party QR image service (receipt data is no longer sent to `api.qrserver.com`).

### Not changed
- Routes, layouts, components, Tailwind tokens, animations, branding.
- Generated route manifest (`src/routeTree.gen.ts`) is regenerated automatically during build.

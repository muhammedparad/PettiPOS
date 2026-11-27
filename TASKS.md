# SELLO — Tasks

`[x]` = implemented **and** verified (test named in brackets). `[ ]` = not done.

## Phase 0 — Audit and baseline
- [x] Codebase audit → `PROJECT_AUDIT.md`
- [x] UI baseline captured (original app screenshots at 3 sizes) [UI regression]
- [x] Project documentation set (PROJECT, ARCHITECTURE, DATABASE, SECURITY, API, TESTING, DEPLOYMENT)
- [x] Lovable restriction conflicts identified and resolved (`PROJECT_AUDIT.md` §8)

## Phase 1 — Backend foundation
- [x] Schema: 12 tables, NUMERIC money, composite shop FKs, indexes [db tests]
- [x] RLS on every table + least-privilege grants [db: row-level security]
- [x] Supabase Auth: sign up, sign in, sign out, confirmation, recovery, reset, session restore [e2e, e2e confirm-email]
- [x] httpOnly cookie sessions; no tokens in browser storage [e2e step 1-3]
- [x] Server function layer with uniform results and safe error mapping [unit: server error mapping]
- [x] Server-side shop resolution; protected routes; expired-session handling [e2e 25]
- [x] `.env.example`

## Phase 2 — Products and categories
- [x] Create/edit, validation, search, category filter [e2e 5, db]
- [x] Delete unsold / deactivate sold [db]
- [x] Categories create/rename/delete (products kept) [db, e2e]
- [x] Optional stock, barcode, cost, unit; barcode uniqueness incl. variants [db, e2e 5]
- [x] Optional variants with own price/stock/barcode [db, e2e 5]

## Phase 3 — Sell and cart
- [x] Real products, search by name/barcode, category filter, loading/empty/error states [e2e 6-12]
- [x] Cart persistence across navigation and reload (no personal data stored) [e2e confirm-email]
- [x] Client stock guard + server stock validation; unavailable lines flagged [unit, db]
- [x] Large catalogues: server-side search above 1,000 products [code; not load-tested]

## Phase 4 — Checkout and payments
- [x] Atomic, idempotent, server-priced checkout [db checkout]
- [x] Cash (change), UPI, Card, Credit; payment status derived [db, e2e]
- [x] Duplicate-submission protection (client guard + server idempotency) [db]
- [x] Concurrency: no overselling [db concurrency test]

## Phase 5 — Receipts
- [x] Receipt from stored sale snapshots; balance due shown [e2e]
- [x] Secure links (hashed, expiring, revocable) + public page [db, e2e]
- [x] WhatsApp share, local QR, real PDF (text or image for Indic scripts), print [unit, e2e]

## Phase 6 — Sales and refunds
- [x] History with search, date/payment filters, pagination, detail [db, e2e]
- [x] Refund / void with reason, refund ledger, restock, audit [db, e2e]

## Phase 7 — Customers and credit
- [x] List/search/add/edit/detail, purchase & payment history [e2e]
- [x] Derived outstanding balances; record payments per sale or per customer (FIFO) [db, e2e]

## Phase 8 — Stock
- [x] Movement ledger (initial/sale/refund/adjustment/import), history UI, low-stock colour [db, e2e]
- [x] Manual adjustments with reason (RPC); product-form stock edits recorded as adjustments [db, e2e]

## Phase 9 — Import / export
- [x] Template, mapping, preview, validation, duplicate skip/update, cancel, atomic import [unit, db]
- [x] Shop-scoped export with formula-injection protection [unit]

## Phase 10 — Summary and settings
- [x] Shop-local daily summary from payment records (+ credit, collected, refunds, outstanding) [db, e2e]
- [x] Settings persist: name, phone, currency, language, stock, barcode, default payment, receipt message [e2e]

## Phase 11 — Scanner
- [x] Camera scanning (BarcodeDetector), permission/unsupported handling, manual entry [code]
- [x] USB/Bluetooth keyboard scanners; barcode in search box [e2e]

## Phase 12 — Offline
- [x] Cached catalogue, queued sales with unique ids, duplicate-safe sync, retries, conflicts UI [unit, e2e]

## Phase 13 — Security and QA
- [x] RLS/authorization audit and tests [db]
- [x] Transaction audit (atomicity, idempotency, concurrency) [db]
- [x] UI regression at mobile/tablet/desktop [visual]
- [x] Type check, build, unit, db, e2e green

## Phase 14 — PettiPOS Rebrand, SaaS Plans, Local Free Mode & Business Suite
- [x] Public marketing website (`/`), real dynamic plans (`starter-free`, `pro`, `business`), `/signup`, `/signin`, `/pending`, `/account-status`, `/setup`, `/install` PWA
- [x] Super Admin console (`/admin`) for account approvals, subscription status overrides, plan pricing, and audit logs
- [x] Centralized client/server entitlement resolver (`src/lib/domain/entitlements.ts`) & error mapping (`FREE_LOCAL_ONLY`, `PLAN_LIMIT_PRODUCTS`, `PLAN_REQUIRED_PRO`, `PLAN_REQUIRED_BUSINESS`)
- [x] Free plan (`₹0`): local-only IndexedDB operational POS (`localPosStore`), 10-product limit, local billing/refunds, local storage banner, zero cloud operational sync
- [x] Pro plan (`₹499/month`): cloud storage & backup, stock alerts, credit tracking, CSV import/export, digital receipts, standard reports
- [x] Business plan (`₹799/month`): `/business` hub with loyalty earn/redeem/refund-reversal, phone loyalty lookup on checkout, segmentation, promotional offers, and cost-honest profit & inventory analytics
- [x] Subscription management & Free → Cloud idempotent migration UI (`/subscription`)
- [x] Full Security Audit & Remediation (`007_security_remediation.sql`, `SECURITY-AUDIT.md`, server `getUser()` & Zod validation, security headers, PGlite DB security test suite)

## Not done / follow-ups
- [ ] Configure automated payment gateway webhook integration for self-serve instant billing renewal (currently paid switches without gateway move cleanly to `pending` verification)
- [ ] Apply automated scheduled Supabase DB tests against live project before production cutover
- [ ] Camera barcode scanning on browsers without `BarcodeDetector` (iOS Safari, Firefox) — manual and USB entry work there
- [ ] Interface translations for Malayalam/Hindi (setting is stored only)
- [ ] Edge rate limiting rules (Cloudflare) for server functions and receipt pages

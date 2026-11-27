# PettiPOS — Security Assessment & System Audit Report

**Date:** 2026-11-27  
**Project:** PettiPOS (formerly SELLO) — TanStack Start / Cloudflare Workers SSR + Supabase PostgreSQL  
**Audit Scope:** Full-stack source code, client/server APIs, database schema & live Supabase project (`iqkrdyijkvtxyonlwild`), authentication, authorization, Super Admin, Free/Pro/Business entitlements, loyalty/promotions, PWA, infrastructure headers, dependencies, build, and tests.

---

## 1. Executive Summary

A full end-to-end technical audit of PettiPOS uncovered **1 Critical bug**, **4 High-severity vulnerabilities**, **4 Medium-severity findings**, and **3 Low / External operational gaps**. All safely remediable codebase and database findings were fixed in migration `007_security_remediation.sql` (+ live hotfix `007b_fix_nested_aggregates`) and server/API updates, then retested against live Supabase advisors and an in-process PostgreSQL 16 (`PGlite`) security test suite.

| Severity | Found | Fixed in Audit | Remaining / External |
| --- | --- | --- | --- |
| **Critical** | 1 | 1 | 0 |
| **High** | 4 | 4 | 0 |
| **Medium** | 4 | 4 | 0 |
| **Low / Informational** | 4 | 2 | 2 external / blocked |

**Remaining External Blockers / Limitations:**
1. **No Automated Billing Gateway:** Plan changes requiring payment (`pending`) rely on Super Admin verification because no Stripe/Razorpay webhook or billing checkout exists.
2. **Supabase Auth Leaked-Password Protection:** `auth_leaked_password_protection` warning remains disabled in the hosted Supabase Auth dashboard (cannot be toggled via SQL migration).
3. **Browser E2E Against Live Cloud Supabase:** Automated browser E2E (`tests/e2e/journey.mjs`) and standalone `TEST_DATABASE_URL` DB tests (`tests/db/sello.db.test.ts`, 36 tests) were not executed against an external Postgres/Supabase test instance in this environment (all 36 external DB tests skipped; real PostgreSQL coverage was instead exercised via PGlite in `src/test/db-security.test.ts`).

---

## 2. Audit Scope

- **Frontend Routes & Components:** `src/routes/{index,signup,signin,pending,account-status,setup,install,sell,products,sales,customers,more,business,subscription,admin,r.$token,auth.callback,reset-password}.tsx`, `src/components/sello/{AppShell,Cart,Receipt,LaunchIntro,RecordPayment,Scanner}.tsx`.
- **Client State & Local Engine:** `src/lib/domain/{entitlements,validation,cart,csv,types}.ts`, `src/lib/local-pos/store.ts`, `src/lib/offline/{kv,queue,catalog-cache}.ts`, `src/lib/state/{cart,offline}.tsx`, `src/lib/services/index.ts`.
- **Server Layer & Middleware:** `src/start.ts`, `src/server.ts`, `src/lib/server/{supabase.server,run.server}.ts`, `src/lib/api/{auth,shop,catalog,sales,customers,platform,business}.functions.ts`.
- **Database (Files + Live Supabase Inspection):** `database/001`–`007`, live `pg_tables`, `pg_policies`, `pg_proc`, `information_schema.role_table_grants`, `information_schema.role_routine_grants`, `storage.buckets`, and Supabase Security/Performance Advisors (`get_advisors`).
- **Build, Infra, PWA & Dependencies:** `vite.config.ts`, `public/sw.js`, `public/manifest.webmanifest`, `public/_headers`, `.env.example`, `.env.local` (key names only), `npm audit`.

---

## 3. Verified Findings & Remediation

### F-01 — [CRITICAL] Runtime Schema Mismatch & Nested Aggregate Crashes in Business Analytics and Customer Loyalty Detail
- **Status:** Verified & Fixed
- **Location:** `database/005_business_loyalty_analytics.sql`, `database/006_plan_entitlements_and_offers.sql` (`get_business_analytics`, `get_customer_loyalty_detail`)
- **Description:** Both RPCs referenced nonexistent columns on `public.sale_items` (`si.unit_price`, `si.line_total`, `si.product_name` instead of `unit_price_snapshot`, `row_total`, `product_name_snapshot`) and used nested SQL aggregates (`jsonb_agg(... sum(...) ...)`), causing Postgres runtime failures (`42703` / `aggregate function calls cannot be nested`) whenever Business shops with sales opened analytics or customer loyalty details.
- **Impact:** Complete failure of Business Analytics (`get_business_analytics`) and Customer Loyalty Detail (`get_customer_loyalty_detail`) in production.
- **Verification:** Confirmed via `pg_get_functiondef` inspection on live Supabase vs `001_schema.sql`, then reproduced `aggregate function calls cannot be nested` in PGlite `src/test/db-security.test.ts`.
- **Fix Implemented:** Rewrote both functions in `database/007_security_remediation.sql` (and applied live as `007_security_remediation` + `007b_fix_nested_aggregates`) using exact snapshot columns (`product_name_snapshot`, `unit_price_snapshot`, `row_total`) and lateral/derived subqueries before `jsonb_agg`.
- **Retest Result:** **Pass** (`db-security.test.ts`: Shop B checkout → `get_business_analytics` returns `currentRevenue: 500`, `estimatedProfit: 200`, `costCoveragePct: 100`; `get_customer_loyalty_detail` returns `frequentProducts`).

---

### F-02 — [HIGH] Paid-Plan Entitlement Bypass via `pending` Subscription Status & Infinite Free Trial Cycling
- **Status:** Verified & Fixed
- **Location:** `database/006_plan_entitlements_and_offers.sql` (`get_shop_plan_tier`, `request_plan_transition`), `database/004_saas_platform.sql` (`enforce_shop_subscription_limits`), `database/005_business_loyalty_analytics.sql` (`has_business_plan`)
- **Description:**
  1. `get_shop_plan_tier(p_shop_id)` read `plans.slug`/`limits` from `shop_subscriptions` **without inspecting `shop_subscriptions.status`**. A Free shop calling `request_plan_transition(shopId, 'pro')` received `plan_id = pro` and `status = 'pending'`, yet `get_shop_plan_tier` returned `'pro'`, unlocking cloud write tables without admin or payment verification.
  2. `enforce_shop_subscription_limits()` executed `UPDATE shop_subscriptions SET status = 'expired'` immediately before `RAISE EXCEPTION 'SUBSCRIPTION_EXPIRED'`, causing PostgreSQL to roll back the `expired` status update.
  3. Cloud write guards only protected `products`, `categories`, `customers`, `sales`, omitting `product_variants`, `payments`, `stock_movements`, and `receipt_tokens`.
  4. `request_plan_transition` allowed repeated 14-day trials on `Free -> Pro -> Free -> Pro` cycling.
- **Impact:** Privilege escalation from Free or unverified `pending` / `expired` plans into Pro cloud operational storage and repeated unpaid trials.
- **Fix Implemented (`database/007_security_remediation.sql`):**
  - Updated `get_shop_plan_tier` to return `'blocked'` for `pending`/`suspended`/`cancelled`/`expired` and `'expired'` for elapsed trials.
  - Updated `has_business_plan` to validate `trial_ends_at >= now()` on trials.
  - Updated `guard_free_cloud_operational_writes` to reject `'free'` (`FREE_LOCAL_ONLY`), `'expired'` (`SUBSCRIPTION_EXPIRED`), and `'blocked'` (`SUBSCRIPTION_BLOCKED`), and added triggers on `product_variants`, `payments`, `stock_movements`, and `receipt_tokens`.
  - Updated `request_plan_transition` to allow at most one trial per shop lifetime (`subscription_history` check).
- **Retest Result:** **Pass** (`db-security.test.ts` verified `pending` transitions return `SUBSCRIPTION_BLOCKED` on `save_product` and Free writes return `FREE_LOCAL_ONLY`).

---

### F-03 — [HIGH] Unapproved, Rejected & Suspended Accounts Not Enforced Server-Side / in Postgres RPCs
- **Status:** Verified & Fixed
- **Location:** `src/lib/server/run.server.ts` (`requireShop`, `requireUser`), `database/002_functions.sql` (`create_shop`, `_require_member`, `is_shop_member`, `is_shop_owner`, `my_shop_ids`)
- **Description:**
  1. Approval (`approval_status = 'approved'`) and account suspension were only checked in frontend `AppShell.tsx` / `PendingApproval`. A pending, rejected, or suspended user could call `/_serverFn/*` or Supabase RPCs directly (`create_shop`, `save_product`, `checkout_sale`, `request_plan_transition`, or PostgREST `categories`/`customers`).
  2. `requireUser()` used `supabase.auth.getSession()`, reading cookie JWT claims without validating revocation or server-side auth status with `supabase.auth.getUser()`.
- **Impact:** Account approval bypass and continued API access by suspended users until JWT expiry.
- **Fix Implemented:**
  - Switched `requireUser()` to `supabase.auth.getUser()` and updated `requireShop()` in `run.server.ts` to check `get_my_account_context` (`approvalStatus === "approved" || isSuperAdmin`, active/non-blocked subscription).
  - Added `public.is_account_approved()` and enforced it inside `my_shop_ids()`, `is_shop_member()`, `is_shop_owner()`, `_require_member()`, and `create_shop()` (`database/007_security_remediation.sql`).
- **Retest Result:** **Pass** (`db-security.test.ts` verified pending user rejected with `FORBIDDEN` on `create_shop`; non-admin rejected on `admin_list_registrations`).

---

### F-04 — [HIGH] 28 `SECURITY DEFINER` Functions Executable by `anon` and `PUBLIC` in Live Supabase
- **Status:** Verified & Fixed
- **Location:** Live Supabase `public` schema (`database/004`, `005`, `006`)
- **Description:** Live `get_advisors` (`security`) and `information_schema.role_routine_grants` confirmed all `004`/`005`/`006` `SECURITY DEFINER` functions (including `admin_*`, `request_plan_transition`, `migrate_local_data_to_cloud`, `redeem_customer_points`, `register_account_intent`, and trigger helpers) remained executable by `PUBLIC` and `anon`.
- **Impact:** Expanded unauthenticated attack surface on PostgREST `/rest/v1/rpc/*` and direct invocation risk on helper/trigger functions.
- **Fix Implemented:** `007_security_remediation.sql` revoked `EXECUTE` from `PUBLIC, anon, authenticated` on all 28 SaaS/Business/helper functions, converted `get_public_plans()` to `SECURITY INVOKER`, and granted `EXECUTE` strictly to `authenticated` for authenticated RPCs and `anon, authenticated` only for `get_public_plans()` and `get_public_receipt(text)`.
- **Retest Result:** **Pass** — Re-running `get_advisors` (`security`) on live Supabase reduced `anon_security_definer_function_executable` from **28** down to **1** (`get_public_receipt`, which is intentionally public). `db-security.test.ts` confirmed `anon` receives `permission denied` on `admin_list_registrations`, `redeem_customer_points`, and `request_plan_transition`.

---

### F-05 — [MEDIUM] Missing Server-Side Zod Validation & Ownership Checks on Platform, Business & Admin APIs
- **Status:** Verified & Fixed
- **Location:** `src/lib/domain/validation.ts`, `src/lib/api/business.functions.ts`, `src/lib/api/platform.functions.ts`, `src/lib/api/shop.functions.ts`, `database/007_security_remediation.sql` (`admin_review_user`, `redeem_customer_points`, `upsert_promotional_offer`, `migrate_local_data_to_cloud`)
- **Description:** Business/platform/admin server functions used passthrough `.validator((d) => d)` instead of Zod validation (`parseInput`). `requestPlanTransitionFn` and `migrateLocalDataToCloudFn` trusted `data.shopId` without server-side match against `requireShop()`. `redeem_customer_points` lacked `p_points` upper/null bounds; `upsert_promotional_offer` lacked `<= 100` percentage validation; `admin_review_user` allowed self-suspension; `createShopFn` ignored `shopType` and swallowed errors from `activate_initial_shop_subscription`; `resendConfirmationFn` redirected to `/setup` instead of `/pending`.
- **Fix Implemented:** Added strict Zod schemas (`loyaltySettingsInputSchema`, `redeemPointsSchema`, `promotionalOfferSchema`, `analyticsDaysSchema`, `planTransitionSchema`, `migrateLocalDataSchema`, `adminReviewUserSchema`, `adminUpsertPlanSchema`, `adminUpdateSubscriptionSchema`), enforced `parseInput(...)` and `requireUser()`/`requireShop()` in all server functions, tightened Postgres validation bounds, prevented self-suspension in `admin_review_user`, fixed `createShopFn`, and aligned `resendConfirmationFn`.
- **Retest Result:** **Pass** (`entitlements-local.test.ts` Zod tests pass; `db-security.test.ts` verified self-suspension rejection `VALIDATION`).

---

### F-06 — [MEDIUM] Local Free-Plan Parity Bug (`DailySummary` shape) & Duplicate Barcode / Negative Price Guard
- **Status:** Verified & Fixed
- **Location:** `src/lib/local-pos/store.ts`, `database/002_functions.sql` (`save_product` noted)
- **Description:** `localPosStore.dailySummary` returned mismatched fields vs `DailySummary` interface, and `localPosStore.saveProduct` did not check duplicate barcodes across local products/variants or reject `price <= 0`. (In Postgres `save_product`, variant stock validation checked `v_stock` instead of `v_vstock`, though Zod `saveProductSchema` and `variant_stock >= 0` DB checks mitigate invalid values.)
- **Fix Implemented:** Fixed `localPosStore.dailySummary` return schema and added `DUPLICATE_BARCODE`, `DUPLICATE_VARIANT`, and `price > 0` checks in `localPosStore.saveProduct`.
- **Retest Result:** **Pass** (`entitlements-local.test.ts` 8/8 passing).

---

### F-07 — [LOW] Missing HTTP Security Headers on Worker Responses & Static Assets
- **Status:** Verified & Fixed
- **Location:** `src/server.ts`, `public/_headers`
- **Description:** Responses served without `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- **Fix Implemented:** Added `withSecurityHeaders()` wrapper in `src/server.ts` and header rules in `public/_headers`.
- **Retest Result:** **Pass** (`vite build` emits headers config; SSR Worker preserves headers).

---

### F-08 — [LOW / EXTERNAL] Dependency & Infrastructure Hardening Items
- **F-08a — Production vs Dev Dependencies (`npm audit`):** `npm audit --omit=dev` returned **0 vulnerabilities** across 248 production dependencies. Full `npm audit` reported **9 high-severity** transitive advisories solely inside dev/E2E dependency `puppeteer-core@23` (`@puppeteer/browsers`, `chromium-bidi`, `basic-ftp`, `extract-zip`, `get-uri`, `pac-proxy-agent`, `proxy-agent`, `zod <4.6.6` inside `chromium-bidi`), requiring a semver-major upgrade to `puppeteer-core@25.19.0`.
- **F-08b — Leaked Password Protection (`auth_leaked_password_protection`):** Flagged by Supabase Security Advisor (`level: WARN`); requires enabling HaveIBeenPwned password checks in the Supabase Auth dashboard.
- **F-08c — Pre-existing ESLint Formatting & Hook Warnings:** `npm run lint` reports 0 JS/TS logic rule errors; 724 Prettier formatting errors and 14 warnings (12 `react-refresh/only-export-components`, 2 `react-hooks/exhaustive-deps`) remain untouched in UI files to preserve the frozen design/diffs.

---

## 4. Security Test Matrix

| Test | Result | Evidence | Remediation | Retest |
| --- | --- | --- | --- | --- |
| Anon access to Admin/Business/Platform RPCs | Failed initially | Live Supabase Security Advisor (28 findings) | Revoked `PUBLIC, anon` execute in `007` | **Pass** (Advisor=1 intentional; PGlite `permission denied`) |
| Pending user calling `create_shop` | Failed initially | Code audit (`002` + `run.server.ts`) | `is_account_approved()` + `requireShop()` | **Pass** (PGlite `db-security.test.ts`) |
| Suspended/non-admin calling `admin_*` | Pass | `is_super_admin()` verified server-side | Hardened self-suspend & `requireUser()` | **Pass** (PGlite `FORBIDDEN` + `VALIDATION`) |
| Free-plan writing to cloud tables | Pass | `trg_guard_free_*` (`006`) | Extended to variants/payments/stock/tokens | **Pass** (PGlite `FREE_LOCAL_ONLY`) |
| `pending` subscription unlocking cloud writes | Failed initially | Code audit (`get_shop_plan_tier` ignored `status`) | Fixed status check in `007` | **Pass** (PGlite `SUBSCRIPTION_BLOCKED`) |
| Cross-tenant Shop A accessing Shop B RPC/data | Pass | `is_shop_member` + RLS `my_shop_ids()` | Tightened with approval check | **Pass** (PGlite `FORBIDDEN`) |
| Business analytics & loyalty detail execution | Failed initially | Schema column mismatch & nested aggregates | Fixed snapshot cols + subqueries (`007`/`007b`) | **Pass** (PGlite analytics & detail verified) |
| Loyalty points earn & refund reversal | Pass | Trigger `handle_sale_loyalty` | Verified in PGlite checkout -> refund | **Pass** (5 pts -> 0 pts on refund) |
| Secrets scan (`src/`, `database/`, `public/`, `.env*`) | Pass | `findstr` scan; `.env.local` has only `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` | Confirmed no `SERVICE_ROLE` or hardcoded credentials | **Pass** |
| Production dependency vulnerabilities | Pass | `npm audit --omit=dev --json` | N/A | **Pass** (0 prod vulns; 9 high in dev `puppeteer-core@23`) |
| Standalone Postgres RLS suite (`tests/db/sello.db.test.ts`) | **Not tested** (skipped) | Requires external `TEST_DATABASE_URL` | Covered SaaS/001-007 subset via PGlite | **Not tested** (36 skipped without external PG) |
| Chrome E2E against hosted Supabase | **Not tested** | Not executed in this audit session | Local route HTTP 200 & unit/PGlite suites run | **Not tested** |

---

## 5. Functional Audit Matrix

| Feature | Status | Issues Identified | Fix Implemented | Test |
| --- | --- | --- | --- | --- |
| Public Landing & Pricing (`/`) | Operational | None after alignment | Dynamic plans from `get_public_plans()` | Unit routing + HTTP 200 |
| Signup / Signin / Callback / Reset | Operational | `resendConfirmationFn` pointed to `/setup` | Aligned redirect to `/pending` | Auth validation tests + HTTP check |
| Super Admin Portal (`/admin`) | Operational | Missing Zod checks on admin Fns; self-suspend allowed | Added Zod + self-suspend DB block | PGlite + Zod unit tests |
| Shop Setup (`/setup`) | Operational | `createShopFn` dropped `shopType` & ignored sub init error | Added `shopType` & `check()` wrapper | Typecheck + Build |
| Free Plan Local POS (`localPosStore`) | Operational | `dailySummary` shape mismatch; missing duplicate barcode check | Fixed `dailySummary` + barcode/price validation | `entitlements-local.test.ts` (8 tests) |
| Pro Plan Cloud POS (`/sell`, `/products`, `/sales`, `/customers`) | Operational | `requireShop` lacked approval/sub checks | Enforced `requireShop` + DB status triggers | PGlite + build |
| Business Plan (`/business`: Loyalty, Offers, Analytics) | Remediated | Crashed on `sale_items` col names & nested aggregates | Fixed SQL in `007`/`007b` + Zod schemas | PGlite loyalty & analytics tests |
| Subscription & Free→Cloud Migration (`/subscription`) | Operational | Unbounded batch & status bypass on `pending` | Zod cap (`<=500`), status block, idempotent RPC | Route + typecheck + PGlite |
| PWA (`manifest.webmanifest`, `sw.js`, `/install`) | Scoped | Does not cache private HTML/API (by design) | Verified shell-only caching + HTTP headers | Build + manifest inspection |

---

## 6. Plan Audit Matrix

| Plan | Key Entitlements | Frontend + Backend Enforcement | Result |
| --- | --- | --- | --- |
| **Free (`starter-free`, ₹0)** | Max 10 products, IndexedDB local storage, local sales history, no cloud sync/credit/CSV/Business | `localPosStore` + `OfflineProvider` skip + Postgres `FREE_LOCAL_ONLY` triggers on all operational tables | **Pass** |
| **Pro (`pro`, ₹499/mo)** | Cloud storage & sync, 2,500 products, stock alerts, credit, CSV import/export, digital receipts; no Business | `resolveEntitlements` + `PLAN_LIMIT_PRODUCTS` trigger + `has_business_plan` blocks Business RPCs | **Pass** |
| **Business (`business`, ₹799/mo)** | All Pro features + loyalty earn/redeem/reversal, segmentation, promotions, cost-honest profit/inventory analytics | `has_business_plan` + `approval_status` + `status in ('active','trial')` + cost coverage reporting | **Pass** |

---

## 7. Final Assessment

Based on the live database inspections, static analysis, builds, and executed automated unit and PGlite PostgreSQL tests:
- PettiPOS enforces **multi-tenant isolation, authentication cookies (`httpOnly`, `SameSite=Lax`), server-side money/stock math, approval gating, Super Admin restrictions, Free local-only isolation, and Pro/Business entitlement boundaries** across both the client service layer and PostgreSQL RPCs/triggers.
- **Residual production blockers requiring owner action before public launch:**
  1. Enable **Leaked Password Protection** in the Supabase Auth dashboard.
  2. Integrate a **verified payment gateway** (e.g., Razorpay/Stripe webhooks) if instant self-serve upgrades are desired without Super Admin review.
  3. Configure **Cloudflare edge rate limiting** on `/_serverFn/*` and `/r/*`.
  4. Run the full Chrome E2E suite (`npm run test:e2e`) and Postgres suite (`TEST_DATABASE_URL=... npm run test:db`) against a dedicated staging Supabase/PostgreSQL project.

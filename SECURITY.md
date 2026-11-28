# PettiPOS — Security

## Authentication

- Supabase Auth, email + password (min 6 chars; strength rules configurable in Supabase).
- Sessions live only in **httpOnly, SameSite=Lax, Secure (on HTTPS)** cookies set by server
  functions via `@supabase/ssr`. No access or refresh token is ever readable by JavaScript or
  stored in `localStorage`/`sessionStorage` (verified by the E2E suite).
- PKCE for email links; `/auth/callback` also accepts `token_hash` (cross-device). Post-auth
  redirects accept only same-site relative paths (`safeNext`).
- Password-reset requests never reveal whether an account exists.
- Expired/revoked sessions surface as `UNAUTHENTICATED`; the client clears its cache and returns
  to the start screen. Sign-out revokes the device's refresh token.
- Server functions are protected by TanStack Start's CSRF middleware (`src/start.ts`).

## Authorization

- **Shop resolution is server-side**: `requireShop()` derives the shop from the caller's verified
  membership; the browser never supplies a shop id.
- **RLS on all 12 tables.** Policies use `shop_id in (select my_shop_ids())` (a `SECURITY DEFINER`
  helper evaluated once per query).
- **Least privilege grants:** Supabase's default `ALL` grants to `anon`/`authenticated` are revoked.
  `authenticated` gets `SELECT` on shop tables; `INSERT/UPDATE/DELETE` only on `categories`
  (`name`) and `INSERT/UPDATE` on `customers` (`name, phone, notes`) — `shop_id` is immutable via
  column privileges. Sales, items, payments, stock, products, receipt tokens, audit logs and shops are
  writable **only** through the RPCs.
- **RPCs** re-check `auth.uid()` and membership, lock rows, validate inputs and compute all money
  values. Lookups by id return `NOT_FOUND` for other shops' rows (no existence oracle).
- **Composite foreign keys** make cross-shop references impossible at the data level.
- Function `EXECUTE` revoked from `PUBLIC`/`anon`; `anon` may call only `get_public_receipt`.
- Owner-only: shop settings changes, audit log reads.

## Financial integrity

Prices, subtotals, discounts, totals, paid/outstanding amounts and payment status are computed in
the database inside one transaction. The client's numbers are display-only; an `expected_total`
mismatch is rejected (`PRICE_CHANGED`). Overpayment, negative/over-subtotal discounts, negative
stock and double refunds are rejected. Sales are never deleted; refunds/voids are new ledger rows.
Concurrent checkouts cannot oversell tracked stock (row locks + post-decrement check — covered by a
concurrency test).

## Secrets

- Only the public Supabase URL and publishable/anon key are used. The **service-role key is not
  used anywhere** and must not be configured.
- `.env.example` contains placeholders only. No credentials in the repository or tests.
- The server never logs passwords or tokens; unexpected errors are logged without request bodies.

## Data privacy

- Customer data is optional. Public receipts show shop name/phone (phone can be hidden via
  `receipt_settings.showPhone`), sale lines and totals, and the customer's **name only**.
- Receipt links: 192-bit random tokens, stored as SHA-256 only, 90-day expiry, revocable
  (`revoke_receipt_tokens`), `noindex` and `no-referrer` on the page; malformed tokens are rejected
  before any query. QR codes are generated locally (the prototype sent receipt text to a third-party
  QR service — removed).
- CSV export is limited to the caller's shop (RLS + explicit filter) and neutralises spreadsheet
  formula injection.
- The draft cart in `localStorage` holds product ids, quantities, discount and note only. Offline
  queue and catalogue cache live in IndexedDB, scoped per user/shop, and the catalogue cache is
  cleared on sign-out.

## Rate limiting and abuse prevention

- Supabase Auth applies its own rate limits to sign-in, sign-up, password recovery and email sends
  (surfaced as `RATE_LIMITED`). Configure them in Supabase → Authentication → Rate limits.
- Brute-forcing receipt tokens is infeasible (2^192); invalid tokens cost one indexed lookup.
- Checkout is idempotent per transaction id; duplicate submissions return the original sale.
- **Not implemented in app memory:** application-level per-IP rate limiting on serverless functions (isolates do not share memory). Recommended: enable Vercel Firewall rate-limiting rules for `/_serverFn/*` and `/r/*` at the edge.

## Security testing performed

`tests/db/sello.db.test.ts` (real PostgreSQL, Supabase-like roles, RLS on) proves, with two users
and two shops: B cannot read A's products/customers/sales/payments/stock/categories/audit/receipt
tokens; cannot update/delete A's rows or move rows across shops; cannot use A's shop through any
RPC; cannot attach A's customer to B's sale; nobody (not even the owner) can write financial tables
directly or change the sale counter or memberships; anonymous users can read nothing and call
nothing except the public receipt. The browser E2E run additionally checks httpOnly cookies, no
tokens in storage, cross-shop isolation in the UI, and redirects for signed-out users.

## Known risks / follow-ups

- Staff roles exist in the schema, while the current SaaS workflow enforces a single-owner account per shop (no team/staff invitation UI).
- Offline "Sync anyway" lets a member record a sale despite stock/price conflicts (audited) on cloud plans (`pro`/`business`).
- The public receipt page is server-rendered with the anon key; keep RLS and grants as shipped.

## Plan Entitlements & SaaS Access Controls

- **Public vs Protected routes**: `/` (landing), `/signin`, `/signup`, `/pending`, `/account-status`, `/install`, `/r/$token` are separated from protected POS routes wrapped by `AppShell`.
- **Server-verified sessions & approvals**: `requireUser()` validates JWTs via `supabase.auth.getUser()`; `requireShop()` and SQL helpers (`is_account_approved()`, `my_shop_ids()`, `is_shop_member()`, `is_shop_owner()`, `_require_member()`, `create_shop()`) enforce `approval_status = 'approved'` and active/non-blocked subscriptions server-side.
- **Function Least Privilege**: All `004`–`007` RPCs and triggers have `EXECUTE` revoked from `PUBLIC`/`anon`; only `get_public_plans()` (`SECURITY INVOKER`) and `get_public_receipt(text)` (`SECURITY DEFINER`) are callable by `anon`.
- **HTTP Security Headers**: `src/server.ts` and `vercel.json` apply `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- **Plan-Tier Enforcement**:
  - `starter-free` operational data (products, categories, customers, sales) stays strictly in browser IndexedDB (`localPosStore`); cloud Postgres `BEFORE INSERT OR UPDATE` triggers (`trg_guard_free_*`) reject cloud operational writes for `free` (`FREE_LOCAL_ONLY`), `expired` (`SUBSCRIPTION_EXPIRED`), and `pending`/`suspended`/`cancelled` (`SUBSCRIPTION_BLOCKED`).
  - `pro` unlocks cloud Postgres storage, inventory alerts, credit tracking, CSV import/export, and standard reports while blocking Business RPCs.
  - `business` unlocks loyalty rules/ledger triggers, customer segmentation, promotional offers, and cost-honest business analytics.

# PettiPOS — Architecture

## Overview & Plan Storage Isolation

- **Centralized Entitlements (`src/lib/domain/entitlements.ts`)**: `resolveEntitlements(ctx)` computes active capabilities (`storageMode`, `productLimit`, `cloudSync`, `stockAlerts`, `customerCredit`, `csvTools`, `loyalty`, `customerSegmentation`, `promotions`, `profitAnalysis`).
- **Dual Operational Routing (`src/lib/services/index.ts`)**:
  - **Free (`storageMode === "local"`)**: Operational calls (`productService`, `categoryService`, `customerService`, `checkoutService`, `salesService`, `reportService`) route strictly to `localPosStore` (`src/lib/local-pos/store.ts`) backed by IndexedDB, capped at 10 products, and skip cloud offline queue syncing. Server Postgres triggers (`trg_guard_free_*`) reject cloud operational writes with `FREE_LOCAL_ONLY`.
  - **Pro & Business (`storageMode === "cloud"`)**: Full Supabase Postgres RPC execution with RLS, server-side stock/money math, offline IndexedDB queue sync, and Business loyalty/analytics endpoints (`businessService`).
- **PWA & Entry**: `LaunchIntroGate` displays the PettiPOS logo intro animation; `manifest.webmanifest` and `sw.js` support PWA install (`/install`).
- **Server Auth & Security Headers**: `src/server.ts` and `vercel.json` enforce HTTP security headers (`CSP`, `HSTS`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`); `requireUser()` verifies tokens via `supabase.auth.getUser()`, and `requireShop()` validates shop membership, approval status, and subscription state server-side.

## Overview

```
Browser (React UI, unchanged design)
  │  React Query (server state) · CartProvider · OfflineProvider (IndexedDB queue)
  │  src/lib/services/*  ── calls ──▶  TanStack Start server functions (POST, CSRF-protected)
  ▼                                      src/lib/api/*.functions.ts
Serverless SSR + Server Functions (Vercel / Nitro)
  │  @supabase/ssr server client, session in httpOnly cookies, publishable key only
  ▼
Supabase
  ├─ Auth (email + password, email confirmation, password recovery, PKCE)
  └─ Postgres: tables + RLS + SECURITY DEFINER RPCs (database/*.sql)
```

The browser **never** talks to Supabase directly and never holds tokens. All data access goes
through server functions that run as the signed-in user, so Row-Level Security applies to every
query. Financial writes happen only inside database functions, each a single transaction.

## Frontend

- **UI:** the original screens and components (`src/routes/*`, `src/components/sello/*`,
  `src/components/ui/*`) — visual design unchanged; logic rewired.
- **Server state:** TanStack React Query (`src/lib/hooks/queries.ts`): query keys, pagination
  (`useInfiniteQuery`, 50 per page), debounced server search, cache invalidation after mutations.
  Retries only transport errors; `UNAUTHENTICATED` anywhere clears the session (redirect to `/`).
- **Session / shop context:** `useSession()` (React Query `["session"]`) → user + membership
  (`role`, `shop`). `AppShell` redirects signed-out users to `/` and shop-less users to `/setup`
  (UX only — the server enforces access independently).
- **Cart:** `src/lib/state/cart.tsx` — client-only draft until checkout; persisted per shop in
  `localStorage` (lines, discount, note only; no personal data); one `transactionId` per checkout
  attempt for idempotency.
- **Catalogue:** loads up to 1,000 products for instant on-device search; above that, switches to
  server-side search (`list_products` with `ILIKE` + trigram index).
- **Offline:** `src/lib/state/offline.tsx` + `src/lib/offline/*` (see below).
- **Barcode Scanning (`src/lib/barcode/decoder.ts` + `src/components/sello/Scanner.tsx`):** Supports EAN-13, EAN-8, UPC-A, UPC-E, and Code 128 across USB/Bluetooth keyboard wedge, manual entry, and live browser camera (`getUserMedia` rear/front + optional torch/zoom/continuous focus). Probes native `BarcodeDetector.getSupportedFormats()` safely, initializes `@zxing/browser` (`TRY_HARDER` multi-pass frame/center-ROI/tilt/contrast decoding with `@zxing/browser` rotation `tempCanvasElement` workaround + spec-compliant UPC-E fallback), switches cleanly from broken native backends to ZXing mid-session, and normalizes UPC-A ↔ EAN-13 leading-zero variants without altering stored SKUs.
- **Domain logic (pure, unit-tested):** `src/lib/money.ts` (integer minor units),
  `src/lib/domain/{cart,csv,validation,types}.ts`, `src/lib/receipt/{document,pdf,qr}.ts`.

## Server layer

- `src/lib/server/supabase.server.ts` — per-request `createServerClient` with a cookie adapter on
  TanStack Start's `getCookies/setCookie`. Cookies: `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS.
  PKCE flow; tokens refreshed server-side and written back to cookies.
- `src/lib/server/run.server.ts` — `run()` wraps every handler and returns
  `{ ok: true, data } | { ok: false, error: { code, message, details? } }`; maps Postgres/PostgREST
  and Supabase Auth errors to stable codes without leaking internals; `requireUser()` /
  `requireShop()` resolve the caller's shop **server-side from verified membership**.
- `src/lib/api/*.functions.ts` — server functions by domain: auth, shop/settings/summary,
  catalogue (products, categories, stock, import/export), customers/payments, sales/checkout/
  refunds/receipts. Inputs validated with the shared Zod schemas (`src/lib/domain/validation.ts`).
- `src/lib/services/index.ts` — client service modules named per domain (`authService`,
  `productService`, `checkoutService`, `paymentService`, `receiptService`, …) that unwrap results.

## Authentication

Email + password via Supabase Auth. Sign-up sends a confirmation email when enabled (the UI shows
"Confirm your email"); links land on `/auth/callback`, which completes either a PKCE `code` or a
`token_hash` + `type` (cross-device) and redirects to a validated same-site path. Password reset:
`/signin` → "Forgot password?" → email → `/auth/callback` → `/reset-password`. Sign-out revokes the
device session and clears cookies, React Query cache, cart and the cached catalogue.

## Database

See `DATABASE.md`. Key ideas: NUMERIC money, composite foreign keys that make cross-shop references
impossible, financial tables writable only through `SECURITY DEFINER` RPCs that re-check membership,
per-shop sale numbering under a row lock, stock decremented under row locks with a movement ledger.

## Receipts

Receipts render from the stored sale (snapshots of names and prices). Sharing:
- **WhatsApp:** manual `wa.me` share with the receipt text and a secure link.
- **Link / QR:** `create_receipt_token` returns a random 192-bit token once; only its SHA-256 is
  stored; 90-day expiry; revocable. Public page `/r/<token>` (SSR, `noindex`, `no-referrer`) shows
  only receipt data — no customer phone, no IDs. QR codes are generated in the browser.
- **PDF:** generated from the transaction without dependencies — a text PDF with standard fonts, or
  an image-based PDF when names use scripts those fonts can't draw (Malayalam, Hindi).
- **Print:** browser print; app navigation is hidden in print.

## Offline & PWA

PettiPOS includes a PWA manifest (`/manifest.webmanifest`) and service worker (`/sw.js`) for shell assets.
For Pro/Business cloud shops, if connectivity drops while open: the last loaded catalogue is used (cached in IndexedDB), the cart keeps working, and a completed sale is stored in IndexedDB with its unique `localTransactionId` and shown as "saved offline". Sync runs on reconnect, at startup and every 30 s, oldest first. The server's `(shop_id, local_transaction_id)` uniqueness makes retries idempotent; a sale leaves the queue only after the server confirms it. Business conflicts (price changed, stock short, product removed) are parked under *More → Offline sales* for the owner to **Sync anyway** (audited, ignores price/stock checks), **Retry**, or **Discard**. For Free-plan accounts, all operational storage stays strictly local in IndexedDB.

## Deployment

Standard Nitro build (`npm run build`) outputting Vercel Build Output API v3 (`.vercel/output`). Required environment:
`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_SITE_URL`. See `DEPLOYMENT.md`.

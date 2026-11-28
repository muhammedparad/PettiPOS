# PettiPOS — Project audit (Phase 0 baseline)

Audit of the initial prototype baseline before production engineering changes. Later documents describe the system as built.

## 1. Architecture as found

- **Framework:** TanStack Start 1.168 (React 19, file-based routing, SSR), Vite 8, TypeScript (strict,
  `exactOptionalPropertyTypes`), Tailwind CSS v4 (tokens in `src/styles.css`), shadcn/Radix UI kit in
  `src/components/ui/`, `sonner` toasts, `@tanstack/react-query` installed but unused.
- **Hosting target:** Nitro / Vercel Build Output API or Cloudflare Worker build via Vite (`npm run build`).
- **Repository rules (`AGENTS.md`):** Managed database migrations (`supabase/migrations/` must not be
  edited by hand — SQL lives in `database/`), secrets managed outside source control, and generated files (`src/routeTree.gen.ts`) auto-generated.

## 2. Routes and screens

| Route | Screen | Behaviour found |
| --- | --- | --- |
| `/` | Splash → Welcome | 1.1 s splash; redirects if a (fake) user exists |
| `/signup`, `/signin` | Auth | `setTimeout` fake; any email/password "signs in"; reset link never sent |
| `/setup` | 3-step onboarding | Saves shop to localStorage; says "we've added sample products" |
| `/sell` | Product grid + cart | Mock products; cart in context; checkout `setTimeout` 700 ms |
| `/products` | List, sheet form, CSV | Mock CRUD; hard delete; CSV import writes immediately, no preview |
| `/sales` | History + detail + refund | Status flag only; no money/stock reversal |
| `/customers` | List + detail | Balance = sum of credit sale totals; no way to record a payment |
| `/more` | Summary, settings, language, account, help, about, logout | Summary sums sale totals by sale method |

Shell: `AppShell` (sidebar ≥lg, rail md, bottom nav mobile), `PageHeader`, `EmptyState`.
Components: `Cart.tsx` (cart → checkout steps), `Receipt.tsx` (card, WhatsApp/QR/PDF/Print, success),
`Scanner.tsx` (camera `BarcodeDetector` + manual entry), `Choice.tsx`, `AuthLayout.tsx`, `Logo.tsx`.

## 3. State and mock functionality

All application state lived in `src/lib/store.tsx`: one React context persisted to
`localStorage["sello-state-v1"]`, seeded with 12 sample products, 5 categories and 3 customers.

| Area | Mock behaviour |
| --- | --- |
| Auth | No credentials, no sessions; "user" object in localStorage |
| Prices | Totals computed in the browser with floats |
| Sale numbers | `1001 + sales.length` (collides across devices) |
| Stock | `Math.max(0, stock - qty)` in the browser; no movement history |
| Refund | Sets `status: "refunded"`; payments and stock untouched |
| Credit | No payments; outstanding = sum of credit sale totals |
| Receipts | QR image fetched from `api.qrserver.com` **with the full receipt text** (privacy leak); "PDF" = print dialog |
| CSV | Parsed with a regex; imports rows immediately |
| Summary | Groups sale totals by sale payment method (not payment records) |

## 4. Technical and security risks found

1. No backend: data is per-browser, lost on clearing storage, not shared, trivially editable.
2. No authentication or authorization; no shop isolation.
3. Financial values computed client-side with floating point.
4. Receipt data sent to a third-party QR service.
5. Sale numbering and stock non-atomic; concurrent devices would corrupt data.
6. Product delete removes history; refunds do not reverse money or stock.
7. Tests: one routing test only. Lint: 415 pre-existing Prettier errors.

## 5. Backend and security requirements derived

- Supabase Auth with server-managed sessions (no tokens in `localStorage`).
- Multi-shop schema with RLS on every table; membership-verified server operations.
- Atomic, idempotent, price-authoritative checkout in the database.
- Credit/payment ledger; refunds and voids that preserve history; stock movement ledger.
- Unguessable, expiring, revocable public receipt links; local QR generation; real PDF.
- Shop-local daily summary from payment records.

## 6. Plan (executed — see `TASKS.md`)

Phase 0 audit → 1 backend foundation (schema, RLS, auth, server layer) → 2 products/categories →
3 sell/cart → 4 checkout/payments → 5 receipts → 6 sales/refunds → 7 customers/credit → 8 stock →
9 import/export → 10 summary/settings → 11 scanner → 12 offline → 13 security & QA.

## 7. Existing functionality that must not break (UI baseline)

Every screen, layout, navigation pattern, component style and animation listed in §2 — verified
after implementation by pixel comparison against this baseline (see `TESTING.md` §UI regression).

## 8. Project-specific restriction conflicts

| Restriction (AGENTS.md) | Conflict | Resolution |
| --- | --- | --- |
| Do not add/edit `supabase/migrations/` | Production setup requires a database schema | SQL delivered in `database/` (`001`–`008`) for applying via Supabase SQL editor or migration workflow. Nothing written to `supabase/migrations/`. |
| Do not edit generated files | New routes change `src/routeTree.gen.ts` | Not edited by hand; regenerated by the TanStack router plugin during `vite build`. |
| No secrets committed | App needs Supabase URL/key | Only public values used (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SITE_URL`); `.env.example` has placeholders only; no service-role key anywhere. |

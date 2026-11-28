# PettiPOS — Your shop. Your sales. Simplified.

Point of sale for small retail shops: fast counter checkout, barcode scanning, inventory tracking, customer balances, loyalty rewards, and digital receipts.
Built with TanStack Start, React, TypeScript, Tailwind CSS, Nitro, and Supabase.

## Run locally (local mode)

Needs [Node.js](https://nodejs.org) 20 or newer.

- **Windows:** double-click `run-local.cmd` in this folder.
- **Any OS:** `npm install`, then `npm run dev:local`.

This starts PettiPOS at `http://127.0.0.1:3000` with a local database (embedded PostgreSQL running the `database/*.sql` schema and security rules). Data is saved in `.sello-local/` inside the project; delete that folder to reset. Local mode is for development and testing — production runs on Supabase and Vercel.

## Production setup (Supabase + Vercel)

1. **Database:** create a Supabase project and run `database/001_schema.sql` through `database/008_checkout_balances_loyalty.sql` in numerical order (see `database/README.md`).
2. **Auth:** in Supabase Authentication → URL Configuration, set **Site URL** to your production URL and add `https://<your-domain>/auth/callback` to **Redirect URLs** (see `DEPLOYMENT.md`).
3. **Environment:** copy `.env.example` to `.env.local` (or configure in Vercel Project Settings) with `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_SITE_URL` (never set the service-role key).
4. **Run / Build:**

```sh
npm install
npm run dev        # http://localhost:8080
npm run build      # production build (supports Vercel Build Output API)
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev:local` | Run locally with the embedded database |
| `npm run dev` / `build` / `preview` | Develop, build production bundle, and preview |
| `npm run typecheck` | TypeScript (`tsc --noEmit`) |
| `npm test` | Vitest suite (unit, UI workflows, and PGlite PostgreSQL + RLS tests) |
| `npm run test:db` | PostgreSQL integration tests (needs `TEST_DATABASE_URL`, Postgres 15+) |
| `npm run test:e2e` | Browser journey (needs a running app and Chrome; see `TESTING.md`) |
| `npm run lint` | ESLint & Prettier check |

## Documentation

`PROJECT.md` (scope) · `ARCHITECTURE.md` · `DATABASE.md` · `SECURITY.md` · `API.md` · `TESTING.md` · `DEPLOYMENT.md` · `CHANGELOG.md`.

## Stack

TanStack Start · React · TypeScript · Tailwind CSS · Nitro · Supabase (Postgres, Auth, RLS)

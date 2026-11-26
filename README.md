# SELLO — Sell. Done.

The simplest point of sale for small retail shops: pick products, take payment, share the receipt.
Built with TanStack Start, React, TypeScript, Tailwind CSS and Supabase. Connected to
[Lovable](https://lovable.dev).

## Run it on your computer (local mode — no accounts needed)

Needs [Node.js](https://nodejs.org) 20 or newer.

- **Windows:** double-click `run-local.cmd` in this folder.
- **Any OS:** `npm install` (or `bun install`), then `npm run dev:local`.

This starts SELLO at http://127.0.0.1:3000 together with a local database (embedded PostgreSQL
running the real `database/*.sql` schema and security rules). Data is saved in `.sello-local/`
inside the project, so it survives restarts; delete that folder to start fresh. Sign-up is
confirmed automatically and "emails" (password reset links) are printed in the console window.
Local mode is for trying SELLO and development only — production uses Supabase (below).

## Getting started (production, Supabase)

1. **Database:** create a Supabase project and apply `database/001_schema.sql`,
   `002_functions.sql`, `003_security.sql` in order (see `database/README.md` — with Lovable, ask it
   to create the migration from these files).
2. **Auth:** set Site URL and add `<your-url>/auth/callback` to Redirect URLs (see `DEPLOYMENT.md`).
3. **Environment:** copy `.env.example` to `.env.local` and fill `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` (never the service-role key).
4. Run:

```sh
npm install
npm run dev        # http://localhost:3000
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev:local` | Run locally with the embedded database (no Supabase needed) |
| `npm run dev` / `build` / `preview` | Develop against Supabase, build the Cloudflare Worker bundle, preview |
| `npm run typecheck` | TypeScript |
| `npm test` | Unit tests |
| `npm run test:db` | Database integration tests (needs `TEST_DATABASE_URL`, Postgres 15+) |
| `npm run test:e2e` | Browser journey (needs a running app and Chrome; see `TESTING.md`) |
| `npm run lint` | ESLint |

## Documentation

`PROJECT.md` (scope) · `ARCHITECTURE.md` · `DATABASE.md` · `SECURITY.md` · `API.md` ·
`TESTING.md` · `DEPLOYMENT.md` · `TASKS.md` · `CHANGELOG.md` · `PROJECT_AUDIT.md` (starting point).

## Built with

TanStack Start · React · TypeScript · Tailwind CSS · Supabase (Postgres, Auth, RLS)

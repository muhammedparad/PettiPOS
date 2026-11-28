# PettiPOS — Production Deployment (Vercel + Supabase)

PettiPOS builds natively for **Vercel** (Nitro Build Output API v3 via `npm run build`) backed by **Supabase** (Auth + PostgreSQL with Row-Level Security).

## 1. Create and initialize the database

1. Create a Supabase project.
2. Open **SQL Editor** in the Supabase dashboard and run all SQL files in **exact numerical order**:
   - `database/001_schema.sql`
   - `database/002_functions.sql`
   - `database/003_security.sql`
   - `database/004_saas_platform.sql`
   - `database/005_business_loyalty_analytics.sql`
   - `database/006_plan_entitlements_and_offers.sql`
   - `database/007_security_remediation.sql`
   - `database/008_checkout_balances_loyalty.sql`
3. Check **Database → Tables**: verify **RLS is enabled** on every table.
4. Run `database/test/supabase_stub.sql` **only** in local test runners — never in production.

## 2. Configure Authentication (Supabase → Authentication)

- **Providers → Email:** enabled, with **Confirm email** turned ON in production.
- **URL Configuration:**
  - **Site URL:** `https://<your-production-domain>`
  - **Redirect URLs:** `https://<your-production-domain>/auth/callback` (plus `http://localhost:8080/auth/callback` for local development).
- **Email templates (recommended):** support cross-device email confirmation and password recovery:
  - Confirm signup: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup&next=/pending`
  - Reset password: `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`
- **SMTP:** configure custom SMTP for production delivery (Supabase's default sender is rate-limited).
- **Rate limits:** review **Authentication → Rate Limits**.

## 3. Configure Environment Variables (Vercel Project Settings)

Set these variables for Production & Preview environments:

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase Publishable / Anon Key |
| `VITE_SITE_URL` | Canonical production URL (`https://your-domain.com`) for email and receipt links |

**Never** set `SUPABASE_SERVICE_ROLE_KEY` anywhere in Vercel or client builds.

## 4. Deploy to Vercel

- Framework Preset: **Vite** (or zero-config `vercel.json` + Nitro Vercel Build Output API)
- Build Command: `npm run build`
- Security & caching headers (`CSP`, `HSTS`, `X-Frame-Options`, `Permissions-Policy`, `/assets/*` immutable caching, `/_serverFn/*` & `/auth/*` `no-store`) are configured in `vercel.json` and `src/server.ts`.

## 5. Edge Rate Limiting (Vercel Firewall / WAF)

Configure Vercel Firewall rate-limiting rules on:
- `POST /_serverFn/*` (auth, checkout, admin/shop mutations)
- `GET /r/*` (public receipt token lookups)

## 6. Verification Checklist

```bash
npm install
npm run lint && npm run typecheck && npm test && npm run build
```

- [ ] `database/001` through `008` applied in order; RLS enabled on all tables
- [ ] Zero service-role keys configured anywhere
- [ ] `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_SITE_URL` configured in Vercel
- [ ] Supabase Site URL and Redirect URLs match your production domain
- [ ] Confirm email ON, custom SMTP configured, and Supabase Auth rate limits reviewed
- [ ] Vercel Firewall rate limits enabled for `/_serverFn/*` and `/r/*`
- [ ] Cross-shop isolation verified with two accounts on the live domain
- [ ] Supabase Database Backups enabled

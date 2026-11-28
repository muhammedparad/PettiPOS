# PettiPOS Database

SQL scripts for the Supabase (PostgreSQL 15+) backend. Apply all files **in exact order**:

| File | What it does |
| --- | --- |
| `001_schema.sql` | Core tables, constraints, indexes, triggers (money is `NUMERIC(12,2)`) |
| `002_functions.sql` | Authoritative POS RPCs (`checkout_sale`, refunds, payments, stock, receipts, daily summary, import) |
| `003_security.sql` | Row-Level Security policies and least-privilege grants |
| `004_saas_platform.sql` | SaaS plans, shop subscriptions, user approval profiles, Super Admin controls |
| `005_business_loyalty_analytics.sql` | Business-plan loyalty settings/ledger, promotional offers, profit & analytics schema |
| `006_plan_entitlements_and_offers.sql` | Tier enforcement triggers (`FREE_LOCAL_ONLY`, product/sale limits), plan transitions, cloud migration |
| `007_security_remediation.sql` | Privilege lockdown, approval checks, trial-abuse guard, hardened Business RPCs |
| `008_checkout_balances_loyalty.sql` | Cash tendered/change calculation, two-way customer obligations ledger, loyalty earn/redeem/refund triggers |

All scripts are written to be **idempotent** (safe to re-run in order).

## Applying to Supabase

Open **SQL Editor** in your Supabase dashboard (or run via your Supabase migration pipeline) and execute `001` through `008` in order.

`database/test/supabase_stub.sql` is **for local automated tests only** (imitates Supabase `auth` schema and roles on local Postgres/PGlite). Never run it on production Supabase.

## Post-Apply Checklist

- **Supabase → Authentication → URL Configuration:** set **Site URL** to your production URL and add `https://<your-domain>/auth/callback` to **Redirect URLs** (see `DEPLOYMENT.md`).
- **Supabase → Database → Tables:** confirm **RLS is enabled** on every table in `public`.

# SELLO database

SQL for the Supabase (PostgreSQL) backend. Apply the three files **in order**:

| File | What it does |
| --- | --- |
| `001_schema.sql` | Tables, constraints, indexes, triggers (money is `NUMERIC(12,2)`) |
| `002_functions.sql` | Authoritative business logic as `SECURITY DEFINER` functions (checkout, refunds, payments, stock, receipts, summary, import) |
| `003_security.sql` | Row-Level Security policies and least-privilege grants |

All three are written to be **re-runnable** (idempotent) on the same project.

## Why this folder is not `supabase/migrations/`

This project is connected to Lovable. `AGENTS.md` says Lovable manages the database and that
`supabase/migrations/` must not be added or edited by hand. To respect that, the SQL lives here.
Pick **one** of these ways to apply it:

1. **Lovable Cloud (recommended if you use Lovable):** in the Lovable chat, ask:
   *"Create a database migration with the exact contents of `database/001_schema.sql`, then
   `002_functions.sql`, then `003_security.sql`, in that order, without changing them."*
   Lovable will create and run the migration itself, keeping its history consistent.
2. **Your own Supabase project:** open *SQL Editor* in the Supabase dashboard and run the three
   files in order.

`test/supabase_stub.sql` is **for local tests only** (it imitates Supabase's `auth` schema and
roles on a plain Postgres). Never run it on Supabase.

## After applying

- Supabase → Authentication → URL configuration: set **Site URL** to your app URL and add
  `https://<your-app>/auth/callback` to **Redirect URLs** (see `DEPLOYMENT.md`).
- Verify RLS is on: Supabase → Database → Tables — every SELLO table shows "RLS enabled".

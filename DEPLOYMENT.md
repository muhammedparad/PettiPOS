# SELLO — Deployment

SELLO deploys exactly as before through Lovable (Cloudflare Worker build from `vite build`). It now
needs a Supabase project. **Nothing is deployed yet** — follow these steps.

## 1. Create the database

1. Create a Supabase project (or enable Lovable Cloud, which provisions one).
2. Apply `database/001_schema.sql`, `002_functions.sql`, `003_security.sql` **in order**
   (see `database/README.md` — ask Lovable to create the migration, or use the SQL editor).
3. Check Database → Tables: all 12 SELLO tables show **RLS enabled**.

## 2. Configure authentication (Supabase → Authentication)

- **Providers → Email:** enabled. Decide on **Confirm email** (recommended ON in production).
- **URL Configuration:**
  - Site URL: `https://<your-domain>`
  - Redirect URLs: `https://<your-domain>/auth/callback` (add your Lovable preview URL too, e.g.
    `https://<id>.lovable.app/auth/callback`, and `http://localhost:3000/auth/callback` for dev).
- **Email templates (optional, recommended):** the default templates work (PKCE `code` flow).
  For links that also work when opened on a different device, change the *Confirm signup* and
  *Reset password* links to:
  `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup&next=/setup` and
  `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password`.
- **SMTP:** Supabase's built-in email sender is rate-limited and meant for testing; configure your
  own SMTP for production.
- **Rate limits:** review Authentication → Rate limits.

## 3. Set environment variables

In Lovable (or your host) set:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable (anon) key |
| `VITE_SITE_URL` (optional) | Canonical app URL used in email and receipt links |

Never set the service-role key. If you enable Lovable Cloud, check that it exposes the URL and
publishable key under these names (it normally does); otherwise add them.

## 4. Build and verify

```bash
npm install
npm run typecheck && npm test && npm run build
```
Then, on the deployed URL: sign up, create a shop, add a product, sell it, open the receipt link
in a private window, refund it, and confirm a second account sees none of it
(or run `npm run test:e2e` against it — see `TESTING.md`).

## 5. Recommended edge settings (Cloudflare)

- Rate-limit `POST /_serverFn/*` and `GET /r/*` per IP.
- Keep HTTPS-only (session cookies are `Secure` on HTTPS).

## Security checklist

- [ ] All three SQL files applied in order; RLS enabled on every table
- [ ] No service-role key in any environment variable
- [ ] Site URL and redirect URLs set; no wildcard redirect to foreign domains
- [ ] Confirm email ON and custom SMTP configured (production)
- [ ] Auth rate limits reviewed
- [ ] Cross-shop check done with two accounts on the deployed site
- [ ] Database backups enabled (Supabase → Database → Backups)

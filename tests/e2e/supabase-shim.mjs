// The E2E suites use the same local backend as `npm run dev:local`.
// Point it at a real PostgreSQL server with DATABASE_URL, or omit it to use the embedded one:
//   DATABASE_URL=postgresql://postgres@localhost:5432/sello_e2e node tests/e2e/supabase-shim.mjs
import "../../scripts/local-supabase.mjs";

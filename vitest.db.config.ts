import { defineConfig } from "vitest/config";

// Database integration tests: real PostgreSQL, Supabase-like roles, RLS on.
// Run with: TEST_DATABASE_URL=postgresql://postgres@localhost:5432/postgres npm run test:db
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});

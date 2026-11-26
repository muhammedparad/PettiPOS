// `npm run dev:local` — run SELLO on http://localhost:3000 with a local database.
// Starts the local Supabase-compatible backend (embedded PostgreSQL with SELLO's real
// schema and security rules, data kept in ./.sello-local) and the app's dev server,
// then opens the browser. For development and demos only — production uses Supabase.
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_PORT = process.env.APP_PORT ?? "3000";
const { anonKey } = await import("./local-supabase.mjs");
const apiPort = process.env.LOCAL_SUPABASE_PORT ?? "54321";

const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
if (!fs.existsSync(viteBin)) {
  console.error("Packages are not installed yet. Run `npm install` (or `bun install`) first.");
  process.exit(1);
}
const child = spawn(
  process.execPath,
  [viteBin, "dev", "--host", "127.0.0.1", "--port", APP_PORT, "--strictPort", "--open"],
  {
    cwd: ROOT,
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_SUPABASE_URL: `http://127.0.0.1:${apiPort}`,
      VITE_SUPABASE_PUBLISHABLE_KEY: anonKey,
    },
  },
);
console.log(`\n  SELLO (local mode) → http://127.0.0.1:${APP_PORT}   ·   press Ctrl+C to stop\n`);
const stop = () => {
  child.kill();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
child.on("exit", (code) => process.exit(code ?? 0));

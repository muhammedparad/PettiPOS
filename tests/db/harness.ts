import { readFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

/**
 * Database test harness. Creates a throwaway database, applies the Supabase stub
 * and SELLO's schema, and lets tests run SQL as `authenticated` (with a JWT sub)
 * or as `anon` — exactly how PostgREST runs requests in Supabase.
 *
 * Requires TEST_DATABASE_URL pointing at a Postgres 15+ server where the user can
 * create databases, e.g. postgresql://postgres@localhost:5432/postgres
 */
export const DB_URL = process.env["TEST_DATABASE_URL"];

const root = path.resolve(__dirname, "../..");
const files = [
  "database/test/supabase_stub.sql",
  "database/001_schema.sql",
  "database/002_functions.sql",
  "database/003_security.sql",
];

export type Db = {
  pool: pg.Pool;
  admin: (sql: string, params?: unknown[]) => Promise<pg.QueryResult>;
  asUser: <T>(uid: string | null, fn: (q: Query) => Promise<T>) => Promise<T>;
  rpc: <T = unknown>(uid: string | null, fn: string, args?: Record<string, unknown>) => Promise<T>;
  createUser: (email: string) => Promise<string>;
  drop: () => Promise<void>;
};
export type Query = (sql: string, params?: unknown[]) => Promise<pg.QueryResult>;

export async function createTestDb(): Promise<Db> {
  if (!DB_URL) throw new Error("TEST_DATABASE_URL is not set");
  const name = `sello_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const adminPool = new pg.Pool({ connectionString: DB_URL, max: 2 });
  await adminPool.query(`create database ${name}`);
  await adminPool.end();

  const url = new URL(DB_URL);
  url.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: url.toString(), max: 12 });
  pool.on("error", () => undefined); // connections are terminated on drop
  for (const f of files) await pool.query(readFileSync(path.join(root, f), "utf8"));

  const asUser = async <T>(uid: string | null, fn: (q: Query) => Promise<T>): Promise<T> => {
    const c = await pool.connect();
    try {
      await c.query("begin");
      await c.query(uid ? "set local role authenticated" : "set local role anon");
      if (uid) await c.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
      const result = await fn((sql, params) => c.query(sql, params as unknown[]));
      await c.query("commit");
      return result;
    } catch (e) {
      await c.query("rollback").catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  };

  const rpc = async <T>(
    uid: string | null,
    fn: string,
    args: Record<string, unknown> = {},
  ): Promise<T> => {
    const keys = Object.keys(args);
    const sql = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    const values = keys.map((k) => {
      const v = args[k];
      return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
    });
    return asUser(uid, async (q) => (await q(sql, values)).rows[0].r as T);
  };

  return {
    pool,
    admin: (sql, params) => pool.query(sql, params as unknown[]),
    asUser,
    rpc,
    createUser: async (email) => {
      const r = await pool.query(
        "insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id",
        [email],
      );
      return r.rows[0].id as string;
    },
    drop: async () => {
      await pool.end();
      const p = new pg.Pool({ connectionString: DB_URL, max: 1 });
      await p.query(`drop database if exists ${name} with (force)`);
      await p.end();
    },
  };
}

/** Assert a promise rejects with a SELLO error code (Postgres message). */
export async function expectCode(p: Promise<unknown>, code: string): Promise<pg.DatabaseError> {
  try {
    await p;
  } catch (e) {
    const err = e as pg.DatabaseError;
    if (err.message !== code && err.code !== code) {
      throw new Error(`Expected ${code} but got ${err.code}: ${err.message} (${err.hint ?? ""})`);
    }
    return err;
  }
  throw new Error(`Expected ${code} but the call succeeded`);
}

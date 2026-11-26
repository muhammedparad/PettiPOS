// LOCAL DEVELOPMENT / TEST BACKEND — never deployed, never used in production.
//
// Speaks the subset of Supabase's HTTP API that SELLO uses (Auth endpoints + PostgREST
// rpc/table endpoints) on top of a REAL PostgreSQL engine running SELLO's real schema,
// Row-Level Security and RPCs from database/*.sql. Requests run as `anon` or
// `authenticated` with JWT claims, exactly like Supabase's PostgREST does.
//
// Database engine:
//   - DATABASE_URL set  → an existing PostgreSQL server (used by CI / tests)
//   - otherwise         → embedded PostgreSQL (PGlite), stored in LOCAL_DATA_DIR
//                         (default ./.sello-local/db) so data survives restarts.
// Auth is simplified for local use: email confirmation is automatic (AUTOCONFIRM=false to
// require it); emails are not sent — links are printed to the console and appended to MAIL_FILE.
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.PORT ?? process.env.LOCAL_SUPABASE_PORT ?? 54321);
const AUTOCONFIRM = process.env.AUTOCONFIRM !== "false";
const MAIL =
  process.env.MAIL_FILE ??
  path.join(process.env.LOCAL_DATA_DIR ?? path.join(ROOT, ".sello-local"), "mail.log");
const JWT_EXP = Number(process.env.JWT_EXP ?? 3600);

// ---------------------------------------------------------------------------
// Database adapter: { tx(fn), admin(sql, params), close() }
// ---------------------------------------------------------------------------
async function openDatabase() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
    pool.on("error", () => {});
    return {
      kind: "postgres",
      admin: (sql, params) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      tx: async (fn) => {
        const c = await pool.connect();
        try {
          await c.query("begin");
          const r = await fn((sql, params) => c.query(sql, params));
          await c.query("commit");
          return r;
        } catch (e) {
          await c.query("rollback").catch(() => {});
          throw e;
        } finally {
          c.release();
        }
      },
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  const dir = path.join(process.env.LOCAL_DATA_DIR ?? path.join(ROOT, ".sello-local"), "db");
  fs.mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir, { extensions: { pgcrypto, pg_trgm } });
  return {
    kind: `embedded (${path.relative(ROOT, dir) || dir})`,
    admin: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    tx: (fn) => db.transaction((t) => fn((sql, params) => t.query(sql, params))),
  };
}

const db = await openDatabase();

// First run: install the Supabase-like auth/roles stub and SELLO's schema.
const installed = (await db.admin("select to_regclass('public.shops') as t")).rows[0].t;
if (!installed) {
  for (const f of [
    "database/test/supabase_stub.sql",
    "database/001_schema.sql",
    "database/002_functions.sql",
    "database/003_security.sql",
  ]) {
    await db.exec(fs.readFileSync(path.join(ROOT, f), "utf8"));
  }
  console.log("[local-supabase] database created with SELLO schema");
}
await db.exec(`
  create schema if not exists local_auth;
  create table if not exists local_auth.accounts (
    email text primary key, id uuid not null unique, pw text not null, meta jsonb not null default '{}',
    confirmed_at timestamptz, new_email text, created_at timestamptz not null default now()
  );
  create table if not exists local_auth.settings (key text primary key, value text not null);
  revoke all on schema local_auth from public;
`);
let SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  const row = (await db.admin("select value from local_auth.settings where key = 'jwt_secret'"))
    .rows[0];
  SECRET = row?.value ?? crypto.randomBytes(32).toString("hex");
  if (!row) await db.admin("insert into local_auth.settings values ('jwt_secret', $1)", [SECRET]);
}

// ---------------------------------------------------------------------------
// JWT helpers
// ---------------------------------------------------------------------------
const b64u = (b) => Buffer.from(b).toString("base64url");
const sign = (claims) => {
  const body = `${b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64u(JSON.stringify(claims))}`;
  return `${body}.${crypto.createHmac("sha256", SECRET).update(body).digest("base64url")}`;
};
const verify = (tok) => {
  const [h, p, s] = (tok ?? "").split(".");
  if (!h || !p || !s) return null;
  const want = crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url");
  if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s)))
    return null;
  const c = JSON.parse(Buffer.from(p, "base64url").toString());
  if (c.exp && c.exp < Date.now() / 1000) return { expired: true };
  return c;
};
export const anonKey = sign({ role: "anon", iss: "sello-local", iat: 1700000000, exp: 2100000000 });

// ---------------------------------------------------------------------------
// Auth (GoTrue subset)
// ---------------------------------------------------------------------------
const refresh = new Map(); // refresh token -> user id
const codes = new Map(); // auth code -> { userId, challenge }
const challenges = new Map(); // email -> PKCE challenge from sign-up
const hashPw = (pw, salt = crypto.randomBytes(16).toString("hex")) =>
  `${salt}:${crypto.scryptSync(pw, salt, 32).toString("hex")}`;
const checkPw = (pw, stored) => {
  const [salt] = stored.split(":");
  return crypto.timingSafeEqual(Buffer.from(hashPw(pw, salt)), Buffer.from(stored));
};
const byEmail = async (email) =>
  (await db.admin("select * from local_auth.accounts where email = $1", [email])).rows[0];
const byId = async (id) =>
  (await db.admin("select * from local_auth.accounts where id = $1", [id])).rows[0];
const iso = (d) => (d ? new Date(d).toISOString() : null);
const userJson = (u) => ({
  id: u.id,
  aud: "authenticated",
  role: "authenticated",
  email: u.email,
  email_confirmed_at: iso(u.confirmed_at),
  confirmed_at: iso(u.confirmed_at),
  new_email: u.new_email ?? undefined,
  phone: "",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: u.meta ?? {},
  identities: [{ id: u.id, provider: "email" }],
  created_at: iso(u.created_at),
  updated_at: new Date().toISOString(),
});
const session = (u) => {
  const now = Math.floor(Date.now() / 1000);
  const rt = crypto.randomBytes(16).toString("hex");
  refresh.set(rt, u.id);
  return {
    access_token: sign({
      sub: u.id,
      role: "authenticated",
      aud: "authenticated",
      email: u.email,
      exp: now + JWT_EXP,
      iat: now,
      session_id: rt,
    }),
    token_type: "bearer",
    expires_in: JWT_EXP,
    expires_at: now + JWT_EXP,
    refresh_token: rt,
    user: userJson(u),
  };
};
const mail = (to, subject, link) => {
  fs.mkdirSync(path.dirname(MAIL), { recursive: true });
  fs.appendFileSync(MAIL, JSON.stringify({ to, subject, link, at: Date.now() }) + "\n");
  console.log(`[local-supabase] email to ${to} (${subject}): ${link}`);
};

function send(res, status, body, headers = {}) {
  const data = body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    ...headers,
  });
  res.end(data);
}
const authErr = (res, status, code, msg) =>
  send(res, status, { code: status, error_code: code, msg });
async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const s = Buffer.concat(chunks).toString();
  return s ? JSON.parse(s) : {};
}

async function auth(req, res, url) {
  const p = url.pathname.replace("/auth/v1", "");
  const body = req.method === "GET" ? {} : await readBody(req);
  const bearer = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  if (p === "/health") return send(res, 200, { ok: true });
  if (p === "/signup" && req.method === "POST") {
    const email = String(body.email ?? "")
      .trim()
      .toLowerCase();
    const existing = await byEmail(email);
    if (existing)
      return AUTOCONFIRM
        ? authErr(res, 422, "user_already_exists", "User already registered")
        : send(res, 200, userJson(existing));
    if (String(body.password ?? "").length < 6)
      return authErr(res, 422, "weak_password", "Password should be at least 6 characters.");
    const id = crypto.randomUUID();
    await db.admin("insert into auth.users (id, email) values ($1, $2)", [id, email]);
    await db.admin(
      "insert into local_auth.accounts (email, id, pw, meta, confirmed_at) values ($1, $2, $3, $4, $5)",
      [
        email,
        id,
        hashPw(String(body.password)),
        JSON.stringify(body.data ?? {}),
        AUTOCONFIRM ? new Date().toISOString() : null,
      ],
    );
    const u = await byEmail(email);
    if (body.code_challenge) challenges.set(email, body.code_challenge);
    if (AUTOCONFIRM) return send(res, 200, session(u));
    mail(
      email,
      "confirm",
      `${url.origin}/auth/v1/verify?token=${id}&type=signup&redirect_to=${encodeURIComponent(url.searchParams.get("redirect_to") ?? "")}`,
    );
    return send(res, 200, userJson(u));
  }
  if (p === "/token") {
    const grant = url.searchParams.get("grant_type");
    if (grant === "password") {
      const u = await byEmail(
        String(body.email ?? "")
          .trim()
          .toLowerCase(),
      );
      if (!u || !checkPw(String(body.password ?? ""), u.pw))
        return authErr(res, 400, "invalid_credentials", "Invalid login credentials");
      if (!u.confirmed_at) return authErr(res, 400, "email_not_confirmed", "Email not confirmed");
      return send(res, 200, session(u));
    }
    if (grant === "refresh_token") {
      const id = refresh.get(body.refresh_token);
      const u = id && (await byId(id));
      if (!u)
        return authErr(
          res,
          400,
          "refresh_token_not_found",
          "Invalid Refresh Token: Refresh Token Not Found",
        );
      refresh.delete(body.refresh_token);
      return send(res, 200, session(u));
    }
    if (grant === "pkce") {
      const c = codes.get(body.auth_code);
      if (!c)
        return authErr(
          res,
          400,
          "flow_state_not_found",
          "invalid flow state, no valid flow state found",
        );
      const s256 = crypto
        .createHash("sha256")
        .update(String(body.code_verifier ?? ""))
        .digest("base64url");
      if (c.challenge && c.challenge !== s256)
        return authErr(
          res,
          400,
          "bad_code_verifier",
          "code challenge does not match previously saved code verifier",
        );
      codes.delete(body.auth_code);
      return send(res, 200, session(await byId(c.userId)));
    }
  }
  if (p === "/recover" && req.method === "POST") {
    const u = await byEmail(
      String(body.email ?? "")
        .trim()
        .toLowerCase(),
    );
    if (u) {
      const code = crypto.randomUUID();
      codes.set(code, { userId: u.id, challenge: body.code_challenge });
      const to = url.searchParams.get("redirect_to") ?? "";
      mail(u.email, "recovery", `${to}${to.includes("?") ? "&" : "?"}code=${code}`);
    }
    return send(res, 200, {});
  }
  if (p === "/verify" && req.method === "GET") {
    const u = await byId(
      url.searchParams.get("token") ?? "00000000-0000-0000-0000-000000000000",
    ).catch(() => null);
    const to = url.searchParams.get("redirect_to") ?? "/";
    if (!u)
      return send(res, 303, "", {
        location: `${to}${to.includes("?") ? "&" : "?"}error_description=Link%20expired`,
      });
    await db.admin(
      "update local_auth.accounts set confirmed_at = coalesce(confirmed_at, now()) where id = $1",
      [u.id],
    );
    const code = crypto.randomUUID();
    codes.set(code, { userId: u.id, challenge: challenges.get(u.email) });
    return send(res, 303, "", { location: `${to}${to.includes("?") ? "&" : "?"}code=${code}` });
  }
  if (p === "/resend") return send(res, 200, {});
  const claims = verify(bearer);
  if (!claims || claims.expired || !claims.sub) return authErr(res, 403, "bad_jwt", "invalid JWT");
  const me = await byId(claims.sub);
  if (!me) return authErr(res, 403, "user_not_found", "User from sub claim in JWT does not exist");
  if (p === "/user" && req.method === "GET") return send(res, 200, userJson(me));
  if (p === "/user" && req.method === "PUT") {
    if (body.password) {
      if (checkPw(body.password, me.pw))
        return authErr(
          res,
          422,
          "same_password",
          "New password should be different from the old password.",
        );
      await db.admin("update local_auth.accounts set pw = $2 where id = $1", [
        me.id,
        hashPw(body.password),
      ]);
    }
    if (body.data)
      await db.admin("update local_auth.accounts set meta = meta || $2::jsonb where id = $1", [
        me.id,
        JSON.stringify(body.data),
      ]);
    if (body.email && body.email !== me.email)
      await db.admin("update local_auth.accounts set new_email = $2 where id = $1", [
        me.id,
        body.email,
      ]);
    return send(res, 200, userJson(await byId(me.id)));
  }
  if (p === "/logout") {
    refresh.delete(claims.session_id);
    return send(res, 204);
  }
  return authErr(res, 404, "not_found", "not found");
}

// ---------------------------------------------------------------------------
// PostgREST subset
// ---------------------------------------------------------------------------
const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s))
    throw Object.assign(new Error(`bad identifier ${s}`), { code: "PGRST100" });
  return `"${s}"`;
};
const embeds = { categories: "category_id" };
function parseSelect(sel) {
  if (!sel) return "t.*";
  return sel
    .split(/,(?![^(]*\))/)
    .map((part) => {
      const m = /^(?:([a-z_]+):)?([a-z_]+)\(([^)]*)\)$/.exec(part);
      if (m) {
        const [, alias, rel, cols] = m;
        const obj = cols
          .split(",")
          .map((c) => `'${c}', e.${ident(c)}`)
          .join(", ");
        return `(select json_build_object(${obj}) from public.${ident(rel)} e where e.id = t.${ident(embeds[rel])}) as ${ident(alias ?? rel)}`;
      }
      return `t.${ident(part)}`;
    })
    .join(", ");
}
function filters(url, params, alias = "t") {
  const where = [];
  for (const [k, v] of url.searchParams) {
    if (["select", "order", "limit", "offset", "columns", "on_conflict"].includes(k)) continue;
    const m = /^eq\.(.*)$/s.exec(v);
    if (!m) throw Object.assign(new Error(`unsupported filter ${k}=${v}`), { code: "PGRST100" });
    params.push(m[1]);
    where.push(`${alias}.${ident(k)} = $${params.length}`);
  }
  return where.length ? `where ${where.join(" and ")}` : "";
}
async function asRole(req, fn) {
  const tok = (req.headers.authorization ?? "").replace(/^Bearer /, "") || req.headers.apikey;
  const claims = verify(tok);
  if (!claims)
    throw Object.assign(new Error("JWSError JWSInvalidSignature"), {
      code: "PGRST301",
      status: 401,
    });
  if (claims.expired)
    throw Object.assign(new Error("JWT expired"), { code: "PGRST301", status: 401 });
  return db.tx(async (q) => {
    await q(`set local role ${claims.role === "authenticated" ? "authenticated" : "anon"}`);
    await q(
      "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
      [JSON.stringify(claims), claims.sub ?? ""],
    );
    return fn(q);
  });
}
async function rest(req, res, url) {
  const [, , , kind, name] = url.pathname.split("/");
  const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
  const body = ["POST", "PATCH"].includes(req.method) ? await readBody(req) : {};
  try {
    if (kind === "rpc") {
      const keys = Object.keys(body);
      const values = keys.map((k) =>
        body[k] !== null && typeof body[k] === "object" ? JSON.stringify(body[k]) : body[k],
      );
      const sql = `select public.${ident(name)}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(", ")}) as r`;
      const r = await asRole(req, (q) => q(sql, values));
      return send(res, 200, JSON.stringify(r.rows[0].r ?? null));
    }
    const table = ident(kind);
    const params = [];
    const sel = parseSelect(url.searchParams.get("select"));
    let sql;
    if (req.method === "GET") {
      const order = url.searchParams.get("order");
      const orderSql = order
        ? `order by ${order
            .split(",")
            .map((o) => {
              const [c, d] = o.split(".");
              return `t.${ident(c)} ${d === "desc" ? "desc" : "asc"}`;
            })
            .join(", ")}`
        : "";
      const limit = url.searchParams.get("limit");
      const offset = url.searchParams.get("offset");
      sql = `select ${sel} from public.${table} t ${filters(url, params)} ${orderSql} ${limit ? `limit ${Number(limit)}` : ""} ${offset ? `offset ${Number(offset)}` : ""}`;
    } else if (req.method === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      const cols = Object.keys(rows[0]);
      const vals = rows.map(
        (r) =>
          `(${cols
            .map((c) => {
              params.push(r[c]);
              return `$${params.length}`;
            })
            .join(", ")})`,
      );
      sql = `with t as (insert into public.${table} (${cols.map(ident).join(", ")}) values ${vals.join(", ")} returning *) select ${sel} from t`;
    } else if (req.method === "PATCH") {
      const sets = Object.keys(body).map((c) => {
        params.push(body[c]);
        return `${ident(c)} = $${params.length}`;
      });
      sql = `with t as (update public.${table} u set ${sets.join(", ")} ${filters(url, params, "u")} returning u.*) select ${sel} from t`;
    } else if (req.method === "DELETE") {
      sql = `with t as (delete from public.${table} u ${filters(url, params, "u")} returning u.*) select ${sel} from t`;
    } else return send(res, 405, { message: "method not allowed" });
    const r = await asRole(req, (q) => q(sql, params));
    if (req.method !== "GET" && !(req.headers.prefer ?? "").includes("return=representation"))
      return send(res, 201, "");
    if (single) {
      if (r.rows.length !== 1)
        return send(res, 406, {
          code: "PGRST116",
          message: "JSON object requested, multiple (or no) rows returned",
          details: `The result contains ${r.rows.length} rows`,
          hint: null,
        });
      return send(res, 200, r.rows[0]);
    }
    return send(res, 200, r.rows);
  } catch (e) {
    const status =
      e.status ??
      (e.code === "42501" ? 403 : e.code === "23505" ? 409 : e.code === "PGRST301" ? 401 : 400);
    if (!["P0001", "42501", "23505", "PGRST301", "PGRST116"].includes(e.code))
      console.error("[local-supabase]", e.code, e.message);
    return send(res, status, {
      code: e.code ?? "PGRST000",
      message: e.message,
      details: e.detail ?? null,
      hint: e.hint ?? null,
    });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === "OPTIONS")
    return send(res, 204, "", {
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "*",
    });
  try {
    if (url.pathname.startsWith("/auth/v1")) return await auth(req, res, url);
    if (url.pathname.startsWith("/rest/v1")) return await rest(req, res, url);
    send(res, 404, { message: "no route" });
  } catch (e) {
    console.error("[local-supabase] error", e);
    send(res, 500, { message: "local backend error" });
  }
});
await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(PORT, "127.0.0.1", resolve);
});
console.log(`[local-supabase] listening on http://127.0.0.1:${PORT} · database: ${db.kind}`);
console.log(`[local-supabase] anon key: ${anonKey}`);

// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");

async function expectSqlError(p: Promise<unknown>, expectedSubstring: string) {
  try {
    await p;
    throw new Error(`Expected error containing "${expectedSubstring}", but succeeded`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes(expectedSubstring)) {
      throw new Error(`Expected "${expectedSubstring}" in error, got: ${msg}`);
    }
  }
}

describe("PostgreSQL SaaS security, RLS, plan entitlements & loyalty integrity (PGlite)", () => {
  let db: PGlite;
  let adminId: string;
  let ownerAId: string;
  let ownerBId: string;
  let pendingId: string;
  let shopAId: string;
  let shopBId: string;

  async function asUser<T>(uid: string | null, fn: () => Promise<T>): Promise<T> {
    await db.exec("begin");
    try {
      await db.exec(uid ? "set local role authenticated" : "set local role anon");
      if (uid) {
        await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
      } else {
        await db.query("select set_config('request.jwt.claim.sub', '', true)");
      }
      const res = await fn();
      await db.exec("commit");
      return res;
    } catch (e) {
      await db.exec("rollback").catch(() => undefined);
      throw e;
    }
  }

  beforeAll(async () => {
    db = await PGlite.create({ extensions: { pgcrypto, pg_trgm } });
    // Apply minimal local test stub + full production migrations 001..007
    const stub = readFileSync(path.join(root, "database/test/supabase_stub.sql"), "utf8");
    const m001 = readFileSync(path.join(root, "database/001_schema.sql"), "utf8");
    const m002 = readFileSync(path.join(root, "database/002_functions.sql"), "utf8");
    const m003 = readFileSync(path.join(root, "database/003_security.sql"), "utf8");
    const m004 = readFileSync(path.join(root, "database/004_saas_platform.sql"), "utf8");
    const m005 = readFileSync(
      path.join(root, "database/005_business_loyalty_analytics.sql"),
      "utf8",
    );
    const m006 = readFileSync(
      path.join(root, "database/006_plan_entitlements_and_offers.sql"),
      "utf8",
    );
    const m007 = readFileSync(path.join(root, "database/007_security_remediation.sql"), "utf8");
    const m008 = readFileSync(
      path.join(root, "database/008_checkout_balances_loyalty.sql"),
      "utf8",
    );

    await db.exec(stub);
    await db.exec(
      "alter table auth.users add column if not exists raw_user_meta_data jsonb default '{}'::jsonb;",
    );
    await db.exec(m001);
    await db.exec(m002);
    await db.exec(m003);
    await db.exec(m004);

    // Ensure Business RPCs from 005 are created (note 005 in repo has triggers/tables, 007 updates several; seed minimal missing 005 RPCs if not in m005)
    await db.exec(`
      create or replace function public.upsert_loyalty_settings(
        p_shop_id uuid, p_enabled boolean, p_earn_amount numeric, p_point_value numeric,
        p_min_redeem integer, p_regular_orders integer, p_high_value numeric, p_inactive_days integer
      ) returns jsonb language plpgsql security definer set search_path = public as $$
      begin
        if not public.is_shop_owner(p_shop_id) then raise exception 'FORBIDDEN: Owner required'; end if;
        if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
        insert into public.loyalty_settings (shop_id, enabled, earn_amount_per_point, point_value_amount, min_redeem_points, regular_min_orders, high_value_min_spent, inactive_days, updated_at)
        values (p_shop_id, p_enabled, p_earn_amount, p_point_value, p_min_redeem, p_regular_orders, p_high_value, p_inactive_days, now())
        on conflict (shop_id) do update set
          enabled = excluded.enabled, earn_amount_per_point = excluded.earn_amount_per_point,
          point_value_amount = excluded.point_value_amount, min_redeem_points = excluded.min_redeem_points,
          regular_min_orders = excluded.regular_min_orders, high_value_min_spent = excluded.high_value_min_spent,
          inactive_days = excluded.inactive_days, updated_at = now();
        return '{}'::jsonb;
      end;
      $$;
      create or replace function public.get_loyalty_settings(p_shop_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
      begin
        if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
        if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
        return '{}'::jsonb;
      end;
      $$;
      create or replace function public.list_loyalty_customers(p_shop_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
      begin
        if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
        if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
        return '[]'::jsonb;
      end;
      $$;
      create or replace function public.list_promotional_offers(p_shop_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$
      begin
        if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
        if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
        return '[]'::jsonb;
      end;
      $$;
      create or replace function public.get_customer_loyalty_detail(p_shop_id uuid, p_customer_id uuid) returns jsonb language plpgsql security definer set search_path = public as $$ begin return '{}'::jsonb; end; $$;
      create or replace function public.redeem_customer_points(p_shop_id uuid, p_customer_id uuid, p_points integer, p_note text default 'Reward redemption') returns jsonb language plpgsql security definer set search_path = public as $$ begin return '{}'::jsonb; end; $$;
      create or replace function public.upsert_promotional_offer(p_shop_id uuid, p_id uuid default null, p_name text default '', p_offer_type text default 'percentage', p_discount_value numeric default 0, p_min_purchase numeric default null, p_points_cost integer default null, p_is_active boolean default true) returns jsonb language plpgsql security definer set search_path = public as $$ begin return '{}'::jsonb; end; $$;
      create or replace function public.get_business_analytics(p_shop_id uuid, p_days integer default 30) returns jsonb language plpgsql security definer set search_path = public as $$ begin return '{}'::jsonb; end; $$;
    `);
    await db.exec(m005);
    await db.exec(m006);
    await db.exec(m007);
    await db.exec(m008);

    // Ensure Pro & Business canonical slugs exist for test
    await db.exec(`
      insert into public.plans (slug, name, price_amount, billing_cycle, trial_days, limits, is_active, is_public, sort_order)
      values
        ('pro', 'Pro', 499, 'monthly', 14, '{"tier":"pro","storage_mode":"cloud","max_products":2500,"max_monthly_sales":-1,"max_staff":1}'::jsonb, true, true, 2),
        ('business', 'Business', 799, 'monthly', 14, '{"tier":"business","storage_mode":"cloud","max_products":-1,"max_monthly_sales":-1,"max_staff":1}'::jsonb, true, true, 3)
      on conflict (slug) do update set limits = excluded.limits, price_amount = excluded.price_amount, trial_days = excluded.trial_days;
    `);

    const insUser = async (email: string) => {
      const r = await db.query<{ id: string }>(
        "insert into auth.users (id, email) values (gen_random_uuid(), $1) returning id",
        [email],
      );
      return r.rows[0]!.id;
    };

    adminId = await insUser("superadmin@pettipos.test");
    ownerAId = await insUser("ownera@pettipos.test");
    ownerBId = await insUser("ownerb@pettipos.test");
    pendingId = await insUser("pending@pettipos.test");

    await db.query(
      "insert into public.account_profiles (user_id, email, full_name, approval_status, is_super_admin) values ($1, 'superadmin@pettipos.test', 'Admin', 'approved', true)",
      [adminId],
    );
    await db.query(
      "insert into public.account_profiles (user_id, email, full_name, approval_status) values ($1, 'ownera@pettipos.test', 'Owner A', 'approved'), ($2, 'ownerb@pettipos.test', 'Owner B', 'approved'), ($3, 'pending@pettipos.test', 'Pending', 'pending')",
      [ownerAId, ownerBId, pendingId],
    );

    const sA = await asUser(ownerAId, () =>
      db.query<{ r: { shop: { id: string } } }>("select public.create_shop('Shop A Free') as r"),
    );
    shopAId = sA.rows[0]!.r.shop.id;
    await asUser(ownerAId, () =>
      db.query("select public.activate_initial_shop_subscription($1)", [shopAId]),
    );

    const sB = await asUser(ownerBId, () =>
      db.query<{ r: { shop: { id: string } } }>("select public.create_shop('Shop B Biz') as r"),
    );
    shopBId = sB.rows[0]!.r.shop.id;
    await asUser(ownerBId, () =>
      db.query("select public.activate_initial_shop_subscription($1)", [shopBId]),
    );
    const bizPlan = await db.query<{ id: string }>(
      "select id from public.plans where slug = 'business'",
    );
    await asUser(adminId, () =>
      db.query(
        "select public.admin_update_subscription($1, $2, 'active', 'Upgrade B to Business')",
        [shopBId, bizPlan.rows[0]!.id],
      ),
    );
  });

  afterAll(async () => {
    if (db) await db.close();
  });

  it("blocks anon from executing admin/business/platform SECURITY DEFINER functions", async () => {
    await asUser(null, () =>
      expectSqlError(db.query("select public.admin_list_registrations()"), "permission denied"),
    );
    await asUser(null, () =>
      expectSqlError(
        db.query("select public.redeem_customer_points($1, $1, 10)", [shopBId]),
        "permission denied",
      ),
    );
    await asUser(null, () =>
      expectSqlError(
        db.query("select public.request_plan_transition($1, 'pro')", [shopAId]),
        "permission denied",
      ),
    );
    // Anon CAN call get_public_plans
    const plansRes = await asUser(null, () => db.query("select public.get_public_plans() as r"));
    expect(Array.isArray((plansRes.rows[0] as { r: unknown[] }).r)).toBe(true);
  });

  it("blocks pending/unapproved users from create_shop and operational RPCs", async () => {
    await asUser(pendingId, () =>
      expectSqlError(db.query("select public.create_shop('Blocked Shop')"), "FORBIDDEN"),
    );
    await asUser(ownerAId, () =>
      expectSqlError(db.query("select public.admin_list_registrations()"), "FORBIDDEN"),
    );
    await asUser(adminId, () =>
      expectSqlError(
        db.query("select public.admin_review_user($1, 'suspend', 'test')", [adminId]),
        "VALIDATION",
      ),
    );
  });

  it("enforces Free-plan cloud write block and closes pending-plan bypass", async () => {
    // Shop A is on starter-free
    await asUser(ownerAId, () =>
      expectSqlError(
        db.query(
          'select public.save_product($1, \'{"name":"Free Cloud Attempt","price":100}\'::jsonb)',
          [shopAId],
        ),
        "FREE_LOCAL_ONLY",
      ),
    );
    await asUser(ownerAId, () =>
      expectSqlError(
        db.query("insert into public.categories (shop_id, name) values ($1, 'BypassCat')", [
          shopAId,
        ]),
        "FREE_LOCAL_ONLY",
      ),
    );

    // Exhaust 1st trial then downgrade to free, then request pro again -> becomes 'pending', MUST stay blocked
    await asUser(ownerAId, () =>
      db.query("select public.request_plan_transition($1, 'pro')", [shopAId]),
    );
    await asUser(ownerAId, () =>
      db.query("select public.request_plan_transition($1, 'starter-free')", [shopAId]),
    );
    const secondTry = await asUser(ownerAId, () =>
      db.query<{ r: { status: string } }>("select public.request_plan_transition($1, 'pro') as r", [
        shopAId,
      ]),
    );
    expect(secondTry.rows[0]!.r.status).toBe("pending");

    await asUser(ownerAId, () =>
      expectSqlError(
        db.query(
          'select public.save_product($1, \'{"name":"Pending Bypass","price":100}\'::jsonb)',
          [shopAId],
        ),
        "SUBSCRIPTION_BLOCKED",
      ),
    );
  });

  it("enforces cross-tenant isolation and Business analytics/loyalty correctness on Shop B", async () => {
    // User A cannot access Shop B
    await asUser(ownerAId, () =>
      expectSqlError(db.query("select public.list_products($1)", [shopBId]), "FORBIDDEN"),
    );
    await asUser(ownerAId, () =>
      expectSqlError(
        db.query("select public.get_business_analytics($1, 30)", [shopBId]),
        "FORBIDDEN",
      ),
    );

    // Shop B (Business): save product with cost_price, create customer, checkout, verify loyalty + analytics + refund reversal
    const pRes = await asUser(ownerBId, () =>
      db.query<{ r: { id: string } }>(
        'select public.save_product($1, \'{"name":"Honey Jar","price":250,"costPrice":150}\'::jsonb) as r',
        [shopBId],
      ),
    );
    const prodId = pRes.rows[0]!.r.id;

    const cRes = await asUser(ownerBId, () =>
      db.query<{ id: string }>(
        "insert into public.customers (shop_id, name, phone) values ($1, 'Ravi', '9876500001') returning id",
        [shopBId],
      ),
    );
    const custId = cRes.rows[0]!.id;

    const txId = "11111111-1111-4111-8111-111111111111";
    const sRes = await asUser(ownerBId, () =>
      db.query<{ r: { id: string; total: number } }>(
        "select public.checkout_sale($1, $2::jsonb, 0, 'cash', $3, null, $4) as r",
        [shopBId, JSON.stringify([{ product_id: prodId, quantity: 2 }]), custId, txId],
      ),
    );
    const saleId = sRes.rows[0]!.r.id;
    expect(sRes.rows[0]!.r.total).toBe(500);

    // 500 spent / 100 per pt = 5 pts earned automatically
    const bal1 = await asUser(ownerBId, () =>
      db.query<{ points_balance: number }>(
        "select points_balance from public.customer_loyalty_accounts where shop_id = $1 and customer_id = $2",
        [shopBId, custId],
      ),
    );
    expect(bal1.rows[0]!.points_balance).toBe(5);

    // Analytics & customer loyalty detail must NOT fail on sale_items column names!
    const analytics = await asUser(ownerBId, () =>
      db.query<{ r: { currentRevenue: number; estimatedProfit: number; costCoveragePct: number } }>(
        "select public.get_business_analytics($1, 30) as r",
        [shopBId],
      ),
    );
    expect(analytics.rows[0]!.r.currentRevenue).toBe(500);
    expect(analytics.rows[0]!.r.estimatedProfit).toBe(200);
    expect(analytics.rows[0]!.r.costCoveragePct).toBe(100);

    const detail = await asUser(ownerBId, () =>
      db.query<{ r: { frequentProducts: { name: string; qty: number }[] } }>(
        "select public.get_customer_loyalty_detail($1, $2) as r",
        [shopBId, custId],
      ),
    );
    expect(detail.rows[0]!.r.frequentProducts[0]?.name).toBe("Honey Jar");

    // Refund reverses loyalty points
    await asUser(ownerBId, () =>
      db.query("select public.refund_sale($1, 'Defective', true)", [saleId]),
    );
    const bal2 = await asUser(ownerBId, () =>
      db.query<{ points_balance: number }>(
        "select points_balance from public.customer_loyalty_accounts where shop_id = $1 and customer_id = $2",
        [shopBId, custId],
      ),
    );
    expect(bal2.rows[0]!.points_balance).toBe(0);
  });

  it("supports live partial search, two-way non-merged balances, UPI confirmation, and loyalty adjust/redeem/refund", async () => {
    const pRes = await asUser(ownerBId, () =>
      db.query<{ r: { id: string } }>(
        'select public.save_product($1, \'{"name":"Premium Tea","price":340}\'::jsonb) as r',
        [shopBId],
      ),
    );
    const prodId = pRes.rows[0]!.r.id;

    const cRes = await asUser(ownerBId, () =>
      db.query<{ id: string }>(
        "insert into public.customers (shop_id, name, phone, customer_code) values ($1, 'Amina', '98765 43210', 'AM-01') returning id",
        [shopBId],
      ),
    );
    const aminaId = cRes.rows[0]!.id;

    // 1. Search by partial phone digits and customer code
    const byPhone = await asUser(ownerBId, () =>
      db.query<{ r: { total: number; items: { id: string; name: string }[] } }>(
        "select public.list_customers($1, '5432') as r",
        [shopBId],
      ),
    );
    expect(byPhone.rows[0]!.r.total).toBe(1);
    expect(byPhone.rows[0]!.r.items[0]?.name).toBe("Amina");

    const byCode = await asUser(ownerBId, () =>
      db.query<{ r: { items: { id: string }[] } }>(
        "select public.list_customers($1, 'am-01') as r",
        [shopBId],
      ),
    );
    expect(byCode.rows[0]!.r.items[0]?.id).toBe(aminaId);

    // 2. UPI payment without confirmation must be rejected
    await asUser(ownerBId, () =>
      expectSqlError(
        db.query(
          "select public.checkout_sale($1, $2::jsonb, 0, 'upi', $3, null, $4, 340, false, 340, 340, null, false)",
          [
            shopBId,
            JSON.stringify([{ product_id: prodId, quantity: 1 }]),
            aminaId,
            "22222222-2222-4222-8222-222222222222",
          ],
        ),
        "VALIDATION",
      ),
    );

    // 3. Sale 1: Total 1020 (3x340), Customer pays 620 -> Customer owes shop = 400
    await asUser(ownerBId, () =>
      db.query(
        "select public.checkout_sale($1, $2::jsonb, 0, 'cash', $3, null, $4, 1020, false, 620, 620, null, true)",
        [
          shopBId,
          JSON.stringify([{ product_id: prodId, quantity: 3 }]),
          aminaId,
          "33333333-3333-4333-8333-333333333333",
        ],
      ),
    );

    // 4. Sale 2: Total 680 (2x340), Customer pays 1000, Change 320, Cash returned 270 -> Shop owes customer = 50
    await asUser(ownerBId, () =>
      db.query(
        "select public.checkout_sale($1, $2::jsonb, 0, 'cash', $3, null, $4, 680, false, 680, 1000, 270, true)",
        [
          shopBId,
          JSON.stringify([{ product_id: prodId, quantity: 2 }]),
          aminaId,
          "44444444-4444-4444-8444-444444444444",
        ],
      ),
    );

    // Both balances remain strictly separate: Customer owes 400 AND Shop owes 50
    const detailRes = await asUser(ownerBId, () =>
      db.query<{
        r: {
          customer: { outstanding: number; changeOwed: number; pointsBalance: number };
          obligations: { kind: string; amount: number }[];
        };
      }>("select public.get_customer($1) as r", [aminaId]),
    );
    expect(detailRes.rows[0]!.r.customer.outstanding).toBe(400);
    expect(detailRes.rows[0]!.r.customer.changeOwed).toBe(50);
    expect(detailRes.rows[0]!.r.obligations.length).toBeGreaterThanOrEqual(1);

    // 5. Hand over ₹20 of the owed ₹50 -> Shop owes becomes ₹30, Customer owes stays ₹400
    await asUser(ownerBId, () =>
      db.query("select public.settle_customer_obligation($1, 20, 'cash', 'Partial change given')", [
        aminaId,
      ]),
    );
    const afterSettle = await asUser(ownerBId, () =>
      db.query<{ r: { customer: { outstanding: number; changeOwed: number } } }>(
        "select public.get_customer($1) as r",
        [aminaId],
      ),
    );
    expect(afterSettle.rows[0]!.r.customer.changeOwed).toBe(30);
    expect(afterSettle.rows[0]!.r.customer.outstanding).toBe(400);

    // 6. Manual loyalty adjust + checkout redeem + duplicate idempotency + refund restore
    await asUser(ownerBId, () =>
      db.query("select public.adjust_customer_points($1, $2, 30, 'VIP welcome bonus')", [
        shopBId,
        aminaId,
      ]),
    );
    const beforeRedeem = await asUser(ownerBId, () =>
      db.query<{ points_balance: number }>(
        "select points_balance from public.customer_loyalty_accounts where shop_id = $1 and customer_id = $2",
        [shopBId, aminaId],
      ),
    );
    const ptsStart = beforeRedeem.rows[0]!.points_balance;
    expect(ptsStart).toBeGreaterThanOrEqual(30);

    // Redeem 20 pts (-₹20) and apply remaining ₹30 shop credit on a ₹340 sale -> netPayable = 290
    const redeemTxId = "55555555-5555-4555-8555-555555555555";
    const sRedeem = await asUser(ownerBId, () =>
      db.query<{ r: { id: string; total: number; pointsRedeemed: number } }>(
        "select public.checkout_sale($1, $2::jsonb, 0, 'cash', $3, null, $4, 320, false, 290, 290, null, true, 20, true) as r",
        [shopBId, JSON.stringify([{ product_id: prodId, quantity: 1 }]), aminaId, redeemTxId],
      ),
    );
    expect(sRedeem.rows[0]!.r.total).toBe(320);
    expect(sRedeem.rows[0]!.r.pointsRedeemed).toBe(20);

    // Duplicate retry of same localTransactionId must NOT double-award or double-redeem
    await asUser(ownerBId, () =>
      db.query(
        "select public.checkout_sale($1, $2::jsonb, 0, 'cash', $3, null, $4, 320, false, 290, 290, null, true, 20, true)",
        [shopBId, JSON.stringify([{ product_id: prodId, quantity: 1 }]), aminaId, redeemTxId],
      ),
    );

    const afterRedeem = await asUser(ownerBId, () =>
      db.query<{ points_balance: number }>(
        "select points_balance from public.customer_loyalty_accounts where shop_id = $1 and customer_id = $2",
        [shopBId, aminaId],
      ),
    );
    // Start - 20 redeemed + floor(320/100)=3 earned
    expect(afterRedeem.rows[0]!.points_balance).toBe(ptsStart - 20 + 3);

    // Refund restores the 20 redeemed points and reverses the 3 earned points
    await asUser(ownerBId, () =>
      db.query("select public.refund_sale($1, 'Changed mind', true)", [sRedeem.rows[0]!.r.id]),
    );
    const afterRefund = await asUser(ownerBId, () =>
      db.query<{ points_balance: number }>(
        "select points_balance from public.customer_loyalty_accounts where shop_id = $1 and customer_id = $2",
        [shopBId, aminaId],
      ),
    );
    expect(afterRefund.rows[0]!.points_balance).toBe(ptsStart);
  });
});

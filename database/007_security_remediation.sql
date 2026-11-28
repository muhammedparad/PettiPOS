-- =============================================================================
-- PettiPOS — 007 Security Remediation, Schema Fixes & Server Hardening
-- Target: Supabase (PostgreSQL 15+). Apply after 006_plan_entitlements_and_offers.sql.
-- Safe & idempotent (preserves all existing data).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Account approval helper (enforced inside SQL helpers, triggers & RPCs)
-- -----------------------------------------------------------------------------
create or replace function public.is_account_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.account_profiles ap
    where ap.user_id = (select auth.uid())
      and (ap.approval_status = 'approved' or ap.is_super_admin = true)
  );
$$;

-- Tighten shop membership helpers so unapproved/rejected/suspended users
-- cannot read or mutate shop rows even with an active JWT session.
create or replace function public.my_shop_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.shop_id
  from public.shop_members m
  where m.user_id = (select auth.uid())
    and public.is_account_approved();
$$;

create or replace function public.is_shop_member(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shop_members m
    where m.shop_id = p_shop_id
      and m.user_id = (select auth.uid())
  ) and public.is_account_approved();
$$;

create or replace function public.is_shop_owner(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.shop_members m
    where m.shop_id = p_shop_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  ) and public.is_account_approved();
$$;

create or replace function public._require_member(p_shop_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
  end if;
  if not public.is_account_approved() then
    perform public._raise('FORBIDDEN', 'Your account is not approved for POS access.');
  end if;
  if p_shop_id is null or not public.is_shop_member(p_shop_id) then
    perform public._raise('FORBIDDEN', 'You do not have access to this shop.');
  end if;
end;
$$;

-- Tighten create_shop so pending/rejected/suspended users cannot create shops directly via RPC
create or replace function public.create_shop(
  p_name text,
  p_currency text default 'INR',
  p_language text default 'English',
  p_timezone text default 'Asia/Kolkata',
  p_stock_tracking boolean default false,
  p_barcode boolean default false,
  p_phone text default null,
  p_shop_type text default 'retail'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing jsonb;
  v_shop public.shops;
  v_name text := public._clean_text(p_name);
  v_phone text := public._clean_text(p_phone);
begin
  if v_uid is null then
    perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
  end if;
  if not public.is_account_approved() then
    perform public._raise('FORBIDDEN', 'Your account must be approved before creating a shop.');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('sello-create-shop:' || v_uid::text, 0));
  v_existing := public.get_my_shop();
  if v_existing is not null then
    return v_existing;
  end if;
  if v_name is null or char_length(v_name) > 80 then
    perform public._raise('VALIDATION', 'Enter your shop name (up to 80 characters).', '{"field":"name"}');
  end if;
  if coalesce(p_currency, '') not in ('INR', 'USD', 'AED', 'EUR', 'GBP') then
    perform public._raise('VALIDATION', 'Choose a supported currency.', '{"field":"currency"}');
  end if;
  if coalesce(p_language, '') not in ('English', 'Malayalam', 'Hindi') then
    perform public._raise('VALIDATION', 'Choose a supported language.', '{"field":"language"}');
  end if;
  if v_phone is not null and v_phone !~ '^[0-9+() -]{6,20}$' then
    perform public._raise('VALIDATION', 'Enter a valid phone number.', '{"field":"phone"}');
  end if;
  if coalesce(p_shop_type, 'retail') not in ('retail', 'clothing', 'grocery', 'electronics', 'pharmacy', 'stationery', 'footwear', 'other') then
    perform public._raise('VALIDATION', 'Choose a supported shop type.', '{"field":"shopType"}');
  end if;

  insert into public.shops (owner_id, name, currency, language, timezone, stock_tracking_enabled, barcode_enabled, phone, shop_type)
  values (
    v_uid, v_name, p_currency, p_language,
    case when public._valid_timezone(p_timezone) then p_timezone else 'Asia/Kolkata' end,
    coalesce(p_stock_tracking, false), coalesce(p_barcode, false), v_phone, coalesce(p_shop_type, 'retail')
  )
  returning * into v_shop;

  insert into public.shop_members (shop_id, user_id, role) values (v_shop.id, v_uid, 'owner');
  perform public._audit(v_shop.id, 'shop.created', 'shop', v_shop.id, jsonb_build_object('name', v_shop.name));
  return jsonb_build_object('role', 'owner', 'shop', public._shop_json(v_shop));
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Fix Plan Tier / Status Enforcement (Prevent pending/expired bypass)
-- -----------------------------------------------------------------------------
create or replace function public.get_shop_plan_tier(p_shop_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select case
        when ss.status in ('expired', 'suspended', 'cancelled', 'pending') then 'blocked'
        when ss.status = 'trial' and ss.trial_ends_at is not null and ss.trial_ends_at < now() then 'expired'
        when ss.status = 'free' then 'free'
        else coalesce(
          p.limits->>'tier',
          case when p.slug = 'starter-free' then 'free' when p.slug = 'business' then 'business' else 'pro' end
        )
      end
      from public.shop_subscriptions ss
      join public.plans p on p.id = ss.plan_id
      where ss.shop_id = p_shop_id
    ),
    'free'
  );
$$;

create or replace function public.has_business_plan(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.shop_subscriptions ss
    join public.plans p on p.id = ss.plan_id
    where ss.shop_id = p_shop_id
      and ss.status in ('active', 'trial')
      and (ss.status <> 'trial' or ss.trial_ends_at is null or ss.trial_ends_at >= now())
      and (p.slug = 'business' or p.limits->>'tier' = 'business')
  );
$$;

create or replace function public.guard_free_cloud_operational_writes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier text;
begin
  v_tier := public.get_shop_plan_tier(new.shop_id);
  if v_tier = 'free' then
    raise exception 'FREE_LOCAL_ONLY: Free plan operational data stays local on device. Upgrade to Pro to use cloud storage.';
  elsif v_tier = 'expired' then
    raise exception 'SUBSCRIPTION_EXPIRED: Your trial or subscription period has ended.';
  elsif v_tier = 'blocked' then
    raise exception 'SUBSCRIPTION_BLOCKED: Active verified Pro or Business subscription required for cloud writes.';
  end if;
  return new;
end;
$$;

-- Extend cloud-write guard to variants, payments, stock_movements, and receipt_tokens
create or replace trigger trg_guard_free_variants
  before insert or update on public.product_variants
  for each row execute function public.guard_free_cloud_operational_writes();

create or replace trigger trg_guard_free_payments
  before insert or update on public.payments
  for each row execute function public.guard_free_cloud_operational_writes();

create or replace trigger trg_guard_free_stock_movements
  before insert or update on public.stock_movements
  for each row execute function public.guard_free_cloud_operational_writes();

create or replace trigger trg_guard_free_receipt_tokens
  before insert or update on public.receipt_tokens
  for each row execute function public.guard_free_cloud_operational_writes();

-- Fix enforce_shop_subscription_limits() (no wasted rolled-back UPDATE; reject pending too)
create or replace function public.enforce_shop_subscription_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub public.shop_subscriptions%rowtype;
  v_plan public.plans%rowtype;
  v_max_products integer;
  v_max_sales integer;
  v_count integer;
begin
  select * into v_sub from public.shop_subscriptions where shop_id = new.shop_id;
  if not found then
    return new;
  end if;

  if v_sub.status in ('suspended', 'expired', 'cancelled', 'pending') then
    raise exception 'SUBSCRIPTION_BLOCKED: Shop subscription is %', v_sub.status;
  end if;

  if v_sub.status = 'trial' and v_sub.trial_ends_at is not null and v_sub.trial_ends_at < now() then
    raise exception 'SUBSCRIPTION_EXPIRED: Your trial period has ended';
  end if;

  select * into v_plan from public.plans where id = v_sub.plan_id;
  if not found then
    return new;
  end if;

  if tg_table_name = 'products' then
    v_max_products := coalesce((v_plan.limits->>'max_products')::integer, -1);
    if v_max_products >= 0 then
      select count(*) into v_count from public.products where shop_id = new.shop_id and is_active = true;
      if v_count >= v_max_products then
        raise exception 'PLAN_LIMIT_PRODUCTS: Plan allows up to % products', v_max_products;
      end if;
    end if;
  elsif tg_table_name = 'sales' then
    v_max_sales := coalesce((v_plan.limits->>'max_monthly_sales')::integer, -1);
    if v_max_sales >= 0 then
      select count(*) into v_count
      from public.sales
      where shop_id = new.shop_id
        and created_at >= date_trunc('month', now());
      if v_count >= v_max_sales then
        raise exception 'PLAN_LIMIT_SALES: Plan allows up to % sales per month', v_max_sales;
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- Prevent infinite trial abuse & unapproved plan transitions
create or replace function public.request_plan_transition(
  p_shop_id uuid,
  p_target_plan_slug text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_prev public.shop_subscriptions%rowtype;
  v_target public.plans%rowtype;
  v_new_status text;
  v_trial_ends timestamptz := null;
  v_had_trial boolean := false;
begin
  if v_uid is null then raise exception 'UNAUTHENTICATED'; end if;
  if not public.is_shop_owner(p_shop_id) then raise exception 'FORBIDDEN'; end if;

  select * into v_prev from public.shop_subscriptions where shop_id = p_shop_id for update;
  select * into v_target from public.plans where slug = p_target_plan_slug and is_active = true;
  if v_target.id is null then raise exception 'NOT_FOUND: Target plan not found'; end if;

  select exists (
    select 1 from public.subscription_history
    where shop_id = p_shop_id and to_status = 'trial'
  ) into v_had_trial;

  if v_target.billing_cycle = 'free' or v_target.price_amount = 0 then
    v_new_status := 'free';
  elsif v_target.trial_days > 0 and v_prev.status = 'free' and not v_had_trial then
    v_new_status := 'trial';
    v_trial_ends := now() + make_interval(days => v_target.trial_days);
  else
    -- Without an external billing gateway, paid plan changes require Super Admin verification
    v_new_status := 'pending';
  end if;

  update public.shop_subscriptions
  set plan_id = v_target.id,
      status = v_new_status,
      trial_ends_at = case when v_new_status = 'trial' then v_trial_ends else trial_ends_at end,
      updated_at = now()
  where shop_id = p_shop_id;

  insert into public.subscription_history (shop_id, from_plan_id, to_plan_id, from_status, to_status, changed_by, reason)
  values (p_shop_id, v_prev.plan_id, v_target.id, v_prev.status, v_new_status, v_uid, 'Owner requested plan transition to ' || v_target.slug);

  insert into public.platform_audit_logs (actor_id, target_shop_id, action, metadata)
  values (v_uid, p_shop_id, 'plan_transition_request', jsonb_build_object('toPlan', v_target.slug, 'status', v_new_status));

  return jsonb_build_object('planSlug', v_target.slug, 'status', v_new_status, 'trialEndsAt', v_trial_ends);
end;
$$;

-- Hardened migration RPC (caps payload, rejects invalid amounts, enforces plan limit)
create or replace function public.migrate_local_data_to_cloud(
  p_shop_id uuid,
  p_products jsonb default '[]'::jsonb,
  p_customers jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tier text;
  v_sub_status text;
  v_prod jsonb;
  v_cust jsonb;
  v_migrated_products integer := 0;
  v_migrated_customers integer := 0;
  v_name text;
  v_price numeric;
  v_cname text;
begin
  if not public.is_shop_owner(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if jsonb_typeof(p_products) <> 'array' or jsonb_typeof(p_customers) <> 'array' then
    raise exception 'VALIDATION: Invalid migration payload';
  end if;
  if jsonb_array_length(p_products) > 500 or jsonb_array_length(p_customers) > 500 then
    raise exception 'VALIDATION: Migration batch limited to 500 items per call';
  end if;

  select public.get_shop_plan_tier(p_shop_id) into v_tier;
  select status into v_sub_status from public.shop_subscriptions where shop_id = p_shop_id;

  if v_tier not in ('pro', 'business') or v_sub_status not in ('active', 'trial') then
    raise exception 'PLAN_REQUIRED_PRO: Active Pro or Business plan required before cloud migration.';
  end if;

  for v_prod in select * from jsonb_array_elements(p_products) loop
    v_name := left(btrim(coalesce(v_prod->>'name', '')), 120);
    v_price := greatest(0, round(coalesce((v_prod->>'price')::numeric, 0), 2));
    if v_name = '' or v_price <= 0 then
      continue;
    end if;
    if not exists (
      select 1 from public.products
      where shop_id = p_shop_id and lower(btrim(name)) = lower(v_name)
    ) then
      insert into public.products (shop_id, name, selling_price, unit, barcode, stock_tracking_enabled, stock_quantity)
      values (
        p_shop_id,
        v_name,
        v_price,
        coalesce(nullif(left(btrim(coalesce(v_prod->>'unit', '')), 12), ''), 'pcs'),
        nullif(left(btrim(coalesce(v_prod->>'barcode', '')), 64), ''),
        coalesce((v_prod->>'trackStock')::boolean, false),
        case when coalesce((v_prod->>'trackStock')::boolean, false)
          then greatest(0, coalesce((v_prod->>'stock')::numeric, 0))
          else null
        end
      );
      v_migrated_products := v_migrated_products + 1;
    end if;
  end loop;

  for v_cust in select * from jsonb_array_elements(p_customers) loop
    v_cname := left(btrim(coalesce(v_cust->>'name', '')), 80);
    if v_cname = '' then
      continue;
    end if;
    if not exists (
      select 1 from public.customers
      where shop_id = p_shop_id and lower(btrim(name)) = lower(v_cname)
    ) then
      insert into public.customers (shop_id, name, phone, notes)
      values (
        p_shop_id,
        v_cname,
        nullif(left(btrim(coalesce(v_cust->>'phone', '')), 20), ''),
        nullif(left(btrim(coalesce(v_cust->>'notes', '')), 500), '')
      );
      v_migrated_customers := v_migrated_customers + 1;
    end if;
  end loop;

  insert into public.platform_audit_logs (actor_id, target_shop_id, action, metadata)
  values ((select auth.uid()), p_shop_id, 'local_to_cloud_migration', jsonb_build_object('products', v_migrated_products, 'customers', v_migrated_customers));

  return jsonb_build_object('migratedProducts', v_migrated_products, 'migratedCustomers', v_migrated_customers);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Fix Critical SQL Schema Bugs in Business RPCs + Tighten Validation
-- -----------------------------------------------------------------------------

-- Fix sale_items snapshot column names in get_customer_loyalty_detail & get_business_analytics
create or replace function public.get_customer_loyalty_detail(p_shop_id uuid, p_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id and shop_id = p_shop_id) then
    raise exception 'NOT_FOUND';
  end if;

  return jsonb_build_object(
    'transactions', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'points', points, 'description', description, 'createdAt', created_at) order by created_at desc)
      from (select * from public.loyalty_transactions where shop_id = p_shop_id and customer_id = p_customer_id order by created_at desc limit 30) t
    ), '[]'::jsonb),
    'frequentProducts', coalesce((
      select jsonb_agg(jsonb_build_object('name', fp.name, 'qty', fp.qty, 'total', fp.total) order by fp.qty desc)
      from (
        select si.product_name_snapshot as name, sum(si.quantity) as qty, sum(si.row_total) as total
        from public.sale_items si
        join public.sales s on s.id = si.sale_id
        where s.shop_id = p_shop_id and s.customer_id = p_customer_id and s.status = 'completed'
        group by si.product_name_snapshot
        order by sum(si.quantity) desc
        limit 5
      ) fp
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.get_business_analytics(p_shop_id uuid, p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_cur_rev numeric := 0; v_prev_rev numeric := 0;
  v_cur_cnt integer := 0; v_prev_cnt integer := 0;
  v_profit numeric := 0; v_known_cost_rev numeric := 0;
  v_stock_value numeric := 0; v_low_stock integer := 0;
  v_costed_stock_items integer := 0; v_total_active_items integer := 0;
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;

  select coalesce(sum(total_amount), 0), count(*) into v_cur_rev, v_cur_cnt
  from public.sales
  where shop_id = p_shop_id and status = 'completed'
    and created_at >= now() - make_interval(days => v_days);

  select coalesce(sum(total_amount), 0), count(*) into v_prev_rev, v_prev_cnt
  from public.sales
  where shop_id = p_shop_id and status = 'completed'
    and created_at >= now() - make_interval(days => v_days * 2)
    and created_at < now() - make_interval(days => v_days);

  -- Calculate profit ONLY on lines where product cost_price is explicitly recorded
  select
    coalesce(sum(case when pr.cost_price is not null then (si.unit_price_snapshot - pr.cost_price) * si.quantity else 0 end), 0),
    coalesce(sum(case when pr.cost_price is not null then si.row_total else 0 end), 0)
  into v_profit, v_known_cost_rev
  from public.sale_items si
  join public.sales s on s.id = si.sale_id
  left join public.products pr on pr.id = si.product_id
  where s.shop_id = p_shop_id and s.status = 'completed'
    and s.created_at >= now() - make_interval(days => v_days);

  select
    coalesce(sum(case when cost_price is not null then cost_price * coalesce(stock_quantity, 0) else 0 end), 0),
    count(*) filter (where stock_tracking_enabled and coalesce(stock_quantity, 0) <= 5),
    count(*) filter (where cost_price is not null),
    count(*)
  into v_stock_value, v_low_stock, v_costed_stock_items, v_total_active_items
  from public.products where shop_id = p_shop_id and is_active = true;

  return jsonb_build_object(
    'days', v_days,
    'currentRevenue', v_cur_rev,
    'previousRevenue', v_prev_rev,
    'currentOrders', v_cur_cnt,
    'previousOrders', v_prev_cnt,
    'avgTransactionValue', case when v_cur_cnt > 0 then round(v_cur_rev / v_cur_cnt, 2) else 0 end,
    'estimatedProfit', round(v_profit, 2),
    'estimatedMarginPct', case when v_known_cost_rev > 0 then round((v_profit / v_known_cost_rev) * 100, 1) else 0 end,
    'costCoveragePct', case when v_cur_rev > 0 then round((v_known_cost_rev / v_cur_rev) * 100, 1) else 0 end,
    'bestSelling', coalesce((
      select jsonb_agg(jsonb_build_object('name', bs.name, 'qty', bs.qty, 'revenue', bs.revenue) order by bs.qty desc)
      from (
        select si.product_name_snapshot as name, sum(si.quantity) as qty, sum(si.row_total) as revenue
        from public.sale_items si join public.sales s on s.id = si.sale_id
        where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= now() - make_interval(days => v_days)
        group by si.product_name_snapshot
        order by sum(si.quantity) desc
        limit 5
      ) bs
    ), '[]'::jsonb),
    'slowMoving', coalesce((
      select jsonb_agg(jsonb_build_object('id', sm.id, 'name', sm.name, 'stock', sm.stock, 'soldQty', sm.sold_qty) order by sm.sold_qty asc)
      from (
        select p.id, p.name, p.stock_quantity as stock, coalesce(sq.qty, 0) as sold_qty
        from public.products p
        left join (
          select si.product_id, sum(si.quantity) as qty from public.sale_items si join public.sales s on s.id = si.sale_id
          where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= now() - make_interval(days => v_days)
          group by si.product_id
        ) sq on sq.product_id = p.id
        where p.shop_id = p_shop_id and p.is_active = true
        order by coalesce(sq.qty, 0) asc
        limit 5
      ) sm
    ), '[]'::jsonb),
    'categoryPerformance', coalesce((
      select jsonb_agg(jsonb_build_object('category', cp.category, 'revenue', cp.revenue, 'qty', cp.qty) order by cp.revenue desc)
      from (
        select coalesce(cat.name, 'Uncategorized') as category, sum(si.row_total) as revenue, sum(si.quantity) as qty
        from public.sale_items si
        join public.sales s on s.id = si.sale_id
        left join public.products p on p.id = si.product_id
        left join public.categories cat on cat.id = p.category_id
        where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= now() - make_interval(days => v_days)
        group by coalesce(cat.name, 'Uncategorized')
        order by sum(si.row_total) desc
      ) cp
    ), '[]'::jsonb),
    'inventoryInsights', jsonb_build_object(
      'totalStockValue', round(v_stock_value, 2),
      'lowStockCount', v_low_stock,
      'costedProductsCount', v_costed_stock_items,
      'totalProductsCount', v_total_active_items
    )
  );
end;
$$;

-- Hardened redeem_customer_points with null/positive/customer checks
create or replace function public.redeem_customer_points(
  p_shop_id uuid,
  p_customer_id uuid,
  p_points integer,
  p_note text default 'Reward redemption'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_bal integer; v_min integer := 10; v_val numeric := 1;
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id and shop_id = p_shop_id) then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  select min_redeem_points, point_value_amount into v_min, v_val from public.loyalty_settings where shop_id = p_shop_id;
  v_min := coalesce(v_min, 10); v_val := coalesce(v_val, 1);

  if p_points is null or p_points < v_min or p_points > 1000000 then
    raise exception 'VALIDATION: Points must be between % and 1000000', v_min;
  end if;

  select points_balance into v_bal
  from public.customer_loyalty_accounts
  where shop_id = p_shop_id and customer_id = p_customer_id for update;
  if v_bal is null or v_bal < p_points then raise exception 'VALIDATION: Insufficient points balance'; end if;

  update public.customer_loyalty_accounts
  set points_balance = points_balance - p_points,
      lifetime_redeemed = lifetime_redeemed + p_points,
      updated_at = now()
  where shop_id = p_shop_id and customer_id = p_customer_id;

  insert into public.loyalty_transactions (shop_id, customer_id, kind, points, description)
  values (p_shop_id, p_customer_id, 'redeem', -p_points, coalesce(nullif(left(btrim(p_note), 200), ''), 'Redeemed ' || p_points || ' pts'));

  return jsonb_build_object('pointsBalance', v_bal - p_points, 'discountValue', round(p_points * v_val, 2));
end;
$$;

-- Hardened upsert_promotional_offer with percentage bounds & name checks
create or replace function public.upsert_promotional_offer(
  p_shop_id uuid,
  p_id uuid default null,
  p_name text default '',
  p_offer_type text default 'percentage',
  p_discount_value numeric default 0,
  p_min_purchase numeric default null,
  p_points_cost integer default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.promotional_offers%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
  if char_length(v_name) < 1 or char_length(v_name) > 80 then
    raise exception 'VALIDATION: Offer name must be between 1 and 80 characters';
  end if;
  if p_offer_type not in ('percentage', 'fixed', 'min_purchase', 'product', 'loyalty_reward') then
    raise exception 'VALIDATION: Invalid offer type';
  end if;
  if p_discount_value is null or p_discount_value < 0 then
    raise exception 'VALIDATION: Discount value must be zero or positive';
  end if;
  if p_offer_type = 'percentage' and p_discount_value > 100 then
    raise exception 'VALIDATION: Percentage discount cannot exceed 100';
  end if;

  if p_id is not null then
    update public.promotional_offers set
      name = v_name,
      offer_type = p_offer_type,
      discount_value = round(p_discount_value, 2),
      min_purchase_amount = p_min_purchase,
      points_cost = p_points_cost,
      is_active = coalesce(p_is_active, true),
      updated_at = now()
    where id = p_id and shop_id = p_shop_id
    returning * into v_row;
    if not found then raise exception 'NOT_FOUND'; end if;
  else
    insert into public.promotional_offers (shop_id, name, offer_type, discount_value, min_purchase_amount, points_cost, is_active)
    values (p_shop_id, v_name, p_offer_type, round(p_discount_value, 2), p_min_purchase, p_points_cost, coalesce(p_is_active, true))
    returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'name', v_row.name);
end;
$$;

-- Hardened admin_review_user: prevent self-rejection/self-suspension
create or replace function public.admin_review_user(
  p_user_id uuid,
  p_decision text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := (select auth.uid());
  v_new_status text;
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  if p_user_id = v_actor and p_decision in ('reject', 'suspend') then
    raise exception 'VALIDATION: Super Admin cannot suspend or reject their own account';
  end if;

  v_new_status := case p_decision
    when 'approve' then 'approved'
    when 'reactivate' then 'approved'
    when 'reject' then 'rejected'
    when 'suspend' then 'suspended'
    else null
  end;

  if v_new_status is null then
    raise exception 'VALIDATION: Invalid decision';
  end if;

  update public.account_profiles
  set approval_status = v_new_status,
      reviewed_by = v_actor,
      reviewed_at = now(),
      rejection_reason = case when v_new_status in ('rejected', 'suspended') then nullif(left(btrim(coalesce(p_reason, '')), 300), '') else null end,
      updated_at = now()
  where user_id = p_user_id;

  if not found then
    raise exception 'NOT_FOUND: Account profile not found';
  end if;

  insert into public.platform_audit_logs (actor_id, target_user_id, action, metadata)
  values (v_actor, p_user_id, 'user_' || p_decision, jsonb_build_object('status', v_new_status, 'reason', p_reason));

  return jsonb_build_object('userId', p_user_id, 'approvalStatus', v_new_status);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Lock Down Function EXECUTE Privileges Across All 004/005/006/007 Functions
-- (Fixes Supabase Security Advisor: anon_security_definer_function_executable)
-- -----------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'is_account_approved', 'is_super_admin', 'has_business_plan', 'get_shop_plan_tier',
        'enforce_shop_subscription_limits', 'guard_free_cloud_operational_writes', 'handle_sale_loyalty',
        'get_public_plans', 'register_account_intent', 'get_my_account_context',
        'activate_initial_shop_subscription', 'request_plan_transition', 'migrate_local_data_to_cloud',
        'admin_list_registrations', 'admin_review_user', 'admin_delete_user', 'admin_list_plans', 'admin_upsert_plan',
        'admin_list_subscriptions', 'admin_update_subscription', 'admin_set_user_plan', 'admin_list_audit_logs',
        'get_loyalty_settings', 'upsert_loyalty_settings', 'list_loyalty_customers',
        'get_customer_loyalty_detail', 'redeem_customer_points', 'list_promotional_offers',
        'upsert_promotional_offer', 'get_business_analytics'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end;
$$;

-- Anonymous entry points: ONLY public pricing & public receipt lookup
-- Split plans policy so anon never invokes is_super_admin() inside RLS evaluation
drop policy if exists plans_public_select on public.plans;
drop policy if exists plans_admin_select on public.plans;
create policy plans_public_select on public.plans
  for select to anon, authenticated
  using (is_active = true and is_public = true);
create policy plans_admin_select on public.plans
  for select to authenticated
  using (public.is_super_admin());

grant execute on function public.get_public_plans() to anon, authenticated;
grant execute on function public.get_public_receipt(text) to anon, authenticated;

-- Authenticated-only RPCs & RLS helpers
grant execute on function public.is_account_approved() to authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.register_account_intent(text, text, text) to authenticated;
grant execute on function public.get_my_account_context() to authenticated;
grant execute on function public.activate_initial_shop_subscription(uuid) to authenticated;
grant execute on function public.request_plan_transition(uuid, text) to authenticated;
grant execute on function public.migrate_local_data_to_cloud(uuid, jsonb, jsonb) to authenticated;

-- Super Admin RPCs (still require is_super_admin() inside Postgres)
grant execute on function public.admin_list_registrations() to authenticated;
grant execute on function public.admin_review_user(uuid, text, text) to authenticated;
grant execute on function public.admin_delete_user(uuid) to authenticated;
grant execute on function public.admin_list_plans() to authenticated;
grant execute on function public.admin_upsert_plan(uuid, text, text, text, numeric, text, text, integer, jsonb, jsonb, boolean, boolean, integer) to authenticated;
grant execute on function public.admin_list_subscriptions() to authenticated;
grant execute on function public.admin_update_subscription(uuid, uuid, text, text) to authenticated;
grant execute on function public.admin_set_user_plan(uuid, uuid) to authenticated;
grant execute on function public.admin_list_audit_logs(integer) to authenticated;

-- Business Plan RPCs (require shop membership + has_business_plan() + approval)
grant execute on function public.get_loyalty_settings(uuid) to authenticated;
grant execute on function public.upsert_loyalty_settings(uuid, boolean, numeric, numeric, integer, integer, numeric, integer) to authenticated;
grant execute on function public.list_loyalty_customers(uuid) to authenticated;
grant execute on function public.get_customer_loyalty_detail(uuid, uuid) to authenticated;
grant execute on function public.redeem_customer_points(uuid, uuid, integer, text) to authenticated;
grant execute on function public.list_promotional_offers(uuid) to authenticated;
grant execute on function public.upsert_promotional_offer(uuid, uuid, text, text, numeric, numeric, integer, boolean) to authenticated;
grant execute on function public.get_business_analytics(uuid, integer) to authenticated;

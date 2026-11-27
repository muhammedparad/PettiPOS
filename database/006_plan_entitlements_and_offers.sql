-- =============================================================================
-- PettiPOS — 006 Plan Entitlements, Free-Tier Cloud Block, Migration & Cost Honesty
-- =============================================================================

-- 1. Authoritative Plan Limits & Storage Mode
update public.plans
set
  description = 'Basic local POS stored on your device to try PettiPOS.',
  features = '[
    "1 user account",
    "Maximum 10 products",
    "Local device storage only (no cloud)",
    "Basic billing & selling",
    "Local sales history & receipts"
  ]'::jsonb,
  limits = '{"tier": "free", "storage_mode": "local", "max_products": 10, "max_monthly_sales": -1, "max_staff": 1}'::jsonb,
  trial_days = 0,
  updated_at = now()
where slug = 'starter-free';

update public.plans
set
  limits = '{"tier": "pro", "storage_mode": "cloud", "max_products": 2500, "max_monthly_sales": -1, "max_staff": 1}'::jsonb,
  updated_at = now()
where slug = 'pro';

update public.plans
set
  limits = '{"tier": "business", "storage_mode": "cloud", "max_products": -1, "max_monthly_sales": -1, "max_staff": 1}'::jsonb,
  updated_at = now()
where slug = 'business';

-- 2. Server-side tier lookup & strict Free-plan cloud-write guard
create or replace function public.get_shop_plan_tier(p_shop_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select coalesce(p.limits->>'tier', case when p.slug = 'starter-free' then 'free' when p.slug = 'business' then 'business' else 'pro' end)
      from public.shop_subscriptions ss
      join public.plans p on p.id = ss.plan_id
      where ss.shop_id = p_shop_id
    ),
    'pro'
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
  end if;
  return new;
end;
$$;

create or replace trigger trg_guard_free_products
  before insert or update on public.products
  for each row execute function public.guard_free_cloud_operational_writes();

create or replace trigger trg_guard_free_categories
  before insert or update on public.categories
  for each row execute function public.guard_free_cloud_operational_writes();

create or replace trigger trg_guard_free_customers
  before insert or update on public.customers
  for each row execute function public.guard_free_cloud_operational_writes();

create or replace trigger trg_guard_free_sales
  before insert or update on public.sales
  for each row execute function public.guard_free_cloud_operational_writes();

-- 3. Enhance Business Analytics with cost coverage honesty
create or replace function public.get_business_analytics(p_shop_id uuid, p_days integer default 30)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_cur_rev numeric := 0; v_prev_rev numeric := 0;
  v_cur_cnt integer := 0; v_prev_cnt integer := 0;
  v_profit numeric := 0; v_known_cost_rev numeric := 0;
  v_stock_value numeric := 0; v_low_stock integer := 0;
  v_costed_stock_items integer := 0; v_total_active_items integer := 0;
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;

  select coalesce(sum(total_amount), 0), count(*) into v_cur_rev, v_cur_cnt
  from public.sales where shop_id = p_shop_id and status = 'completed' and created_at >= now() - make_interval(days => p_days);

  select coalesce(sum(total_amount), 0), count(*) into v_prev_rev, v_prev_cnt
  from public.sales where shop_id = p_shop_id and status = 'completed'
    and created_at >= now() - make_interval(days => p_days * 2)
    and created_at < now() - make_interval(days => p_days);

  -- Calculate profit ONLY on lines that have actual cost_price recorded (never fabricate unknown cost)
  select
    coalesce(sum(case when pr.cost_price is not null then (si.unit_price - pr.cost_price) * si.quantity else 0 end), 0),
    coalesce(sum(case when pr.cost_price is not null then si.line_total else 0 end), 0)
  into v_profit, v_known_cost_rev
  from public.sale_items si
  join public.sales s on s.id = si.sale_id
  left join public.products pr on pr.id = si.product_id
  where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= now() - make_interval(days => p_days);

  select
    coalesce(sum(case when cost_price is not null then cost_price * coalesce(stock_quantity, 0) else 0 end), 0),
    count(*) filter (where stock_tracking_enabled and coalesce(stock_quantity, 0) <= 5),
    count(*) filter (where cost_price is not null),
    count(*)
  into v_stock_value, v_low_stock, v_costed_stock_items, v_total_active_items
  from public.products where shop_id = p_shop_id and is_active = true;

  return jsonb_build_object(
    'days', p_days,
    'currentRevenue', v_cur_rev,
    'previousRevenue', v_prev_rev,
    'currentOrders', v_cur_cnt,
    'previousOrders', v_prev_cnt,
    'avgTransactionValue', case when v_cur_cnt > 0 then round(v_cur_rev / v_cur_cnt, 2) else 0 end,
    'estimatedProfit', round(v_profit, 2),
    'estimatedMarginPct', case when v_known_cost_rev > 0 then round((v_profit / v_known_cost_rev) * 100, 1) else 0 end,
    'costCoveragePct', case when v_cur_rev > 0 then round((v_known_cost_rev / v_cur_rev) * 100, 1) else 0 end,
    'bestSelling', coalesce((
      select jsonb_agg(jsonb_build_object('name', si.product_name, 'qty', sum(si.quantity), 'revenue', sum(si.line_total)) order by sum(si.quantity) desc)
      from public.sale_items si join public.sales s on s.id = si.sale_id
      where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= now() - make_interval(days => p_days)
      group by si.product_name limit 5
    ), '[]'::jsonb),
    'slowMoving', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'stock', p.stock_quantity, 'soldQty', coalesce(sq.qty, 0)) order by coalesce(sq.qty, 0) asc)
      from public.products p
      left join (
        select si.product_id, sum(si.quantity) as qty from public.sale_items si join public.sales s on s.id = si.sale_id
        where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= now() - make_interval(days => p_days)
        group by si.product_id
      ) sq on sq.product_id = p.id
      where p.shop_id = p_shop_id and p.is_active = true
      limit 5
    ), '[]'::jsonb),
    'categoryPerformance', coalesce((
      select jsonb_agg(jsonb_build_object('category', coalesce(cat.name, 'Uncategorized'), 'revenue', sum(si.line_total), 'qty', sum(si.quantity)) order by sum(si.line_total) desc)
      from public.sale_items si
      join public.sales s on s.id = si.sale_id
      left join public.products p on p.id = si.product_id
      left join public.categories cat on cat.id = p.category_id
      where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= now() - make_interval(days => p_days)
      group by coalesce(cat.name, 'Uncategorized')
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

-- 4. Safe Plan Transition Request & Free->Pro Idempotent Cloud Migration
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
begin
  if not public.is_shop_owner(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  select * into v_prev from public.shop_subscriptions where shop_id = p_shop_id;
  select * into v_target from public.plans where slug = p_target_plan_slug and is_active = true;
  if v_target.id is null then raise exception 'NOT_FOUND: Target plan not found'; end if;

  if v_target.billing_cycle = 'free' or v_target.price_amount = 0 then
    v_new_status := 'free';
  elsif v_target.trial_days > 0 and v_prev.status = 'free' then
    -- Eligible for initial trial when moving from Free -> Pro/Business
    v_new_status := 'trial';
    v_trial_ends := now() + make_interval(days => v_target.trial_days);
  else
    -- Paid upgrade/switch without payment processor goes to pending verification (never falsely active)
    v_new_status := 'pending';
  end if;

  update public.shop_subscriptions
  set plan_id = v_target.id,
      status = v_new_status,
      trial_ends_at = coalesce(v_trial_ends, trial_ends_at),
      updated_at = now()
  where shop_id = p_shop_id;

  insert into public.subscription_history (shop_id, from_plan_id, to_plan_id, from_status, to_status, changed_by, reason)
  values (p_shop_id, v_prev.plan_id, v_target.id, v_prev.status, v_new_status, v_uid, 'Owner requested plan transition to ' || v_target.slug);

  insert into public.platform_audit_logs (actor_id, target_shop_id, action, metadata)
  values (v_uid, p_shop_id, 'plan_transition_request', jsonb_build_object('toPlan', v_target.slug, 'status', v_new_status));

  return jsonb_build_object('planSlug', v_target.slug, 'status', v_new_status, 'trialEndsAt', v_trial_ends);
end;
$$;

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
begin
  if not public.is_shop_owner(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  select public.get_shop_plan_tier(p_shop_id) into v_tier;
  select status into v_sub_status from public.shop_subscriptions where shop_id = p_shop_id;

  if v_tier = 'free' or v_sub_status not in ('active', 'trial') then
    raise exception 'PLAN_REQUIRED_PRO: Active Pro or Business plan required before cloud migration.';
  end if;

  -- Idempotent product migration by name (case-insensitive)
  for v_prod in select * from jsonb_array_elements(p_products) loop
    if not exists (
      select 1 from public.products
      where shop_id = p_shop_id and lower(btrim(name)) = lower(btrim(v_prod->>'name'))
    ) then
      insert into public.products (shop_id, name, selling_price, unit, barcode, stock_tracking_enabled, stock_quantity)
      values (
        p_shop_id,
        btrim(v_prod->>'name'),
        greatest(0, (v_prod->>'price')::numeric),
        coalesce(nullif(btrim(v_prod->>'unit'), ''), 'pcs'),
        nullif(btrim(v_prod->>'barcode'), ''),
        coalesce((v_prod->>'trackStock')::boolean, false),
        case when coalesce((v_prod->>'trackStock')::boolean, false) then (v_prod->>'stock')::numeric else null end
      );
      v_migrated_products := v_migrated_products + 1;
    end if;
  end loop;

  -- Idempotent customer migration
  for v_cust in select * from jsonb_array_elements(p_customers) loop
    if not exists (
      select 1 from public.customers
      where shop_id = p_shop_id and lower(btrim(name)) = lower(btrim(v_cust->>'name'))
    ) then
      insert into public.customers (shop_id, name, phone, notes)
      values (
        p_shop_id,
        btrim(v_cust->>'name'),
        nullif(btrim(v_cust->>'phone'), ''),
        nullif(btrim(v_cust->>'notes'), '')
      );
      v_migrated_customers := v_migrated_customers + 1;
    end if;
  end loop;

  insert into public.platform_audit_logs (actor_id, target_shop_id, action, metadata)
  values ((select auth.uid()), p_shop_id, 'local_to_cloud_migration', jsonb_build_object('products', v_migrated_products, 'customers', v_migrated_customers));

  return jsonb_build_object('migratedProducts', v_migrated_products, 'migratedCustomers', v_migrated_customers);
end;
$$;

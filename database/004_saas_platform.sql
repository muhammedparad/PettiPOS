-- =============================================================================
-- PettiPOS — 004 SaaS Platform: Plans, Approval Workflow, Subscriptions & Audit
-- Target: Supabase (PostgreSQL 15+). Apply after 001, 002, 003.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. plans — Backend-controlled pricing & entitlement configuration
-- -----------------------------------------------------------------------------
create table if not exists public.plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  description text not null default '',
  price_amount numeric(12, 2) not null default 0 check (price_amount >= 0),
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'AED', 'EUR', 'GBP')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('free', 'monthly', 'yearly')),
  trial_days integer not null default 0 check (trial_days >= 0 and trial_days <= 365),
  features jsonb not null default '[]'::jsonb check (jsonb_typeof(features) = 'array'),
  limits jsonb not null default '{}'::jsonb check (jsonb_typeof(limits) = 'object'),
  is_active boolean not null default true,
  is_public boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists plans_public_active_idx on public.plans (is_active, is_public, sort_order);

-- Seed default starter plan (Pro & Business are seeded in 006_plan_entitlements_and_offers.sql)
insert into public.plans (slug, name, description, price_amount, currency, billing_cycle, trial_days, features, limits, is_active, is_public, sort_order)
values
  (
    'starter-free',
    'Starter Free',
    'Essential counter billing for single small shops getting started.',
    0,
    'INR',
    'free',
    0,
    '["Fast billing & checkout", "Up to 50 products", "Customer directory", "Digital receipts"]'::jsonb,
    '{"max_products": 50, "max_monthly_sales": 300, "max_staff": 1}'::jsonb,
    true,
    true,
    1
  )
on conflict (slug) do nothing;

-- Hide legacy duplicate plans if previously seeded
update public.plans
set is_active = false,
    is_public = false
where slug in ('growth-pro', 'business-scale');

-- -----------------------------------------------------------------------------
-- 2. account_profiles — User approval status, plan intent & Super Admin flag
-- -----------------------------------------------------------------------------
create table if not exists public.account_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  phone text not null default '',
  approval_status text not null default 'pending'
    check (approval_status in ('pending', 'approved', 'rejected', 'suspended')),
  selected_plan_id uuid references public.plans (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.account_profiles
  add column if not exists phone text not null default '';

create index if not exists account_profiles_status_idx on public.account_profiles (approval_status, created_at desc);
create index if not exists account_profiles_plan_idx on public.account_profiles (selected_plan_id);

-- -----------------------------------------------------------------------------
-- 3. shop_subscriptions — Per-shop active/trial/pending/expired plan state
-- -----------------------------------------------------------------------------
create table if not exists public.shop_subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null unique references public.shops (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete restrict,
  status text not null default 'free'
    check (status in ('free', 'trial', 'pending', 'active', 'expired', 'cancelled', 'suspended')),
  trial_ends_at timestamptz,
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shop_subscriptions_plan_idx on public.shop_subscriptions (plan_id);
create index if not exists shop_subscriptions_status_idx on public.shop_subscriptions (status);

-- -----------------------------------------------------------------------------
-- 4. subscription_history & platform_audit_logs
-- -----------------------------------------------------------------------------
create table if not exists public.subscription_history (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  from_plan_id uuid references public.plans (id) on delete set null,
  to_plan_id uuid references public.plans (id) on delete set null,
  from_status text,
  to_status text not null,
  changed_by uuid references auth.users (id) on delete set null,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists subscription_history_shop_idx on public.subscription_history (shop_id, created_at desc);

create table if not exists public.platform_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  target_user_id uuid references auth.users (id) on delete set null,
  target_shop_id uuid references public.shops (id) on delete set null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists platform_audit_logs_created_idx on public.platform_audit_logs (created_at desc);

-- -----------------------------------------------------------------------------
-- 5. Row-Level Security (RLS)
-- -----------------------------------------------------------------------------
alter table public.plans enable row level security;
alter table public.account_profiles enable row level security;
alter table public.shop_subscriptions enable row level security;
alter table public.subscription_history enable row level security;
alter table public.platform_audit_logs enable row level security;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.account_profiles
    where user_id = (select auth.uid())
      and is_super_admin = true
  );
$$;

-- plans: public read of active public plans; super admin read all
drop policy if exists plans_public_select on public.plans;
create policy plans_public_select on public.plans
  for select to anon, authenticated
  using ((is_active = true and is_public = true) or public.is_super_admin());

-- account_profiles: user reads own; super admin reads all
drop policy if exists account_profiles_select on public.account_profiles;
create policy account_profiles_select on public.account_profiles
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_super_admin());

-- shop_subscriptions: shop members read own; super admin reads all
drop policy if exists shop_subscriptions_select on public.shop_subscriptions;
create policy shop_subscriptions_select on public.shop_subscriptions
  for select to authenticated
  using (shop_id in (select public.my_shop_ids()) or public.is_super_admin());

-- subscription_history: shop members read own; super admin reads all
drop policy if exists subscription_history_select on public.subscription_history;
create policy subscription_history_select on public.subscription_history
  for select to authenticated
  using (shop_id in (select public.my_shop_ids()) or public.is_super_admin());

-- platform_audit_logs: super admin only
drop policy if exists platform_audit_logs_select on public.platform_audit_logs;
create policy platform_audit_logs_select on public.platform_audit_logs
  for select to authenticated
  using (public.is_super_admin());

-- Revoke direct table writes from anon/authenticated (RPC-only mutations)
revoke all on public.plans from anon, authenticated;
grant select on public.plans to anon, authenticated;

revoke all on public.account_profiles from anon, authenticated;
grant select on public.account_profiles to authenticated;

revoke all on public.shop_subscriptions from anon, authenticated;
grant select on public.shop_subscriptions to authenticated;

revoke all on public.subscription_history from anon, authenticated;
grant select on public.subscription_history to authenticated;

revoke all on public.platform_audit_logs from anon, authenticated;
grant select on public.platform_audit_logs to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Server-side Entitlement Enforcement (Products & Sales Limits)
-- -----------------------------------------------------------------------------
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

  if v_sub.status in ('suspended', 'expired', 'cancelled') then
    raise exception 'SUBSCRIPTION_BLOCKED: Shop subscription is %', v_sub.status;
  end if;

  if v_sub.status = 'trial' and v_sub.trial_ends_at is not null and v_sub.trial_ends_at < now() then
    update public.shop_subscriptions set status = 'expired', updated_at = now() where id = v_sub.id;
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

create or replace trigger trg_enforce_product_plan_limit
  before insert on public.products
  for each row execute function public.enforce_shop_subscription_limits();

create or replace trigger trg_enforce_sale_plan_limit
  before insert on public.sales
  for each row execute function public.enforce_shop_subscription_limits();

-- -----------------------------------------------------------------------------
-- 7. Public & Authenticated RPCs
-- -----------------------------------------------------------------------------
create or replace function public.get_public_plans()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'slug', slug,
        'name', name,
        'description', description,
        'priceAmount', price_amount,
        'currency', currency,
        'billingCycle', billing_cycle,
        'trialDays', trial_days,
        'features', features,
        'limits', limits,
        'isActive', is_active,
        'isPublic', is_public,
        'sortOrder', sort_order
      ) order by sort_order asc, price_amount asc
    ),
    '[]'::jsonb
  )
  from public.plans
  where is_active = true and is_public = true;
$$;

drop function if exists public.register_account_intent(text, text);

create or replace function public.register_account_intent(
  p_plan_slug text default null,
  p_full_name text default null,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_name text;
  v_phone text;
  v_meta_plan text;
  v_plan_slug text;
  v_plan_id uuid;
  v_profile public.account_profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED: Not signed in';
  end if;

  select
    email,
    coalesce(raw_user_meta_data->>'full_name', ''),
    coalesce(raw_user_meta_data->>'phone', ''),
    coalesce(raw_user_meta_data->>'selected_plan', '')
  into v_email, v_name, v_phone, v_meta_plan
  from auth.users where id = v_uid;

  v_plan_slug := coalesce(nullif(btrim(p_plan_slug), ''), nullif(btrim(v_meta_plan), ''));
  if v_plan_slug is not null then
    select id into v_plan_id from public.plans where slug = v_plan_slug and is_active = true limit 1;
  end if;

  if v_plan_id is null then
    select id into v_plan_id from public.plans where is_active = true and is_public = true order by sort_order asc limit 1;
  end if;

  insert into public.account_profiles (user_id, email, full_name, phone, selected_plan_id, approval_status)
  values (
    v_uid,
    coalesce(v_email, ''),
    coalesce(nullif(btrim(p_full_name), ''), nullif(v_name, ''), split_part(coalesce(v_email, ''), '@', 1)),
    coalesce(nullif(btrim(p_phone), ''), nullif(btrim(v_phone), ''), ''),
    v_plan_id,
    'pending'
  )
  on conflict (user_id) do update set
    email = coalesce(nullif(excluded.email, ''), public.account_profiles.email),
    full_name = coalesce(nullif(excluded.full_name, ''), public.account_profiles.full_name),
    phone = coalesce(nullif(excluded.phone, ''), public.account_profiles.phone),
    selected_plan_id = coalesce(v_plan_id, public.account_profiles.selected_plan_id),
    updated_at = now()
  returning * into v_profile;

  return jsonb_build_object(
    'userId', v_profile.user_id,
    'email', v_profile.email,
    'fullName', v_profile.full_name,
    'phone', v_profile.phone,
    'approvalStatus', v_profile.approval_status,
    'selectedPlanId', v_profile.selected_plan_id,
    'isSuperAdmin', v_profile.is_super_admin
  );
end;
$$;

create or replace function public.get_my_account_context()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_name text;
  v_phone text;
  v_meta_plan text;
  v_plan_id uuid;
  v_profile public.account_profiles%rowtype;
  v_shop jsonb;
  v_shop_id uuid;
  v_sub jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  select * into v_profile from public.account_profiles where user_id = v_uid;
  if not found then
    select
      email,
      coalesce(raw_user_meta_data->>'full_name', ''),
      coalesce(raw_user_meta_data->>'phone', ''),
      coalesce(raw_user_meta_data->>'selected_plan', '')
    into v_email, v_name, v_phone, v_meta_plan
    from auth.users where id = v_uid;

    if nullif(btrim(v_meta_plan), '') is not null then
      select id into v_plan_id from public.plans where slug = btrim(v_meta_plan) and is_active = true limit 1;
    end if;
    if v_plan_id is null then
      select id into v_plan_id from public.plans where is_active = true and is_public = true order by sort_order asc limit 1;
    end if;

    insert into public.account_profiles (user_id, email, full_name, phone, selected_plan_id, approval_status)
    values (
      v_uid,
      coalesce(v_email, ''),
      coalesce(nullif(v_name, ''), split_part(coalesce(v_email, ''), '@', 1)),
      coalesce(nullif(btrim(v_phone), ''), ''),
      v_plan_id,
      'pending'
    )
    on conflict (user_id) do nothing;

    select * into v_profile from public.account_profiles where user_id = v_uid;
  end if;

  v_shop := public.get_my_shop();
  if v_shop is not null then
    v_shop_id := (v_shop->'shop'->>'id')::uuid;
    select jsonb_build_object(
      'id', s.id,
      'shopId', s.shop_id,
      'planId', s.plan_id,
      'status', s.status,
      'trialEndsAt', s.trial_ends_at,
      'currentPeriodStart', s.current_period_start,
      'currentPeriodEnd', s.current_period_end,
      'plan', jsonb_build_object(
        'id', p.id,
        'slug', p.slug,
        'name', p.name,
        'priceAmount', p.price_amount,
        'currency', p.currency,
        'billingCycle', p.billing_cycle,
        'trialDays', p.trial_days,
        'features', p.features,
        'limits', p.limits
      )
    ) into v_sub
    from public.shop_subscriptions s
    join public.plans p on p.id = s.plan_id
    where s.shop_id = v_shop_id;
  end if;

  return jsonb_build_object(
    'profile', jsonb_build_object(
      'userId', v_profile.user_id,
      'email', v_profile.email,
      'fullName', v_profile.full_name,
      'phone', v_profile.phone,
      'approvalStatus', v_profile.approval_status,
      'selectedPlanId', v_profile.selected_plan_id,
      'rejectionReason', v_profile.rejection_reason,
      'isSuperAdmin', v_profile.is_super_admin,
      'createdAt', v_profile.created_at
    ),
    'membership', v_shop,
    'subscription', v_sub
  );
end;
$$;

create or replace function public.activate_initial_shop_subscription(p_shop_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_profile public.account_profiles%rowtype;
  v_plan public.plans%rowtype;
  v_status text;
  v_trial_ends timestamptz := null;
  v_sub public.shop_subscriptions%rowtype;
begin
  if v_uid is null then
    raise exception 'UNAUTHENTICATED: Not signed in';
  end if;
  if not public.is_shop_owner(p_shop_id) then
    raise exception 'FORBIDDEN: Only shop owner can initialize subscription';
  end if;

  select * into v_profile from public.account_profiles where user_id = v_uid;
  if v_profile.selected_plan_id is not null then
    select * into v_plan from public.plans where id = v_profile.selected_plan_id and is_active = true;
  end if;
  if v_plan.id is null then
    select * into v_plan from public.plans where is_active = true and is_public = true order by sort_order asc limit 1;
  end if;

  if v_plan.billing_cycle = 'free' or v_plan.price_amount = 0 then
    v_status := 'free';
  elsif v_plan.trial_days > 0 then
    v_status := 'trial';
    v_trial_ends := now() + make_interval(days => v_plan.trial_days);
  else
    -- Never falsely activate paid plans without payment/admin verification
    v_status := 'pending';
  end if;

  insert into public.shop_subscriptions (shop_id, plan_id, status, trial_ends_at)
  values (p_shop_id, v_plan.id, v_status, v_trial_ends)
  on conflict (shop_id) do nothing
  returning * into v_sub;

  if v_sub.id is not null then
    insert into public.subscription_history (shop_id, to_plan_id, to_status, changed_by, reason)
    values (p_shop_id, v_plan.id, v_status, v_uid, 'Initial shop setup');
  end if;

  return jsonb_build_object('status', v_status, 'planSlug', v_plan.slug, 'trialEndsAt', v_trial_ends);
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Super Admin RPCs (Strictly guarded by is_super_admin())
-- -----------------------------------------------------------------------------
create or replace function public.admin_list_registrations()
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'userId', u.id,
        'email', coalesce(nullif(ap.email, ''), u.email, ''),
        'fullName', coalesce(
          nullif(ap.full_name, ''),
          nullif(u.raw_user_meta_data->>'full_name', ''),
          split_part(coalesce(u.email, ''), '@', 1)
        ),
        'phone', coalesce(nullif(ap.phone, ''), nullif(u.raw_user_meta_data->>'phone', ''), ''),
        'approvalStatus', coalesce(ap.approval_status, 'pending'),
        'emailConfirmed', (u.email_confirmed_at is not null),
        'rejectionReason', ap.rejection_reason,
        'isSuperAdmin', coalesce(ap.is_super_admin, false),
        'selectedPlanId', coalesce(ap.selected_plan_id, mp.id),
        'selectedPlanName', coalesce(p.name, mp.name),
        'reviewedAt', ap.reviewed_at,
        'createdAt', coalesce(ap.created_at, u.created_at, now())
      ) order by
        case coalesce(ap.approval_status, 'pending') when 'pending' then 0 when 'approved' then 1 when 'suspended' then 2 else 3 end,
        coalesce(ap.created_at, u.created_at, now()) desc
    )
    from auth.users u
    left join public.account_profiles ap on ap.user_id = u.id
    left join public.plans p on p.id = ap.selected_plan_id
    left join public.plans mp on mp.slug = nullif(btrim(u.raw_user_meta_data->>'selected_plan'), '') and mp.is_active = true
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_review_user(
  p_user_id uuid,
  p_decision text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := (select auth.uid());
  v_new_status text;
  v_email text;
  v_name text;
  v_phone text;
  v_meta_plan text;
  v_plan_id uuid;
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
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

  select
    email,
    coalesce(raw_user_meta_data->>'full_name', ''),
    coalesce(raw_user_meta_data->>'phone', ''),
    coalesce(raw_user_meta_data->>'selected_plan', '')
  into v_email, v_name, v_phone, v_meta_plan
  from auth.users where id = p_user_id;

  if not found then
    raise exception 'NOT_FOUND: User does not exist';
  end if;

  if nullif(btrim(v_meta_plan), '') is not null then
    select id into v_plan_id from public.plans where slug = btrim(v_meta_plan) and is_active = true limit 1;
  end if;

  insert into public.account_profiles (
    user_id, email, full_name, phone, selected_plan_id,
    approval_status, reviewed_by, reviewed_at, rejection_reason
  )
  values (
    p_user_id,
    coalesce(v_email, ''),
    coalesce(nullif(v_name, ''), split_part(coalesce(v_email, ''), '@', 1)),
    coalesce(nullif(btrim(v_phone), ''), ''),
    v_plan_id,
    v_new_status,
    v_actor,
    now(),
    case when v_new_status in ('rejected', 'suspended') then nullif(btrim(p_reason), '') else null end
  )
  on conflict (user_id) do update set
    approval_status = v_new_status,
    reviewed_by = v_actor,
    reviewed_at = now(),
    rejection_reason = case when v_new_status in ('rejected', 'suspended') then nullif(btrim(p_reason), '') else null end,
    updated_at = now();

  insert into public.platform_audit_logs (actor_id, target_user_id, action, metadata)
  values (v_actor, p_user_id, 'user_' || p_decision, jsonb_build_object('status', v_new_status, 'reason', p_reason));

  return jsonb_build_object('userId', p_user_id, 'approvalStatus', v_new_status);
end;
$$;

create or replace function public.admin_delete_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := (select auth.uid());
  v_email text;
  v_is_admin boolean;
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  if p_user_id is null then
    raise exception 'VALIDATION: User ID is required';
  end if;

  if p_user_id = v_actor then
    raise exception 'VALIDATION: Cannot delete your own Super Admin account';
  end if;

  select is_super_admin into v_is_admin
  from public.account_profiles
  where user_id = p_user_id;

  if coalesce(v_is_admin, false) then
    raise exception 'FORBIDDEN: Cannot delete a Super Admin account';
  end if;

  select email into v_email from auth.users where id = p_user_id;
  if not found then
    raise exception 'NOT_FOUND: User does not exist';
  end if;

  insert into public.platform_audit_logs (actor_id, target_user_id, action, metadata)
  values (
    v_actor,
    null,
    'user_deleted',
    jsonb_build_object('deletedUserId', p_user_id, 'email', coalesce(v_email, ''))
  );

  -- Clean up shop operational tables in dependency order so ON DELETE RESTRICT FKs cannot block cascade
  delete from public.stock_movements
  where shop_id in (select id from public.shops where owner_id = p_user_id);

  delete from public.sale_items
  where shop_id in (select id from public.shops where owner_id = p_user_id);

  delete from public.payments
  where shop_id in (select id from public.shops where owner_id = p_user_id);

  delete from public.refunds
  where shop_id in (select id from public.shops where owner_id = p_user_id);

  delete from public.sales
  where shop_id in (select id from public.shops where owner_id = p_user_id);

  delete from public.shops where owner_id = p_user_id;
  delete from auth.users where id = p_user_id;

  return jsonb_build_object('deletedUserId', p_user_id, 'email', coalesce(v_email, ''));
end;
$$;

create or replace function public.admin_list_plans()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', id,
        'slug', slug,
        'name', name,
        'description', description,
        'priceAmount', price_amount,
        'currency', currency,
        'billingCycle', billing_cycle,
        'trialDays', trial_days,
        'features', features,
        'limits', limits,
        'isActive', is_active,
        'isPublic', is_public,
        'sortOrder', sort_order,
        'updatedAt', updated_at
      ) order by sort_order asc, price_amount asc
    )
    from public.plans
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_upsert_plan(
  p_id uuid default null,
  p_slug text default '',
  p_name text default '',
  p_description text default '',
  p_price_amount numeric default 0,
  p_currency text default 'INR',
  p_billing_cycle text default 'monthly',
  p_trial_days integer default 0,
  p_features jsonb default '[]'::jsonb,
  p_limits jsonb default '{}'::jsonb,
  p_is_active boolean default true,
  p_is_public boolean default true,
  p_sort_order integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := (select auth.uid());
  v_row public.plans%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  if p_id is not null then
    update public.plans set
      slug = lower(btrim(p_slug)),
      name = btrim(p_name),
      description = coalesce(p_description, ''),
      price_amount = p_price_amount,
      currency = p_currency,
      billing_cycle = p_billing_cycle,
      trial_days = p_trial_days,
      features = p_features,
      limits = p_limits,
      is_active = p_is_active,
      is_public = p_is_public,
      sort_order = p_sort_order,
      updated_at = now()
    where id = p_id
    returning * into v_row;
  else
    insert into public.plans (slug, name, description, price_amount, currency, billing_cycle, trial_days, features, limits, is_active, is_public, sort_order)
    values (lower(btrim(p_slug)), btrim(p_name), coalesce(p_description, ''), p_price_amount, p_currency, p_billing_cycle, p_trial_days, p_features, p_limits, p_is_active, p_is_public, p_sort_order)
    returning * into v_row;
  end if;

  insert into public.platform_audit_logs (actor_id, action, metadata)
  values (v_actor, 'plan_upsert', jsonb_build_object('planId', v_row.id, 'slug', v_row.slug, 'priceAmount', v_row.price_amount));

  return jsonb_build_object('id', v_row.id, 'slug', v_row.slug);
end;
$$;

create or replace function public.admin_list_subscriptions()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'shopId', sh.id,
        'shopName', sh.name,
        'ownerEmail', ap.email,
        'planId', ss.plan_id,
        'planName', p.name,
        'status', ss.status,
        'trialEndsAt', ss.trial_ends_at,
        'updatedAt', ss.updated_at
      ) order by ss.updated_at desc
    )
    from public.shop_subscriptions ss
    join public.shops sh on sh.id = ss.shop_id
    join public.plans p on p.id = ss.plan_id
    left join public.account_profiles ap on ap.user_id = sh.owner_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_update_subscription(
  p_shop_id uuid,
  p_plan_id uuid,
  p_status text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := (select auth.uid());
  v_prev public.shop_subscriptions%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  select * into v_prev from public.shop_subscriptions where shop_id = p_shop_id;

  update public.shop_subscriptions set
    plan_id = p_plan_id,
    status = p_status,
    updated_at = now()
  where shop_id = p_shop_id;

  insert into public.subscription_history (shop_id, from_plan_id, to_plan_id, from_status, to_status, changed_by, reason)
  values (p_shop_id, v_prev.plan_id, p_plan_id, v_prev.status, p_status, v_actor, p_reason);

  insert into public.platform_audit_logs (actor_id, target_shop_id, action, metadata)
  values (v_actor, p_shop_id, 'subscription_update', jsonb_build_object('planId', p_plan_id, 'status', p_status, 'reason', p_reason));

  return jsonb_build_object('shopId', p_shop_id, 'status', p_status);
end;
$$;

create or replace function public.admin_set_user_plan(
  p_user_id uuid,
  p_plan_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_actor uuid := (select auth.uid());
  v_plan public.plans%rowtype;
  v_email text;
  v_name text;
  v_phone text;
  v_shop_id uuid;
  v_new_sub_status text;
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  select * into v_plan from public.plans where id = p_plan_id;
  if not found then
    raise exception 'NOT_FOUND: Plan not found';
  end if;

  select email, coalesce(raw_user_meta_data->>'full_name', ''), coalesce(raw_user_meta_data->>'phone', '')
  into v_email, v_name, v_phone
  from auth.users where id = p_user_id;
  if not found then
    raise exception 'NOT_FOUND: User does not exist';
  end if;

  insert into public.account_profiles (user_id, email, full_name, phone, selected_plan_id, approval_status)
  values (
    p_user_id,
    coalesce(v_email, ''),
    coalesce(nullif(v_name, ''), split_part(coalesce(v_email, ''), '@', 1)),
    coalesce(nullif(btrim(v_phone), ''), ''),
    p_plan_id,
    'pending'
  )
  on conflict (user_id) do update set
    selected_plan_id = p_plan_id,
    updated_at = now();

  select id into v_shop_id from public.shops where owner_id = p_user_id limit 1;
  if v_shop_id is not null then
    v_new_sub_status := case when v_plan.billing_cycle = 'free' or v_plan.price_amount = 0 then 'free' else 'active' end;
    insert into public.shop_subscriptions (shop_id, plan_id, status)
    values (v_shop_id, p_plan_id, v_new_sub_status)
    on conflict (shop_id) do update set
      plan_id = p_plan_id,
      status = v_new_sub_status,
      updated_at = now();
  end if;

  insert into public.platform_audit_logs (actor_id, target_user_id, target_shop_id, action, metadata)
  values (v_actor, p_user_id, v_shop_id, 'user_plan_update', jsonb_build_object('planId', p_plan_id, 'planSlug', v_plan.slug));

  return jsonb_build_object('userId', p_user_id, 'planId', p_plan_id, 'planName', v_plan.name);
end;
$$;

create or replace function public.admin_list_audit_logs(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_super_admin() then
    raise exception 'FORBIDDEN: Super Admin access required';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', id,
        'actorId', actor_id,
        'targetUserId', target_user_id,
        'targetShopId', target_shop_id,
        'action', action,
        'metadata', metadata,
        'createdAt', created_at
      ) order by created_at desc
    )
    from (select * from public.platform_audit_logs order by created_at desc limit greatest(1, least(p_limit, 200))) sub
  ), '[]'::jsonb);
end;
$$;

-- =============================================================================
-- PettiPOS — 005 Business Plan: Loyalty, Offers, Segmentation & Analytics
-- Target: Supabase (PostgreSQL 15+). Apply after 004_saas_platform.sql.
-- =============================================================================

-- 1. Loyalty & Segmentation Settings per shop
create table if not exists public.loyalty_settings (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  enabled boolean not null default true,
  earn_amount_per_point numeric(12, 2) not null default 100 check (earn_amount_per_point > 0),
  point_value_amount numeric(12, 2) not null default 1 check (point_value_amount > 0),
  min_redeem_points integer not null default 10 check (min_redeem_points >= 1),
  regular_min_orders integer not null default 3 check (regular_min_orders >= 1),
  high_value_min_spent numeric(12, 2) not null default 5000 check (high_value_min_spent >= 0),
  inactive_days integer not null default 30 check (inactive_days >= 1),
  updated_at timestamptz not null default now()
);

-- 2. Customer Loyalty Accounts & Transactions
create table if not exists public.customer_loyalty_accounts (
  shop_id uuid not null references public.shops (id) on delete cascade,
  customer_id uuid not null,
  points_balance integer not null default 0 check (points_balance >= 0),
  lifetime_earned integer not null default 0 check (lifetime_earned >= 0),
  lifetime_redeemed integer not null default 0 check (lifetime_redeemed >= 0),
  updated_at timestamptz not null default now(),
  primary key (shop_id, customer_id),
  foreign key (customer_id, shop_id) references public.customers (id, shop_id) on delete cascade
);

create table if not exists public.loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  customer_id uuid not null,
  sale_id uuid,
  kind text not null check (kind in ('earn', 'redeem', 'refund_reverse', 'adjust')),
  points integer not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  foreign key (customer_id, shop_id) references public.customers (id, shop_id) on delete cascade
);

create index if not exists loyalty_tx_shop_customer_idx on public.loyalty_transactions (shop_id, customer_id, created_at desc);
create index if not exists loyalty_tx_sale_idx on public.loyalty_transactions (sale_id) where sale_id is not null;

-- 3. Promotional Offers
create table if not exists public.promotional_offers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  offer_type text not null check (offer_type in ('percentage', 'fixed', 'min_purchase', 'product', 'loyalty_reward')),
  discount_value numeric(12, 2) not null default 0 check (discount_value >= 0),
  min_purchase_amount numeric(12, 2) check (min_purchase_amount is null or min_purchase_amount >= 0),
  product_id uuid,
  points_cost integer check (points_cost is null or points_cost >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists promo_offers_shop_idx on public.promotional_offers (shop_id, is_active, created_at desc);

-- 4. RLS
alter table public.loyalty_settings enable row level security;
alter table public.customer_loyalty_accounts enable row level security;
alter table public.loyalty_transactions enable row level security;
alter table public.promotional_offers enable row level security;

do $$ begin
  create policy loyalty_settings_select on public.loyalty_settings for select to authenticated using (shop_id in (select public.my_shop_ids()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy customer_loyalty_select on public.customer_loyalty_accounts for select to authenticated using (shop_id in (select public.my_shop_ids()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy loyalty_tx_select on public.loyalty_transactions for select to authenticated using (shop_id in (select public.my_shop_ids()));
exception when duplicate_object then null; end $$;
do $$ begin
  create policy promo_offers_select on public.promotional_offers for select to authenticated using (shop_id in (select public.my_shop_ids()));
exception when duplicate_object then null; end $$;

revoke all on public.loyalty_settings from anon, authenticated;
grant select on public.loyalty_settings to authenticated;
revoke all on public.customer_loyalty_accounts from anon, authenticated;
grant select on public.customer_loyalty_accounts to authenticated;
revoke all on public.loyalty_transactions from anon, authenticated;
grant select on public.loyalty_transactions to authenticated;
revoke all on public.promotional_offers from anon, authenticated;
grant select on public.promotional_offers to authenticated;

-- 5. Business Plan Guard Helper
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
      and (p.slug = 'business' or p.limits->>'tier' = 'business')
  );
$$;

-- 6. Automatic Loyalty Earn & Refund Reversal Trigger on sales
create or replace function public.handle_sale_loyalty()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings public.loyalty_settings%rowtype;
  v_points integer;
  v_earned integer;
begin
  if new.customer_id is null then
    return new;
  end if;

  if not public.has_business_plan(new.shop_id) then
    return new;
  end if;

  select * into v_settings from public.loyalty_settings where shop_id = new.shop_id;
  if not found then
    -- Default rules if not yet customized
    v_settings.enabled := true;
    v_settings.earn_amount_per_point := 100;
  end if;

  if not v_settings.enabled then
    return new;
  end if;

  if tg_op = 'INSERT' and new.status = 'completed' then
    v_points := floor(new.total_amount / v_settings.earn_amount_per_point)::integer;
    if v_points > 0 then
      insert into public.customer_loyalty_accounts (shop_id, customer_id, points_balance, lifetime_earned)
      values (new.shop_id, new.customer_id, v_points, v_points)
      on conflict (shop_id, customer_id) do update set
        points_balance = public.customer_loyalty_accounts.points_balance + v_points,
        lifetime_earned = public.customer_loyalty_accounts.lifetime_earned + v_points,
        updated_at = now();

      insert into public.loyalty_transactions (shop_id, customer_id, sale_id, kind, points, description)
      values (new.shop_id, new.customer_id, new.id, 'earn', v_points, 'Earned from sale #' || new.sale_number);
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'completed' and new.status in ('refunded', 'voided') then
    select coalesce(sum(points), 0)::integer into v_earned
    from public.loyalty_transactions
    where sale_id = new.id and kind = 'earn';

    if v_earned > 0 then
      update public.customer_loyalty_accounts
      set points_balance = greatest(0, points_balance - v_earned),
          updated_at = now()
      where shop_id = new.shop_id and customer_id = new.customer_id;

      insert into public.loyalty_transactions (shop_id, customer_id, sale_id, kind, points, description)
      values (new.shop_id, new.customer_id, new.id, 'refund_reverse', -v_earned, 'Reversed due to ' || new.status || ' sale #' || new.sale_number);
    end if;
  end if;

  return new;
end;
$$;

create or replace trigger trg_sale_loyalty_earn
  after insert on public.sales
  for each row execute function public.handle_sale_loyalty();

create or replace trigger trg_sale_loyalty_reverse
  after update of status on public.sales
  for each row execute function public.handle_sale_loyalty();

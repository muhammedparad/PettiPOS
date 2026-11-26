-- =============================================================================
-- SELLO — 001 schema: tables, constraints, indexes, triggers
-- Target: Supabase (PostgreSQL 15+). Apply files in order 001 → 002 → 003.
-- Money is NUMERIC(12,2). Quantities are NUMERIC(12,3). Never floats.
-- This file is safe to re-run on an empty project; it does not drop data.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- -----------------------------------------------------------------------------
-- shops
-- -----------------------------------------------------------------------------
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  shop_type text not null default 'retail'
    check (shop_type in ('retail', 'clothing', 'grocery', 'electronics', 'pharmacy', 'stationery', 'footwear', 'other')),
  phone text check (phone is null or phone ~ '^[0-9+() -]{6,20}$'),
  currency text not null default 'INR' check (currency in ('INR', 'USD', 'AED', 'EUR', 'GBP')),
  language text not null default 'English' check (language in ('English', 'Malayalam', 'Hindi')),
  timezone text not null default 'Asia/Kolkata' check (char_length(timezone) between 1 and 64),
  stock_tracking_enabled boolean not null default false,
  barcode_enabled boolean not null default false,
  default_payment_method text not null default 'cash' check (default_payment_method in ('cash', 'upi', 'card')),
  receipt_settings jsonb not null default '{}'::jsonb check (jsonb_typeof(receipt_settings) = 'object'),
  next_sale_number integer not null default 1001 check (next_sale_number > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shops_owner_idx on public.shops (owner_id);

-- -----------------------------------------------------------------------------
-- shop_members — ownership/membership. Owner row is created with the shop.
-- -----------------------------------------------------------------------------
create table if not exists public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  unique (shop_id, user_id)
);
create index if not exists shop_members_user_idx on public.shop_members (user_id);

-- -----------------------------------------------------------------------------
-- categories
-- -----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id)
);
create unique index if not exists categories_shop_name_uniq on public.categories (shop_id, lower(btrim(name)));

-- -----------------------------------------------------------------------------
-- products — name + selling_price is enough. Stock and category are optional.
-- -----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  selling_price numeric(12, 2) not null check (selling_price >= 0),
  cost_price numeric(12, 2) check (cost_price is null or cost_price >= 0),
  category_id uuid,
  barcode text check (barcode is null or char_length(barcode) between 1 and 64),
  stock_quantity numeric(12, 3),
  stock_tracking_enabled boolean not null default false,
  unit text not null default 'pcs' check (char_length(btrim(unit)) between 1 and 12),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id),
  -- Category must belong to the same shop. Deleting a category keeps its products.
  foreign key (category_id, shop_id) references public.categories (id, shop_id) on delete set null (category_id),
  check (stock_tracking_enabled or stock_quantity is null)
);
create index if not exists products_shop_active_name_idx on public.products (shop_id, is_active, name);
create index if not exists products_shop_category_idx on public.products (shop_id, category_id);
create index if not exists products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);
create unique index if not exists products_shop_barcode_uniq on public.products (shop_id, barcode) where barcode is not null;

-- -----------------------------------------------------------------------------
-- product_variants — optional (e.g. clothing size / colour)
-- -----------------------------------------------------------------------------
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  product_id uuid not null,
  variant_name text not null default 'Variant' check (char_length(btrim(variant_name)) between 1 and 40),
  variant_value text not null check (char_length(btrim(variant_value)) between 1 and 60),
  barcode text check (barcode is null or char_length(barcode) between 1 and 64),
  price_override numeric(12, 2) check (price_override is null or price_override >= 0),
  stock_quantity numeric(12, 3),
  position smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id),
  foreign key (product_id, shop_id) references public.products (id, shop_id) on delete cascade
);
create index if not exists product_variants_product_idx on public.product_variants (product_id);
create unique index if not exists product_variants_shop_barcode_uniq on public.product_variants (shop_id, barcode) where barcode is not null;
create unique index if not exists product_variants_value_uniq
  on public.product_variants (product_id, lower(btrim(variant_name)), lower(btrim(variant_value)));

-- -----------------------------------------------------------------------------
-- customers — always optional during a sale
-- -----------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  phone text check (phone is null or phone ~ '^[0-9+() -]{6,20}$'),
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id)
);
create index if not exists customers_shop_name_idx on public.customers (shop_id, name);
create index if not exists customers_name_trgm_idx on public.customers using gin (name extensions.gin_trgm_ops);
create unique index if not exists customers_shop_phone_uniq
  on public.customers (shop_id, regexp_replace(phone, '[^0-9]', '', 'g')) where phone is not null;

-- -----------------------------------------------------------------------------
-- sales — written only by SECURITY DEFINER functions (checkout/refund/payments)
-- -----------------------------------------------------------------------------
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  sale_number integer not null check (sale_number > 0),
  customer_id uuid,
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  paid_amount numeric(12, 2) not null default 0 check (paid_amount >= 0),
  refunded_amount numeric(12, 2) not null default 0 check (refunded_amount >= 0),
  outstanding_amount numeric(12, 2) not null default 0 check (outstanding_amount >= 0),
  payment_method text not null check (payment_method in ('cash', 'upi', 'card', 'credit')),
  payment_status text not null check (payment_status in ('paid', 'partial', 'unpaid')),
  status text not null default 'completed' check (status in ('completed', 'refunded', 'voided')),
  status_reason text check (status_reason is null or char_length(status_reason) <= 200),
  refunded_at timestamptz,
  notes text check (notes is null or char_length(notes) <= 500),
  local_transaction_id uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id),
  unique (shop_id, sale_number),
  unique (shop_id, local_transaction_id),
  foreign key (customer_id, shop_id) references public.customers (id, shop_id) on delete restrict,
  check (discount_amount <= subtotal),
  check (total_amount = subtotal - discount_amount),
  check (refunded_amount <= paid_amount),
  check (
    (status = 'completed' and paid_amount <= total_amount and outstanding_amount = total_amount - paid_amount)
    or (status <> 'completed' and outstanding_amount = 0)
  ),
  check (payment_method <> 'credit' or customer_id is not null)
);
create index if not exists sales_shop_created_idx on public.sales (shop_id, created_at desc);
create index if not exists sales_shop_customer_idx on public.sales (shop_id, customer_id, created_at);
create index if not exists sales_outstanding_idx on public.sales (shop_id, customer_id) where outstanding_amount > 0;

-- -----------------------------------------------------------------------------
-- sale_items — snapshots keep history intact if products change or go away
-- -----------------------------------------------------------------------------
create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  sale_id uuid not null,
  position smallint not null default 0,
  product_id uuid,
  variant_id uuid,
  product_name_snapshot text not null,
  variant_label_snapshot text,
  unit_price_snapshot numeric(12, 2) not null check (unit_price_snapshot >= 0),
  quantity numeric(12, 3) not null check (quantity > 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  row_total numeric(12, 2) not null check (row_total >= 0),
  created_at timestamptz not null default now(),
  foreign key (sale_id, shop_id) references public.sales (id, shop_id) on delete cascade,
  foreign key (product_id, shop_id) references public.products (id, shop_id) on delete restrict,
  foreign key (variant_id, shop_id) references public.product_variants (id, shop_id) on delete restrict,
  check (row_total = round(unit_price_snapshot * quantity, 2) - discount_amount)
);
create index if not exists sale_items_sale_idx on public.sale_items (sale_id);
create index if not exists sale_items_product_idx on public.sale_items (product_id);
create index if not exists sale_items_variant_idx on public.sale_items (variant_id);

-- -----------------------------------------------------------------------------
-- payments — recorded only (no gateway). kind=refund records money returned.
-- -----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  sale_id uuid not null,
  kind text not null default 'payment' check (kind in ('payment', 'refund')),
  payment_method text not null check (payment_method in ('cash', 'upi', 'card')),
  amount numeric(12, 2) not null check (amount > 0),
  reference text check (reference is null or char_length(reference) <= 100),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (sale_id, shop_id) references public.sales (id, shop_id) on delete cascade
);
create index if not exists payments_sale_idx on public.payments (sale_id);
create index if not exists payments_shop_created_idx on public.payments (shop_id, created_at);

-- -----------------------------------------------------------------------------
-- stock_movements — every stock change, signed quantity
-- -----------------------------------------------------------------------------
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  product_id uuid not null,
  variant_id uuid,
  sale_id uuid,
  movement_type text not null check (movement_type in ('initial', 'sale', 'refund', 'adjustment', 'import')),
  quantity numeric(12, 3) not null check (quantity <> 0),
  quantity_after numeric(12, 3) not null,
  reason text check (reason is null or char_length(reason) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (product_id, shop_id) references public.products (id, shop_id) on delete cascade,
  foreign key (variant_id, shop_id) references public.product_variants (id, shop_id) on delete cascade,
  foreign key (sale_id, shop_id) references public.sales (id, shop_id) on delete restrict
);
create index if not exists stock_movements_product_idx on public.stock_movements (shop_id, product_id, created_at desc);
create index if not exists stock_movements_sale_idx on public.stock_movements (sale_id);

-- -----------------------------------------------------------------------------
-- receipt_tokens — only a SHA-256 hash of the public token is stored
-- -----------------------------------------------------------------------------
create table if not exists public.receipt_tokens (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  sale_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (sale_id, shop_id) references public.sales (id, shop_id) on delete cascade
);
create index if not exists receipt_tokens_sale_idx on public.receipt_tokens (sale_id);

-- -----------------------------------------------------------------------------
-- audit_logs — critical actions. Never stores secrets.
-- -----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_logs_shop_created_idx on public.audit_logs (shop_id, created_at desc);

-- -----------------------------------------------------------------------------
-- updated_at trigger
-- -----------------------------------------------------------------------------
create or replace function public.tg_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['shops', 'categories', 'products', 'product_variants', 'customers', 'sales'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.tg_set_updated_at()', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Barcode must be unique across products AND variants within a shop
-- -----------------------------------------------------------------------------
create or replace function public.tg_check_barcode_unique()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.barcode is null then
    return new;
  end if;
  if tg_table_name = 'products' then
    if exists (select 1 from public.product_variants v where v.shop_id = new.shop_id and v.barcode = new.barcode) then
      raise exception using errcode = 'P0001', message = 'DUPLICATE_BARCODE', hint = 'Another product already uses this barcode.';
    end if;
  else
    if exists (select 1 from public.products p where p.shop_id = new.shop_id and p.barcode = new.barcode) then
      raise exception using errcode = 'P0001', message = 'DUPLICATE_BARCODE', hint = 'Another product already uses this barcode.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists check_barcode_unique on public.products;
create trigger check_barcode_unique before insert or update of barcode on public.products
  for each row execute function public.tg_check_barcode_unique();
drop trigger if exists check_barcode_unique on public.product_variants;
create trigger check_barcode_unique before insert or update of barcode on public.product_variants
  for each row execute function public.tg_check_barcode_unique();

-- -----------------------------------------------------------------------------
-- Audit trigger for shop settings changes
-- -----------------------------------------------------------------------------
create or replace function public.tg_audit_shop_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed jsonb := '{}'::jsonb;
begin
  if new.name is distinct from old.name then changed := changed || jsonb_build_object('name', new.name); end if;
  if new.phone is distinct from old.phone then changed := changed || jsonb_build_object('phone', new.phone); end if;
  if new.currency is distinct from old.currency then changed := changed || jsonb_build_object('currency', new.currency); end if;
  if new.language is distinct from old.language then changed := changed || jsonb_build_object('language', new.language); end if;
  if new.timezone is distinct from old.timezone then changed := changed || jsonb_build_object('timezone', new.timezone); end if;
  if new.stock_tracking_enabled is distinct from old.stock_tracking_enabled then
    changed := changed || jsonb_build_object('stock_tracking_enabled', new.stock_tracking_enabled);
  end if;
  if new.barcode_enabled is distinct from old.barcode_enabled then
    changed := changed || jsonb_build_object('barcode_enabled', new.barcode_enabled);
  end if;
  if new.default_payment_method is distinct from old.default_payment_method then
    changed := changed || jsonb_build_object('default_payment_method', new.default_payment_method);
  end if;
  if new.receipt_settings is distinct from old.receipt_settings then
    changed := changed || jsonb_build_object('receipt_settings', new.receipt_settings);
  end if;
  if changed <> '{}'::jsonb then
    insert into public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, details)
    values (new.id, auth.uid(), 'shop.settings_changed', 'shop', new.id, changed);
  end if;
  return new;
end;
$$;

drop trigger if exists audit_shop_update on public.shops;
create trigger audit_shop_update after update on public.shops
  for each row execute function public.tg_audit_shop_update();

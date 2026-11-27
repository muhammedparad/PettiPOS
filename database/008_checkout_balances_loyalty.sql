-- =============================================================================
-- PettiPOS — 008 Checkout Change Flow, Two-Way Customer Balances & Loyalty Ledger
-- Target: Supabase (PostgreSQL 15+). Apply after 007_security_remediation.sql.
-- Safe & idempotent (preserves all existing data).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Schema extensions (customers.customer_code, sales change/points, obligations)
-- -----------------------------------------------------------------------------
alter table public.customers
  add column if not exists customer_code text check (customer_code is null or char_length(btrim(customer_code)) between 1 and 24);

grant insert (customer_code), update (customer_code) on table public.customers to authenticated;

create unique index if not exists customers_shop_code_uniq
  on public.customers (shop_id, lower(btrim(customer_code)))
  where customer_code is not null;

alter table public.sales
  add column if not exists amount_tendered numeric(12, 2) check (amount_tendered is null or amount_tendered >= 0),
  add column if not exists change_due numeric(12, 2) not null default 0 check (change_due >= 0),
  add column if not exists change_returned numeric(12, 2) not null default 0 check (change_returned >= 0),
  add column if not exists change_owed numeric(12, 2) not null default 0 check (change_owed >= 0),
  add column if not exists payment_confirmed boolean not null default true,
  add column if not exists points_redeemed integer not null default 0 check (points_redeemed >= 0),
  add column if not exists points_discount numeric(12, 2) not null default 0 check (points_discount >= 0);

do $$ begin
  alter table public.sales drop constraint if exists sales_outstanding_requires_customer;
  alter table public.sales add constraint sales_outstanding_requires_customer
    check (outstanding_amount = 0 or customer_id is not null);
exception when duplicate_object then null; end $$;

-- Allow 'shop_credit' in payments.payment_method
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.payments'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%payment_method%'
  loop
    execute format('alter table public.payments drop constraint %I', c.conname);
  end loop;
  alter table public.payments
    add constraint payments_payment_method_check
    check (payment_method in ('cash', 'upi', 'card', 'shop_credit'));
end $$;

-- Allow 'redeem_restore' in loyalty_transactions.kind + prevent duplicate earn/reverse per sale
do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.loyalty_transactions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table public.loyalty_transactions drop constraint %I', c.conname);
  end loop;
  alter table public.loyalty_transactions
    add constraint loyalty_transactions_kind_check
    check (kind in ('earn', 'redeem', 'refund_reverse', 'redeem_restore', 'adjust'));
end $$;

create unique index if not exists loyalty_tx_earn_sale_uniq
  on public.loyalty_transactions (shop_id, sale_id)
  where sale_id is not null and kind = 'earn';

create unique index if not exists loyalty_tx_reverse_sale_uniq
  on public.loyalty_transactions (shop_id, sale_id)
  where sale_id is not null and kind = 'refund_reverse';

create unique index if not exists loyalty_tx_redeem_restore_sale_uniq
  on public.loyalty_transactions (shop_id, sale_id)
  where sale_id is not null and kind = 'redeem_restore';

-- Dedicated ledger for "Shop owes customer" balances (unhanded change, refund credit, settlements)
create table if not exists public.customer_obligations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  customer_id uuid not null,
  sale_id uuid,
  kind text not null check (kind in ('change_owed', 'settlement', 'refund_credit', 'checkout_offset')),
  amount numeric(12, 2) not null check (amount <> 0),
  method text check (method is null or method in ('cash', 'upi', 'card', 'sale_offset')),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (customer_id, shop_id) references public.customers (id, shop_id) on delete cascade,
  foreign key (sale_id, shop_id) references public.sales (id, shop_id) on delete cascade
);

create index if not exists customer_obligations_customer_idx
  on public.customer_obligations (shop_id, customer_id, created_at desc);

alter table public.customer_obligations enable row level security;

do $$ begin
  create policy customer_obligations_select on public.customer_obligations
    for select to authenticated using (shop_id in (select public.my_shop_ids()));
exception when duplicate_object then null; end $$;

revoke all on public.customer_obligations from anon, authenticated;
grant select on public.customer_obligations to authenticated;

create or replace trigger trg_guard_free_customer_obligations
  before insert or update on public.customer_obligations
  for each row execute function public.guard_free_cloud_operational_writes();

-- -----------------------------------------------------------------------------
-- 2. Sale JSON helpers (preserving all existing fields + adding change & points)
-- -----------------------------------------------------------------------------
create or replace function public._sale_json(p_sale_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'number', s.sale_number,
    'date', s.created_at,
    'subtotal', s.subtotal,
    'discount', s.discount_amount,
    'total', s.total_amount,
    'payment', s.payment_method,
    'paidAmount', s.paid_amount,
    'refundedAmount', s.refunded_amount,
    'outstandingAmount', s.outstanding_amount,
    'amountTendered', s.amount_tendered,
    'changeDue', s.change_due,
    'changeReturned', s.change_returned,
    'changeOwed', s.change_owed,
    'paymentConfirmed', s.payment_confirmed,
    'pointsRedeemed', s.points_redeemed,
    'pointsDiscount', s.points_discount,
    'paymentStatus', s.payment_status,
    'status', s.status,
    'refundReason', s.status_reason,
    'refundedAt', s.refunded_at,
    'note', s.notes,
    'localTransactionId', s.local_transaction_id,
    'customerId', s.customer_id,
    'customer', (
      select jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone)
      from public.customers c where c.id = s.customer_id
    ),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'productId', i.product_id,
        'variantId', i.variant_id,
        'name', i.product_name_snapshot,
        'variantLabel', i.variant_label_snapshot,
        'price', i.unit_price_snapshot,
        'qty', i.quantity,
        'discount', i.discount_amount,
        'rowTotal', i.row_total
      ) order by i.position, i.created_at)
      from public.sale_items i where i.sale_id = s.id
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id,
        'kind', p.kind,
        'method', p.payment_method,
        'amount', p.amount,
        'reference', p.reference,
        'date', p.created_at
      ) order by p.created_at, p.id)
      from public.payments p where p.sale_id = s.id
    ), '[]'::jsonb)
  )
  from public.sales s
  where s.id = p_sale_id;
$$;

-- -----------------------------------------------------------------------------
-- 3. Customer JSON, Search (name, partial phone, customerCode), Detail + Obligations
-- -----------------------------------------------------------------------------
create or replace function public._customer_json(c public.customers)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'phone', c.phone,
    'customerCode', c.customer_code,
    'notes', c.notes,
    'outstanding', coalesce(agg.outstanding, 0),
    'changeOwed', greatest(0, coalesce(ob.change_owed, 0)),
    'pointsBalance', case
      when public.has_business_plan(c.shop_id) then coalesce(la.points_balance, 0)
      else null
    end,
    'totalSpent', coalesce(agg.spent, 0),
    'salesCount', coalesce(agg.cnt, 0),
    'lastPurchaseAt', agg.last_at
  )
  from (
    select sum(s.outstanding_amount) filter (where s.status = 'completed') as outstanding,
           sum(s.total_amount) filter (where s.status = 'completed') as spent,
           count(*) filter (where s.status = 'completed') as cnt,
           max(s.created_at) as last_at
    from public.sales s where s.customer_id = c.id
  ) agg
  left join (
    select coalesce(sum(o.amount), 0) as change_owed
    from public.customer_obligations o
    where o.customer_id = c.id and o.shop_id = c.shop_id
  ) ob on true
  left join public.customer_loyalty_accounts la
    on la.customer_id = c.id and la.shop_id = c.shop_id;
$$;

create or replace function public.list_customers(p_shop_id uuid, p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := public._clean_text(p_search);
  v_like text;
  v_digits text;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_items jsonb;
begin
  perform public._require_member(p_shop_id);
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_digits := nullif(regexp_replace(v_q, '[^0-9]', '', 'g'), '');
  end if;
  with filtered as (
    select c.* from public.customers c
    where c.shop_id = p_shop_id
      and (
        v_q is null
        or c.name ilike v_like
        or coalesce(c.customer_code, '') ilike v_like
        or (v_digits is not null and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%')
      )
  )
  select
    (select count(*) from filtered),
    coalesce((
      select jsonb_agg(public._customer_json(cc) order by cc.created_at desc, cc.id)
      from public.customers cc
      where cc.id in (select f.id from filtered f order by f.created_at desc, f.id limit v_limit offset v_offset)
    ), '[]'::jsonb)
  into v_total, v_items;
  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

create or replace function public.get_customer(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.customers;
begin
  select * into v_c from public.customers where id = p_customer_id;
  if not found or not public.is_shop_member(v_c.shop_id) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This customer could not be found.');
  end if;
  return jsonb_build_object(
    'customer', public._customer_json(v_c),
    'sales', coalesce((
      select jsonb_agg(public._sale_summary_json(s) order by s.created_at desc, s.id)
      from public.sales s
      where s.id in (select s2.id from public.sales s2 where s2.customer_id = p_customer_id order by s2.created_at desc, s2.id limit 100)
    ), '[]'::jsonb),
    'payments', coalesce((
      select jsonb_agg(x.j order by x.created_at desc, x.id)
      from (
        select p.id, p.created_at, jsonb_build_object(
          'id', p.id, 'saleId', p.sale_id, 'saleNumber', s.sale_number, 'kind', p.kind,
          'method', p.payment_method, 'amount', p.amount, 'reference', p.reference, 'date', p.created_at
        ) as j
        from public.payments p
        join public.sales s on s.id = p.sale_id
        where s.customer_id = p_customer_id
        order by p.created_at desc, p.id
        limit 100
      ) x
    ), '[]'::jsonb),
    'obligations', coalesce((
      select jsonb_agg(x.j order by x.created_at desc, x.id)
      from (
        select o.id, o.created_at, jsonb_build_object(
          'id', o.id, 'saleId', o.sale_id, 'saleNumber', s.sale_number, 'kind', o.kind,
          'amount', o.amount, 'method', o.method, 'note', o.note, 'date', o.created_at
        ) as j
        from public.customer_obligations o
        left join public.sales s on s.id = o.sale_id
        where o.customer_id = p_customer_id and o.shop_id = v_c.shop_id
        order by o.created_at desc, o.id
        limit 100
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Duplicate-proof Loyalty Triggers (earn, reverse on refund, restore redeemed)
-- -----------------------------------------------------------------------------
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
  v_redeemed integer;
begin
  if new.customer_id is null then
    return new;
  end if;

  if not public.has_business_plan(new.shop_id) then
    return new;
  end if;

  select * into v_settings from public.loyalty_settings where shop_id = new.shop_id;
  if not found then
    v_settings.enabled := true;
    v_settings.earn_amount_per_point := 100;
  end if;

  if tg_op = 'INSERT' and new.status = 'completed' then
    if not v_settings.enabled then
      return new;
    end if;
    -- Prevent duplicate award for the same sale
    if exists (select 1 from public.loyalty_transactions where shop_id = new.shop_id and sale_id = new.id and kind = 'earn') then
      return new;
    end if;

    v_points := floor(new.total_amount / v_settings.earn_amount_per_point)::integer;
    if v_points > 0 then
      insert into public.customer_loyalty_accounts (shop_id, customer_id, points_balance, lifetime_earned)
      values (new.shop_id, new.customer_id, v_points, v_points)
      on conflict (shop_id, customer_id) do update set
        points_balance = public.customer_loyalty_accounts.points_balance + v_points,
        lifetime_earned = public.customer_loyalty_accounts.lifetime_earned + v_points,
        updated_at = now();

      insert into public.loyalty_transactions (shop_id, customer_id, sale_id, kind, points, description)
      values (new.shop_id, new.customer_id, new.id, 'earn', v_points, 'Earned from sale #' || new.sale_number)
      on conflict do nothing;
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'completed' and new.status in ('refunded', 'voided') then
    -- Reverse earned points (once)
    if not exists (select 1 from public.loyalty_transactions where shop_id = new.shop_id and sale_id = new.id and kind = 'refund_reverse') then
      select coalesce(sum(points), 0)::integer into v_earned
      from public.loyalty_transactions
      where sale_id = new.id and kind = 'earn';

      if v_earned > 0 then
        update public.customer_loyalty_accounts
        set points_balance = greatest(0, points_balance - v_earned),
            updated_at = now()
        where shop_id = new.shop_id and customer_id = new.customer_id;

        insert into public.loyalty_transactions (shop_id, customer_id, sale_id, kind, points, description)
        values (new.shop_id, new.customer_id, new.id, 'refund_reverse', -v_earned, 'Reversed due to ' || new.status || ' sale #' || new.sale_number)
        on conflict do nothing;
      end if;
    end if;

    -- Restore points redeemed on this refunded sale (once)
    if not exists (select 1 from public.loyalty_transactions where shop_id = new.shop_id and sale_id = new.id and kind = 'redeem_restore') then
      select coalesce(sum(abs(points)), 0)::integer into v_redeemed
      from public.loyalty_transactions
      where sale_id = new.id and kind = 'redeem';

      if v_redeemed > 0 then
        insert into public.customer_loyalty_accounts (shop_id, customer_id, points_balance, lifetime_redeemed)
        values (new.shop_id, new.customer_id, v_redeemed, 0)
        on conflict (shop_id, customer_id) do update set
          points_balance = public.customer_loyalty_accounts.points_balance + v_redeemed,
          lifetime_redeemed = greatest(0, public.customer_loyalty_accounts.lifetime_redeemed - v_redeemed),
          updated_at = now();

        insert into public.loyalty_transactions (shop_id, customer_id, sale_id, kind, points, description)
        values (new.shop_id, new.customer_id, new.id, 'redeem_restore', v_redeemed, 'Restored redeemed points from ' || new.status || ' sale #' || new.sale_number)
        on conflict do nothing;
      end if;
    end if;
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Authoritative checkout_sale with tendered/change/obligations & loyalty redeem
-- -----------------------------------------------------------------------------
drop function if exists public.checkout_sale(uuid, jsonb, numeric, text, uuid, text, uuid, numeric, boolean);

create or replace function public.checkout_sale(
  p_shop_id uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_payment_method text default 'cash',
  p_customer_id uuid default null,
  p_note text default null,
  p_local_transaction_id uuid default null,
  p_expected_total numeric default null,
  p_force boolean default false,
  p_amount_paid numeric default null,
  p_amount_tendered numeric default null,
  p_change_returned numeric default null,
  p_payment_confirmed boolean default true,
  p_redeem_points integer default 0,
  p_apply_shop_credit boolean default false,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_shop public.shops;
  v_existing uuid;
  v_items jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_line record;
  v_l jsonb;
  v_price numeric(12, 2);
  v_row numeric(12, 2);
  v_available numeric;
  v_target text;
  v_subtotal numeric(12, 2) := 0;
  v_manual_discount numeric(12, 2);
  v_pts_redeemed integer := greatest(0, coalesce(p_redeem_points, 0));
  v_pts_discount numeric(12, 2) := 0;
  v_total_discount numeric(12, 2);
  v_total numeric(12, 2);
  v_shop_owes numeric(12, 2) := 0;
  v_credit_applied numeric(12, 2) := 0;
  v_payable_after_credit numeric(12, 2);
  v_tendered numeric(12, 2);
  v_paid_new numeric(12, 2);
  v_paid numeric(12, 2);
  v_outstanding numeric(12, 2);
  v_change_due numeric(12, 2) := 0;
  v_change_returned numeric(12, 2) := 0;
  v_change_owed numeric(12, 2) := 0;
  v_status text;
  v_note text := public._clean_text(p_note);
  v_ref text := public._clean_text(p_reference);
  v_sale_id uuid;
  v_sale_number integer;
  v_after numeric;
  v_force boolean := coalesce(p_force, false);
  v_confirmed boolean := coalesce(p_payment_confirmed, true);
  v_loyalty_enabled boolean := true;
  v_point_value numeric(12, 2) := 1;
  v_min_redeem integer := 10;
  v_pts_bal integer := 0;
begin
  perform public._require_member(p_shop_id);

  -- Idempotency: the same local transaction id never creates two sales.
  if p_local_transaction_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('sello-checkout:' || p_local_transaction_id::text, 0));
    select id into v_existing from public.sales
    where shop_id = p_shop_id and local_transaction_id = p_local_transaction_id;
    if v_existing is not null then
      return public._sale_json(v_existing) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  if p_payment_method is null or p_payment_method not in ('cash', 'upi', 'card', 'credit') then
    perform public._raise('VALIDATION', 'Choose a payment method.', '{"field":"payment"}');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    perform public._raise('EMPTY_CART', 'Add at least one product to the cart.');
  end if;
  if jsonb_array_length(p_items) > 200 then
    perform public._raise('VALIDATION', 'Too many lines in one sale (200 max).');
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    perform public._raise('VALIDATION', 'Keep the note under 500 characters.', '{"field":"note"}');
  end if;
  if v_ref is not null and char_length(v_ref) > 100 then
    perform public._raise('VALIDATION', 'Payment reference is too long.', '{"field":"reference"}');
  end if;

  begin
    if exists (
      select 1 from jsonb_array_elements(p_items) e
      where jsonb_typeof(e) <> 'object'
         or nullif(e->>'product_id', '') is null
         or jsonb_typeof(e->'quantity') <> 'number'
         or (e->>'quantity')::numeric <= 0
         or (e->>'quantity')::numeric > 100000
         or (e->>'quantity')::numeric <> round((e->>'quantity')::numeric, 3)
    ) then
      perform public._raise('VALIDATION', 'Cart contains an invalid quantity.');
    end if;
    select jsonb_agg(jsonb_build_object('pos', pos, 'product_id', product_id, 'variant_id', variant_id, 'quantity', quantity) order by pos)
      into v_items
    from (
      select (e.elem->>'product_id')::uuid as product_id,
             nullif(e.elem->>'variant_id', '')::uuid as variant_id,
             sum((e.elem->>'quantity')::numeric) as quantity,
             min(e.ord) as pos
      from jsonb_array_elements(p_items) with ordinality as e(elem, ord)
      group by 1, 2
    ) g;
  exception
    when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
      perform public._raise('VALIDATION', 'Cart contains invalid items.');
  end;

  -- Lock the shop row: serialises sale numbering and stock decisions per shop.
  select * into v_shop from public.shops where id = p_shop_id for update;

  -- Lock referenced product and variant rows in a stable order (no deadlocks).
  perform 1 from public.products p
  where p.shop_id = p_shop_id and p.id in (select (x->>'product_id')::uuid from jsonb_array_elements(v_items) x)
  order by p.id for update;
  perform 1 from public.product_variants v
  where v.shop_id = p_shop_id and v.id in (select nullif(x->>'variant_id', '')::uuid from jsonb_array_elements(v_items) x)
  order by v.id for update;

  for v_line in
    select i.pos, i.product_id, i.variant_id, i.quantity,
           p.id as p_id, p.name as p_name, p.is_active as p_active, p.selling_price,
           p.stock_tracking_enabled as p_track, p.stock_quantity as p_stock,
           v.id as v_id, v.product_id as v_product_id, v.variant_value, v.is_active as v_active,
           v.price_override, v.stock_quantity as v_stock,
           exists (select 1 from public.product_variants vv where vv.product_id = i.product_id and vv.is_active) as has_variants
    from jsonb_to_recordset(v_items) as i(pos integer, product_id uuid, variant_id uuid, quantity numeric)
    left join public.products p on p.id = i.product_id and p.shop_id = p_shop_id
    left join public.product_variants v on v.id = i.variant_id and v.shop_id = p_shop_id
    order by i.pos
  loop
    if v_line.p_id is null or not v_line.p_active then
      perform public._raise('PRODUCT_UNAVAILABLE',
        coalesce(v_line.p_name, 'A product') || ' is no longer available.',
        jsonb_build_object('productId', v_line.product_id));
    end if;
    if v_line.variant_id is not null and (v_line.v_id is null or v_line.v_product_id <> v_line.p_id or not v_line.v_active) then
      perform public._raise('PRODUCT_UNAVAILABLE', v_line.p_name || ' (this option) is no longer available.',
        jsonb_build_object('productId', v_line.product_id, 'variantId', v_line.variant_id));
    end if;
    if v_line.variant_id is null and v_line.has_variants then
      perform public._raise('VARIANT_REQUIRED', 'Choose an option for ' || v_line.p_name || '.',
        jsonb_build_object('productId', v_line.product_id));
    end if;

    v_price := coalesce(v_line.price_override, v_line.selling_price);
    v_row := round(v_price * v_line.quantity, 2);
    v_subtotal := v_subtotal + v_row;

    v_target := null;
    if v_shop.stock_tracking_enabled and v_line.p_track then
      if v_line.variant_id is not null and v_line.v_stock is not null then
        v_target := 'variant';
        v_available := v_line.v_stock;
      else
        v_target := 'product';
        v_available := coalesce(v_line.p_stock, 0);
      end if;
      if v_available < v_line.quantity and not v_force then
        perform public._raise('INSUFFICIENT_STOCK',
          case when v_available <= 0 then v_line.p_name || ' is out of stock.'
               else 'Only ' || trim_scale(v_available)::text || ' left of ' || v_line.p_name || '.' end,
          jsonb_build_object('productId', v_line.product_id, 'variantId', v_line.variant_id, 'available', v_available));
      end if;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'pos', v_line.pos,
      'product_id', v_line.product_id,
      'variant_id', v_line.variant_id,
      'name', v_line.p_name,
      'variant_label', v_line.variant_value,
      'price', v_price,
      'quantity', v_line.quantity,
      'row_total', v_row,
      'target', v_target
    );
  end loop;

  v_manual_discount := coalesce(p_discount, 0);
  if v_manual_discount < 0 or v_manual_discount <> round(v_manual_discount, 2) or v_manual_discount > v_subtotal then
    perform public._raise('INVALID_DISCOUNT', 'Discount must be between 0 and the subtotal.',
      jsonb_build_object('subtotal', v_subtotal));
  end if;

  if p_customer_id is not null then
    perform 1 from public.customers c where c.id = p_customer_id and c.shop_id = p_shop_id for update;
    if not found then
      perform public._raise('CUSTOMER_NOT_FOUND', 'This customer no longer exists.');
    end if;
  end if;

  -- Optional Business-plan loyalty redemption during checkout
  if v_pts_redeemed > 0 then
    if not public.has_business_plan(p_shop_id) then
      perform public._raise('PLAN_REQUIRED_BUSINESS', 'Loyalty redemption requires the Business plan.');
    end if;
    if p_customer_id is null then
      perform public._raise('CUSTOMER_REQUIRED', 'Select a customer to redeem loyalty points.');
    end if;
    select enabled, point_value_amount, min_redeem_points
    into v_loyalty_enabled, v_point_value, v_min_redeem
    from public.loyalty_settings where shop_id = p_shop_id;
    v_loyalty_enabled := coalesce(v_loyalty_enabled, true);
    v_point_value := coalesce(v_point_value, 1);
    v_min_redeem := coalesce(v_min_redeem, 10);

    if not v_loyalty_enabled then
      perform public._raise('VALIDATION', 'Loyalty program is currently paused in settings.');
    end if;
    if v_pts_redeemed < v_min_redeem then
      perform public._raise('VALIDATION', 'Minimum ' || v_min_redeem || ' points required to redeem.');
    end if;

    select points_balance into v_pts_bal
    from public.customer_loyalty_accounts
    where shop_id = p_shop_id and customer_id = p_customer_id
    for update;
    if v_pts_bal is null or v_pts_bal < v_pts_redeemed then
      perform public._raise('VALIDATION', 'Insufficient loyalty points balance.');
    end if;

    v_pts_discount := least(v_subtotal - v_manual_discount, round(v_pts_redeemed * v_point_value, 2));
    if v_pts_discount <= 0 then
      perform public._raise('VALIDATION', 'Bill remaining total is already zero.');
    end if;
  end if;

  v_total_discount := v_manual_discount + v_pts_discount;
  v_total := v_subtotal - v_total_discount;

  if p_expected_total is not null and not v_force and p_expected_total <> v_total then
    perform public._raise('PRICE_CHANGED', 'Prices changed since this cart was built. Please review the cart.',
      jsonb_build_object('expected', p_expected_total, 'actual', v_total));
  end if;

  if p_payment_method = 'credit' and p_customer_id is null then
    perform public._raise('CUSTOMER_REQUIRED', 'Credit needs a customer. Add one to the cart.');
  end if;

  -- Lock & compute available shop-owes-customer balance if requested
  if coalesce(p_apply_shop_credit, false) and p_customer_id is not null and v_total > 0 then
    perform 1 from public.customer_obligations o
    where o.shop_id = p_shop_id and o.customer_id = p_customer_id
    for update;
    select greatest(0, coalesce(sum(o.amount), 0)) into v_shop_owes
    from public.customer_obligations o
    where o.shop_id = p_shop_id and o.customer_id = p_customer_id;
    v_credit_applied := least(v_shop_owes, v_total);
  end if;

  v_payable_after_credit := v_total - v_credit_applied;

  -- Payment tendered / paid / change / obligation math
  if p_payment_method = 'credit' then
    v_tendered := 0;
    v_paid_new := 0;
  else
    v_tendered := coalesce(p_amount_tendered, p_amount_paid, v_payable_after_credit);
    if v_tendered < 0 or not public._valid_money(v_tendered) then
      perform public._raise('VALIDATION', 'Enter a valid amount paid.', '{"field":"amountPaid"}');
    end if;

    if p_payment_method in ('upi', 'card') then
      if v_tendered > v_payable_after_credit then
        perform public._raise('VALIDATION', 'UPI/Card paid amount cannot exceed the total due.', '{"field":"amountPaid"}');
      end if;
      if v_tendered > 0 and not v_confirmed then
        perform public._raise('VALIDATION', 'Please confirm the UPI or Card payment before completing.', '{"field":"paymentConfirmed"}');
      end if;
      v_paid_new := v_tendered;
    else
      -- Cash: supports partial payment (< due) OR over-tendered with explicit change calculation
      v_paid_new := least(v_payable_after_credit, v_tendered);
      if v_tendered > v_payable_after_credit then
        v_change_due := v_tendered - v_payable_after_credit;
        v_change_returned := round(greatest(0, coalesce(p_change_returned, v_change_due)), 2);
        if v_change_returned > v_change_due then
          perform public._raise('VALIDATION', 'Change returned cannot exceed change due.', '{"field":"changeReturned"}');
        end if;
        v_change_owed := v_change_due - v_change_returned;
        if v_change_owed > 0 and p_customer_id is null then
          perform public._raise('CUSTOMER_REQUIRED', 'Link a customer to save unhanded change on their account.');
        end if;
      end if;
    end if;
  end if;

  v_paid := v_credit_applied + v_paid_new;
  v_outstanding := v_total - v_paid;
  if v_outstanding > 0 and p_customer_id is null then
    perform public._raise('CUSTOMER_REQUIRED', 'Partial or unpaid sales require a customer account.');
  end if;

  v_status := case when v_paid >= v_total then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end;

  update public.shops set next_sale_number = next_sale_number + 1
  where id = p_shop_id
  returning next_sale_number - 1 into v_sale_number;

  insert into public.sales (
    shop_id, sale_number, customer_id, subtotal, discount_amount, total_amount, paid_amount,
    outstanding_amount, payment_method, payment_status, status, notes, local_transaction_id, created_by,
    amount_tendered, change_due, change_returned, change_owed, payment_confirmed, points_redeemed, points_discount
  ) values (
    p_shop_id, v_sale_number, p_customer_id, v_subtotal, v_total_discount, v_total, v_paid,
    v_outstanding, p_payment_method, v_status, 'completed', v_note, p_local_transaction_id, v_uid,
    v_tendered, v_change_due, v_change_returned, v_change_owed, v_confirmed, v_pts_redeemed, v_pts_discount
  ) returning id into v_sale_id;

  for v_l in select * from jsonb_array_elements(v_lines) loop
    insert into public.sale_items (
      shop_id, sale_id, position, product_id, variant_id, product_name_snapshot, variant_label_snapshot,
      unit_price_snapshot, quantity, discount_amount, row_total
    ) values (
      p_shop_id, v_sale_id, (v_l->>'pos')::smallint, (v_l->>'product_id')::uuid, nullif(v_l->>'variant_id', '')::uuid,
      v_l->>'name', v_l->>'variant_label', (v_l->>'price')::numeric, (v_l->>'quantity')::numeric, 0, (v_l->>'row_total')::numeric
    );

    if v_l->>'target' = 'variant' then
      update public.product_variants set stock_quantity = stock_quantity - (v_l->>'quantity')::numeric
      where id = (v_l->>'variant_id')::uuid
      returning stock_quantity into v_after;
    elsif v_l->>'target' = 'product' then
      update public.products set stock_quantity = coalesce(stock_quantity, 0) - (v_l->>'quantity')::numeric
      where id = (v_l->>'product_id')::uuid
      returning stock_quantity into v_after;
    end if;
    if v_l->>'target' is not null then
      if v_after < 0 and not v_force then
        perform public._raise('INSUFFICIENT_STOCK', 'Not enough stock left of ' || (v_l->>'name') || '.',
          jsonb_build_object('productId', v_l->>'product_id', 'variantId', v_l->>'variant_id'));
      end if;
      insert into public.stock_movements (shop_id, product_id, variant_id, sale_id, movement_type, quantity, quantity_after, reason, created_by)
      values (p_shop_id, (v_l->>'product_id')::uuid, nullif(v_l->>'variant_id', '')::uuid, v_sale_id, 'sale',
              -((v_l->>'quantity')::numeric), v_after, 'Sale #' || v_sale_number, v_uid);
    end if;
  end loop;

  if v_paid_new > 0 then
    insert into public.payments (shop_id, sale_id, kind, payment_method, amount, reference, created_by)
    values (p_shop_id, v_sale_id, 'payment', p_payment_method, v_paid_new, v_ref, v_uid);
  end if;

  if v_credit_applied > 0 then
    insert into public.payments (shop_id, sale_id, kind, payment_method, amount, reference, created_by)
    values (p_shop_id, v_sale_id, 'payment', 'shop_credit', v_credit_applied, 'Applied owed change/credit', v_uid);

    insert into public.customer_obligations (shop_id, customer_id, sale_id, kind, amount, method, note, created_by)
    values (p_shop_id, p_customer_id, v_sale_id, 'checkout_offset', -v_credit_applied, 'sale_offset', 'Applied on sale #' || v_sale_number, v_uid);
  end if;

  if v_change_owed > 0 then
    insert into public.customer_obligations (shop_id, customer_id, sale_id, kind, amount, method, note, created_by)
    values (p_shop_id, p_customer_id, v_sale_id, 'change_owed', v_change_owed, 'cash', 'Unhanded change on sale #' || v_sale_number, v_uid);
  end if;

  if v_pts_redeemed > 0 then
    update public.customer_loyalty_accounts
    set points_balance = points_balance - v_pts_redeemed,
        lifetime_redeemed = lifetime_redeemed + v_pts_redeemed,
        updated_at = now()
    where shop_id = p_shop_id and customer_id = p_customer_id;

    insert into public.loyalty_transactions (shop_id, customer_id, sale_id, kind, points, description)
    values (p_shop_id, p_customer_id, v_sale_id, 'redeem', -v_pts_redeemed, 'Redeemed on sale #' || v_sale_number);
  end if;

  perform public._audit(p_shop_id, 'sale.completed', 'sale', v_sale_id, jsonb_build_object(
    'number', v_sale_number, 'total', v_total, 'paid', v_paid, 'outstanding', v_outstanding,
    'changeOwed', v_change_owed, 'pointsRedeemed', v_pts_redeemed, 'payment', p_payment_method, 'forced', v_force,
    'offline', p_local_transaction_id is not null and v_force
  ));

  return public._sale_json(v_sale_id) || jsonb_build_object('duplicate', false);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Settle "Shop owes customer" obligation (hand over owed change/credit)
-- -----------------------------------------------------------------------------
create or replace function public.settle_customer_obligation(
  p_customer_id uuid,
  p_amount numeric,
  p_method text default 'cash',
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers;
  v_owed numeric(12, 2);
  v_note text := coalesce(nullif(public._clean_text(p_note), ''), 'Change handed over');
begin
  select * into v_customer from public.customers where id = p_customer_id for update;
  if not found or not public.is_shop_member(v_customer.shop_id) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This customer could not be found.');
  end if;

  if coalesce(p_method, '') not in ('cash', 'upi', 'card') then
    perform public._raise('VALIDATION', 'Choose Cash, UPI or Card.', '{"field":"method"}');
  end if;
  if p_amount is null or p_amount <= 0 or not public._valid_money(p_amount) then
    perform public._raise('VALIDATION', 'Enter a valid settlement amount.', '{"field":"amount"}');
  end if;

  perform 1 from public.customer_obligations o
  where o.shop_id = v_customer.shop_id and o.customer_id = p_customer_id
  for update;

  select greatest(0, coalesce(sum(o.amount), 0)) into v_owed
  from public.customer_obligations o
  where o.shop_id = v_customer.shop_id and o.customer_id = p_customer_id;

  if v_owed = 0 then
    perform public._raise('NOTHING_DUE', 'Shop does not owe anything to ' || v_customer.name || '.');
  end if;
  if p_amount > v_owed then
    perform public._raise('OVERPAYMENT', 'Shop only owes ' || v_owed || ' to ' || v_customer.name || '.',
      jsonb_build_object('changeOwed', v_owed));
  end if;

  insert into public.customer_obligations (shop_id, customer_id, kind, amount, method, note, created_by)
  values (v_customer.shop_id, p_customer_id, 'settlement', -p_amount, p_method, left(v_note, 200), auth.uid());

  perform public._audit(v_customer.shop_id, 'obligation.settled', 'customer', p_customer_id,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'note', v_note));

  return jsonb_build_object('changeOwed', v_owed - p_amount, 'settled', p_amount);
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Business Plan: Manual Points Adjustment with Mandatory Reason & Audit Trail
-- -----------------------------------------------------------------------------
create or replace function public.adjust_customer_points(
  p_shop_id uuid,
  p_customer_id uuid,
  p_points_delta integer,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_bal integer := 0;
  v_next integer;
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id and shop_id = p_shop_id) then
    raise exception 'CUSTOMER_NOT_FOUND';
  end if;
  if p_points_delta is null or p_points_delta = 0 or abs(p_points_delta) > 1000000 then
    raise exception 'VALIDATION: Enter a non-zero points adjustment';
  end if;
  if char_length(v_reason) < 2 or char_length(v_reason) > 200 then
    raise exception 'VALIDATION: Reason is required (2-200 characters)';
  end if;

  insert into public.customer_loyalty_accounts (shop_id, customer_id, points_balance)
  values (p_shop_id, p_customer_id, 0)
  on conflict (shop_id, customer_id) do nothing;

  select points_balance into v_bal
  from public.customer_loyalty_accounts
  where shop_id = p_shop_id and customer_id = p_customer_id
  for update;

  v_next := v_bal + p_points_delta;
  if v_next < 0 then
    raise exception 'VALIDATION: Points balance cannot become negative';
  end if;

  update public.customer_loyalty_accounts
  set points_balance = v_next,
      lifetime_earned = lifetime_earned + case when p_points_delta > 0 then p_points_delta else 0 end,
      lifetime_redeemed = lifetime_redeemed + case when p_points_delta < 0 then abs(p_points_delta) else 0 end,
      updated_at = now()
  where shop_id = p_shop_id and customer_id = p_customer_id;

  insert into public.loyalty_transactions (shop_id, customer_id, kind, points, description)
  values (p_shop_id, p_customer_id, 'adjust', p_points_delta, 'Adjustment: ' || v_reason);

  insert into public.platform_audit_logs (actor_id, target_shop_id, action, metadata)
  values ((select auth.uid()), p_shop_id, 'loyalty_points_adjusted',
    jsonb_build_object('customerId', p_customer_id, 'delta', p_points_delta, 'reason', v_reason, 'newBalance', v_next));

  return jsonb_build_object('pointsBalance', v_next, 'delta', p_points_delta);
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Core Business Loyalty & Offer Query/Config RPCs (idempotent definitions)
-- -----------------------------------------------------------------------------
create or replace function public.get_loyalty_settings(p_shop_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_s public.loyalty_settings%rowtype;
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
  select * into v_s from public.loyalty_settings where shop_id = p_shop_id;
  return jsonb_build_object(
    'shopId', p_shop_id,
    'enabled', coalesce(v_s.enabled, true),
    'earnAmountPerPoint', coalesce(v_s.earn_amount_per_point, 100),
    'pointValueAmount', coalesce(v_s.point_value_amount, 1),
    'minRedeemPoints', coalesce(v_s.min_redeem_points, 10),
    'regularMinOrders', coalesce(v_s.regular_min_orders, 3),
    'highValueMinSpent', coalesce(v_s.high_value_min_spent, 5000),
    'inactiveDays', coalesce(v_s.inactive_days, 30)
  );
end;
$$;

create or replace function public.upsert_loyalty_settings(
  p_shop_id uuid,
  p_enabled boolean,
  p_earn_amount numeric,
  p_point_value numeric,
  p_min_redeem integer,
  p_regular_orders integer,
  p_high_value numeric,
  p_inactive_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_shop_owner(p_shop_id) then raise exception 'FORBIDDEN: Owner required'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;
  if p_earn_amount is null or p_earn_amount <= 0 then raise exception 'VALIDATION: Earn amount must be positive'; end if;
  if p_point_value is null or p_point_value <= 0 then raise exception 'VALIDATION: Point value must be positive'; end if;
  if p_min_redeem is null or p_min_redeem < 1 then raise exception 'VALIDATION: Minimum redeem points must be at least 1'; end if;
  if p_regular_orders is null or p_regular_orders < 1 then raise exception 'VALIDATION: Regular orders must be at least 1'; end if;
  if p_high_value is null or p_high_value < 0 then raise exception 'VALIDATION: High-value threshold cannot be negative'; end if;
  if p_inactive_days is null or p_inactive_days < 1 then raise exception 'VALIDATION: Inactive days must be at least 1'; end if;

  insert into public.loyalty_settings (
    shop_id, enabled, earn_amount_per_point, point_value_amount,
    min_redeem_points, regular_min_orders, high_value_min_spent, inactive_days, updated_at
  ) values (
    p_shop_id, coalesce(p_enabled, true), round(p_earn_amount, 2), round(p_point_value, 2),
    p_min_redeem, p_regular_orders, round(p_high_value, 2), p_inactive_days, now()
  )
  on conflict (shop_id) do update set
    enabled = excluded.enabled,
    earn_amount_per_point = excluded.earn_amount_per_point,
    point_value_amount = excluded.point_value_amount,
    min_redeem_points = excluded.min_redeem_points,
    regular_min_orders = excluded.regular_min_orders,
    high_value_min_spent = excluded.high_value_min_spent,
    inactive_days = excluded.inactive_days,
    updated_at = now();

  return public.get_loyalty_settings(p_shop_id);
end;
$$;

create or replace function public.list_loyalty_customers(p_shop_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_reg_orders integer := 3;
  v_high_spent numeric := 5000;
  v_inactive_days integer := 30;
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;

  select regular_min_orders, high_value_min_spent, inactive_days
  into v_reg_orders, v_high_spent, v_inactive_days
  from public.loyalty_settings where shop_id = p_shop_id;
  v_reg_orders := coalesce(v_reg_orders, 3);
  v_high_spent := coalesce(v_high_spent, 5000);
  v_inactive_days := coalesce(v_inactive_days, 30);

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'name', c.name,
        'phone', c.phone,
        'pointsBalance', coalesce(la.points_balance, 0),
        'lifetimeEarned', coalesce(la.lifetime_earned, 0),
        'lifetimeRedeemed', coalesce(la.lifetime_redeemed, 0),
        'totalSpent', coalesce(agg.spent, 0),
        'purchasesCount', coalesce(agg.cnt, 0),
        'lastPurchaseAt', agg.last_at,
        'segment', case
          when coalesce(agg.spent, 0) >= v_high_spent and v_high_spent > 0 then 'High-value'
          when agg.last_at is not null and agg.last_at < now() - make_interval(days => v_inactive_days) then 'Inactive'
          when coalesce(agg.cnt, 0) >= v_reg_orders then 'Regulars'
          else 'New'
        end
      )
      order by coalesce(la.points_balance, 0) desc, coalesce(agg.spent, 0) desc, c.created_at desc
    )
    from public.customers c
    left join public.customer_loyalty_accounts la on la.shop_id = c.shop_id and la.customer_id = c.id
    left join lateral (
      select sum(s.total_amount) filter (where s.status = 'completed') as spent,
             count(*) filter (where s.status = 'completed') as cnt,
             max(s.created_at) filter (where s.status = 'completed') as last_at
      from public.sales s where s.customer_id = c.id and s.shop_id = c.shop_id
    ) agg on true
    where c.shop_id = p_shop_id
  ), '[]'::jsonb);
end;
$$;

create or replace function public.list_promotional_offers(p_shop_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_shop_member(p_shop_id) then raise exception 'FORBIDDEN'; end if;
  if not public.has_business_plan(p_shop_id) then raise exception 'PLAN_REQUIRED_BUSINESS'; end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'name', o.name,
        'offerType', o.offer_type,
        'discountValue', o.discount_value,
        'minPurchaseAmount', o.min_purchase_amount,
        'productId', o.product_id,
        'pointsCost', o.points_cost,
        'isActive', o.is_active,
        'createdAt', o.created_at
      )
      order by o.created_at desc
    )
    from public.promotional_offers o
    where o.shop_id = p_shop_id
  ), '[]'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 9. Privilege Lockdown on New & Updated Functions
-- -----------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'checkout_sale', 'list_customers', 'get_customer',
        'settle_customer_obligation', 'adjust_customer_points', 'handle_sale_loyalty',
        'get_loyalty_settings', 'upsert_loyalty_settings', 'list_loyalty_customers',
        'list_promotional_offers'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

grant execute on function public.checkout_sale(
  uuid, jsonb, numeric, text, uuid, text, uuid, numeric, boolean,
  numeric, numeric, numeric, boolean, integer, boolean, text
) to authenticated;
grant execute on function public.list_customers(uuid, text, integer, integer) to authenticated;
grant execute on function public.get_customer(uuid) to authenticated;
grant execute on function public.settle_customer_obligation(uuid, numeric, text, text) to authenticated;
grant execute on function public.adjust_customer_points(uuid, uuid, integer, text) to authenticated;
grant execute on function public.get_loyalty_settings(uuid) to authenticated;
grant execute on function public.upsert_loyalty_settings(uuid, boolean, numeric, numeric, integer, integer, numeric, integer) to authenticated;
grant execute on function public.list_loyalty_customers(uuid) to authenticated;
grant execute on function public.list_promotional_offers(uuid) to authenticated;

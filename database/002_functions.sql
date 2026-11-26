-- =============================================================================
-- SELLO — 002 functions: helpers, JSON builders and authoritative RPCs
-- Every RPC is SECURITY DEFINER with an empty search_path, verifies auth.uid()
-- and shop membership itself, and runs as one transaction (all-or-nothing).
-- Errors are raised with SQLSTATE P0001, message = stable error code,
-- hint = human message, detail = optional JSON.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Error helper
-- -----------------------------------------------------------------------------
create or replace function public._raise(p_code text, p_hint text default null, p_detail jsonb default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = 'P0001', message = p_code, hint = coalesce(p_hint, ''), detail = coalesce(p_detail::text, '');
end;
$$;

-- -----------------------------------------------------------------------------
-- Membership helpers (used by RLS policies and RPCs)
-- -----------------------------------------------------------------------------
create or replace function public.my_shop_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.shop_id from public.shop_members m where m.user_id = auth.uid();
$$;

create or replace function public.is_shop_member(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.shop_members m where m.shop_id = p_shop_id and m.user_id = auth.uid());
$$;

create or replace function public.is_shop_owner(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shop_members m where m.shop_id = p_shop_id and m.user_id = auth.uid() and m.role = 'owner'
  );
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
  if p_shop_id is null or not public.is_shop_member(p_shop_id) then
    perform public._raise('FORBIDDEN', 'You do not have access to this shop.');
  end if;
end;
$$;

create or replace function public._valid_money(p numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null and p >= 0 and p <= 9999999999.99 and p = round(p, 2);
$$;

create or replace function public._valid_qty(p numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null and p >= 0 and p <= 999999999.999 and p = round(p, 3);
$$;

create or replace function public._clean_text(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), '');
$$;

create or replace function public._audit(p_shop_id uuid, p_action text, p_entity_type text, p_entity_id uuid, p_details jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (shop_id, actor_id, action, entity_type, entity_id, details)
  values (p_shop_id, auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb));
$$;

-- -----------------------------------------------------------------------------
-- JSON builders (shape matches the frontend domain types)
-- -----------------------------------------------------------------------------
create or replace function public._shop_json(s public.shops)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'name', s.name,
    'shopType', s.shop_type,
    'phone', s.phone,
    'currency', s.currency,
    'language', s.language,
    'timezone', s.timezone,
    'trackStock', s.stock_tracking_enabled,
    'useBarcode', s.barcode_enabled,
    'defaultPayment', s.default_payment_method,
    'receiptSettings', s.receipt_settings
  );
$$;

create or replace function public._product_json(p public.products)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'name', p.name,
    'price', p.selling_price,
    'costPrice', p.cost_price,
    'categoryId', p.category_id,
    'barcode', p.barcode,
    'stock', p.stock_quantity,
    'trackStock', p.stock_tracking_enabled,
    'unit', p.unit,
    'active', p.is_active,
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id,
        'name', v.variant_name,
        'value', v.variant_value,
        'barcode', v.barcode,
        'priceOverride', v.price_override,
        'stock', v.stock_quantity
      ) order by v.position, v.created_at, v.variant_value)
      from public.product_variants v
      where v.product_id = p.id and v.is_active
    ), '[]'::jsonb)
  );
$$;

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

create or replace function public._sale_summary_json(s public.sales)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'number', s.sale_number,
    'date', s.created_at,
    'total', s.total_amount,
    'payment', s.payment_method,
    'paymentStatus', s.payment_status,
    'outstandingAmount', s.outstanding_amount,
    'status', s.status,
    'customerId', s.customer_id,
    'customerName', (select c.name from public.customers c where c.id = s.customer_id)
  );
$$;

-- -----------------------------------------------------------------------------
-- Shop: read, create (with owner membership), update (owner only)
-- -----------------------------------------------------------------------------
create or replace function public.get_my_shop()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
  end if;
  select jsonb_build_object('role', m.role, 'shop', public._shop_json(s))
    into v_result
  from public.shop_members m
  join public.shops s on s.id = m.shop_id
  where m.user_id = auth.uid()
  order by (m.role = 'owner') desc, m.created_at
  limit 1;
  return v_result;
end;
$$;

create or replace function public._valid_timezone(p_tz text)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_tz is null or char_length(p_tz) > 64 then
    return false;
  end if;
  perform now() at time zone p_tz;
  return true;
exception when others then
  return false;
end;
$$;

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
  -- Serialise per user so a double-submit cannot create two shops.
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

create or replace function public.update_shop(p_shop_id uuid, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop public.shops;
  v_name text;
  v_phone text;
  v_footer text;
  v_settings jsonb;
begin
  perform public._require_member(p_shop_id);
  if not public.is_shop_owner(p_shop_id) then
    perform public._raise('FORBIDDEN', 'Only the shop owner can change settings.');
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    perform public._raise('VALIDATION', 'Nothing to update.');
  end if;

  select * into v_shop from public.shops where id = p_shop_id for update;

  if p_patch ? 'name' then
    v_name := public._clean_text(p_patch->>'name');
    if v_name is null or char_length(v_name) > 80 then
      perform public._raise('VALIDATION', 'Enter your shop name (up to 80 characters).', '{"field":"name"}');
    end if;
    v_shop.name := v_name;
  end if;
  if p_patch ? 'phone' then
    v_phone := public._clean_text(p_patch->>'phone');
    if v_phone is not null and v_phone !~ '^[0-9+() -]{6,20}$' then
      perform public._raise('VALIDATION', 'Enter a valid phone number.', '{"field":"phone"}');
    end if;
    v_shop.phone := v_phone;
  end if;
  if p_patch ? 'currency' then
    if coalesce(p_patch->>'currency', '') not in ('INR', 'USD', 'AED', 'EUR', 'GBP') then
      perform public._raise('VALIDATION', 'Choose a supported currency.', '{"field":"currency"}');
    end if;
    v_shop.currency := p_patch->>'currency';
  end if;
  if p_patch ? 'language' then
    if coalesce(p_patch->>'language', '') not in ('English', 'Malayalam', 'Hindi') then
      perform public._raise('VALIDATION', 'Choose a supported language.', '{"field":"language"}');
    end if;
    v_shop.language := p_patch->>'language';
  end if;
  if p_patch ? 'timezone' then
    if not public._valid_timezone(p_patch->>'timezone') then
      perform public._raise('VALIDATION', 'Unknown time zone.', '{"field":"timezone"}');
    end if;
    v_shop.timezone := p_patch->>'timezone';
  end if;
  if p_patch ? 'trackStock' then
    if jsonb_typeof(p_patch->'trackStock') <> 'boolean' then
      perform public._raise('VALIDATION', 'Invalid stock tracking setting.');
    end if;
    v_shop.stock_tracking_enabled := (p_patch->>'trackStock')::boolean;
  end if;
  if p_patch ? 'useBarcode' then
    if jsonb_typeof(p_patch->'useBarcode') <> 'boolean' then
      perform public._raise('VALIDATION', 'Invalid barcode setting.');
    end if;
    v_shop.barcode_enabled := (p_patch->>'useBarcode')::boolean;
  end if;
  if p_patch ? 'defaultPayment' then
    if coalesce(p_patch->>'defaultPayment', '') not in ('cash', 'upi', 'card') then
      perform public._raise('VALIDATION', 'Choose Cash, UPI or Card as the default.', '{"field":"defaultPayment"}');
    end if;
    v_shop.default_payment_method := p_patch->>'defaultPayment';
  end if;
  if p_patch ? 'receiptSettings' then
    if jsonb_typeof(p_patch->'receiptSettings') <> 'object' then
      perform public._raise('VALIDATION', 'Invalid receipt settings.');
    end if;
    v_footer := public._clean_text(p_patch->'receiptSettings'->>'footer');
    if v_footer is not null and char_length(v_footer) > 120 then
      perform public._raise('VALIDATION', 'Keep the receipt message under 120 characters.', '{"field":"receiptFooter"}');
    end if;
    v_settings := jsonb_build_object(
      'footer', v_footer,
      'showPhone', coalesce((p_patch->'receiptSettings'->>'showPhone')::boolean, true)
    );
    v_shop.receipt_settings := v_settings;
  end if;

  update public.shops set
    name = v_shop.name,
    phone = v_shop.phone,
    currency = v_shop.currency,
    language = v_shop.language,
    timezone = v_shop.timezone,
    stock_tracking_enabled = v_shop.stock_tracking_enabled,
    barcode_enabled = v_shop.barcode_enabled,
    default_payment_method = v_shop.default_payment_method,
    receipt_settings = v_shop.receipt_settings
  where id = p_shop_id
  returning * into v_shop;

  return public._shop_json(v_shop);
end;
$$;

-- -----------------------------------------------------------------------------
-- Products
-- -----------------------------------------------------------------------------
create or replace function public.list_products(
  p_shop_id uuid,
  p_search text default null,
  p_category_id uuid default null,
  p_include_inactive boolean default false,
  p_limit integer default 1000,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_q text := public._clean_text(p_search);
  v_like text;
  v_limit integer := least(greatest(coalesce(p_limit, 1000), 1), 2000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_items jsonb;
begin
  perform public._require_member(p_shop_id);
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtered as (
    select p.*
    from public.products p
    where p.shop_id = p_shop_id
      and (coalesce(p_include_inactive, false) or p.is_active)
      and (p_category_id is null or p.category_id = p_category_id)
      and (
        v_q is null
        or p.name ilike v_like
        or p.barcode = v_q
        or exists (select 1 from public.product_variants v where v.product_id = p.id and v.is_active and v.barcode = v_q)
      )
  )
  select
    (select count(*) from filtered),
    coalesce((
      select jsonb_agg(public._product_json(pp) order by pp.created_at desc, pp.id)
      from public.products pp
      where pp.id in (select f.id from filtered f order by f.created_at desc, f.id limit v_limit offset v_offset)
    ), '[]'::jsonb)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

create or replace function public.find_by_barcode(p_shop_id uuid, p_barcode text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := btrim(coalesce(p_barcode, ''));
  v_product public.products;
  v_variant_id uuid;
begin
  perform public._require_member(p_shop_id);
  if v_code = '' then
    return null;
  end if;
  select p.* into v_product from public.products p
  where p.shop_id = p_shop_id and p.is_active and p.barcode = v_code;
  if found then
    return jsonb_build_object('product', public._product_json(v_product), 'variantId', null);
  end if;
  select v.id into v_variant_id
  from public.product_variants v
  join public.products p on p.id = v.product_id
  where v.shop_id = p_shop_id and v.is_active and p.is_active and v.barcode = v_code;
  if v_variant_id is not null then
    select p.* into v_product from public.products p
    join public.product_variants v on v.product_id = p.id
    where v.id = v_variant_id;
    return jsonb_build_object('product', public._product_json(v_product), 'variantId', v_variant_id);
  end if;
  return null;
end;
$$;

-- Product create/update including optional variants and stock, atomically.
create or replace function public.save_product(p_shop_id uuid, p_product jsonb, p_variants jsonb default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_old public.products;
  v_new public.products;
  v_name text;
  v_price numeric;
  v_cost numeric;
  v_category uuid;
  v_barcode text;
  v_unit text;
  v_track boolean;
  v_stock numeric;
  v_delta numeric;
  v_variant jsonb;
  v_vid uuid;
  v_vold public.product_variants;
  v_vvalue text;
  v_vname text;
  v_vbarcode text;
  v_vprice numeric;
  v_vstock numeric;
  v_keep uuid[] := '{}';
  v_pos integer := 0;
  v_constraint text;
begin
  perform public._require_member(p_shop_id);
  if p_product is null or jsonb_typeof(p_product) <> 'object' then
    perform public._raise('VALIDATION', 'Product details are missing.');
  end if;

  v_name := public._clean_text(p_product->>'name');
  if v_name is null or char_length(v_name) > 120 then
    perform public._raise('VALIDATION', 'Enter a product name (up to 120 characters).', '{"field":"name"}');
  end if;
  begin
    v_price := (p_product->>'price')::numeric;
    v_cost := nullif(p_product->>'costPrice', '')::numeric;
    v_stock := nullif(p_product->>'stock', '')::numeric;
    v_id := nullif(p_product->>'id', '')::uuid;
    v_category := nullif(p_product->>'categoryId', '')::uuid;
  exception when others then
    perform public._raise('VALIDATION', 'Some product values are not valid.');
  end;
  if not public._valid_money(v_price) then
    perform public._raise('VALIDATION', 'Enter a valid selling price.', '{"field":"price"}');
  end if;
  if v_cost is not null and not public._valid_money(v_cost) then
    perform public._raise('VALIDATION', 'Enter a valid cost price.', '{"field":"costPrice"}');
  end if;
  if v_category is not null and not exists (
    select 1 from public.categories c where c.id = v_category and c.shop_id = p_shop_id
  ) then
    perform public._raise('CATEGORY_NOT_FOUND', 'That category no longer exists.', '{"field":"categoryId"}');
  end if;
  v_barcode := public._clean_text(p_product->>'barcode');
  if v_barcode is not null and char_length(v_barcode) > 64 then
    perform public._raise('VALIDATION', 'Barcode is too long.', '{"field":"barcode"}');
  end if;
  v_unit := coalesce(public._clean_text(p_product->>'unit'), 'pcs');
  if char_length(v_unit) > 12 then
    perform public._raise('VALIDATION', 'Unit is too long.', '{"field":"unit"}');
  end if;
  v_track := v_stock is not null;
  if v_track and not public._valid_qty(v_stock) then
    perform public._raise('VALIDATION', 'Stock must be zero or more.', '{"field":"stock"}');
  end if;

  if v_id is null then
    insert into public.products (shop_id, name, selling_price, cost_price, category_id, barcode, unit, stock_tracking_enabled, stock_quantity)
    values (p_shop_id, v_name, v_price, v_cost, v_category, v_barcode, v_unit, v_track, v_stock)
    returning * into v_new;
    if v_track and v_stock <> 0 then
      insert into public.stock_movements (shop_id, product_id, movement_type, quantity, quantity_after, reason, created_by)
      values (p_shop_id, v_new.id, 'initial', v_stock, v_stock, 'Opening stock', auth.uid());
    end if;
    perform public._audit(p_shop_id, 'product.created', 'product', v_new.id, jsonb_build_object('name', v_name, 'price', v_price));
  else
    select * into v_old from public.products where id = v_id and shop_id = p_shop_id for update;
    if not found then
      perform public._raise('NOT_FOUND', 'This product no longer exists.');
    end if;
    update public.products set
      name = v_name,
      selling_price = v_price,
      cost_price = v_cost,
      category_id = v_category,
      barcode = v_barcode,
      unit = v_unit,
      is_active = true,
      stock_tracking_enabled = v_track,
      stock_quantity = case when v_track then v_stock else null end
    where id = v_id
    returning * into v_new;
    if v_track then
      v_delta := v_stock - coalesce(case when v_old.stock_tracking_enabled then v_old.stock_quantity end, 0);
      if v_delta <> 0 then
        insert into public.stock_movements (shop_id, product_id, movement_type, quantity, quantity_after, reason, created_by)
        values (
          p_shop_id, v_id,
          case when v_old.stock_tracking_enabled then 'adjustment' else 'initial' end,
          v_delta, v_stock, 'Updated in product form', auth.uid()
        );
      end if;
    end if;
    perform public._audit(p_shop_id, 'product.updated', 'product', v_id, jsonb_strip_nulls(jsonb_build_object(
      'name', case when v_old.name is distinct from v_name then v_name end,
      'price_from', case when v_old.selling_price is distinct from v_price then v_old.selling_price end,
      'price_to', case when v_old.selling_price is distinct from v_price then v_price end
    )));
  end if;

  -- Variants: null means "leave variants unchanged".
  if p_variants is not null then
    if jsonb_typeof(p_variants) <> 'array' or jsonb_array_length(p_variants) > 100 then
      perform public._raise('VALIDATION', 'Too many variants (100 max).');
    end if;
    for v_variant in select * from jsonb_array_elements(p_variants) loop
      v_pos := v_pos + 1;
      v_vvalue := public._clean_text(v_variant->>'value');
      v_vname := coalesce(public._clean_text(v_variant->>'name'), 'Variant');
      v_vbarcode := public._clean_text(v_variant->>'barcode');
      begin
        v_vid := nullif(v_variant->>'id', '')::uuid;
        v_vprice := nullif(v_variant->>'priceOverride', '')::numeric;
        v_vstock := nullif(v_variant->>'stock', '')::numeric;
      exception when others then
        perform public._raise('VALIDATION', 'Some variant values are not valid.');
      end;
      if v_vvalue is null or char_length(v_vvalue) > 60 or char_length(v_vname) > 40 then
        perform public._raise('VALIDATION', 'Each variant needs a name such as “M” or “Blue”.', '{"field":"variants"}');
      end if;
      if v_vprice is not null and not public._valid_money(v_vprice) then
        perform public._raise('VALIDATION', 'Enter a valid variant price.', '{"field":"variants"}');
      end if;
      if v_vbarcode is not null and char_length(v_vbarcode) > 64 then
        perform public._raise('VALIDATION', 'Variant barcode is too long.', '{"field":"variants"}');
      end if;
      if v_vstock is not null and not public._valid_qty(v_vstock) then
        perform public._raise('VALIDATION', 'Variant stock must be zero or more.', '{"field":"variants"}');
      end if;
      if not v_new.stock_tracking_enabled then
        v_vstock := null;
      end if;

      if v_vid is not null then
        select * into v_vold from public.product_variants where id = v_vid and product_id = v_new.id for update;
        if not found then
          perform public._raise('NOT_FOUND', 'A variant was removed by someone else. Reload and try again.');
        end if;
        update public.product_variants set
          variant_name = v_vname, variant_value = v_vvalue, barcode = v_vbarcode,
          price_override = v_vprice, stock_quantity = v_vstock, is_active = true, position = v_pos
        where id = v_vid;
        v_delta := coalesce(v_vstock, 0) - coalesce(v_vold.stock_quantity, 0);
        if v_vstock is not null and v_delta <> 0 then
          insert into public.stock_movements (shop_id, product_id, variant_id, movement_type, quantity, quantity_after, reason, created_by)
          values (p_shop_id, v_new.id, v_vid, case when v_vold.stock_quantity is null then 'initial' else 'adjustment' end,
                  v_delta, v_vstock, 'Updated in product form', auth.uid());
        end if;
      else
        insert into public.product_variants (shop_id, product_id, variant_name, variant_value, barcode, price_override, stock_quantity, position)
        values (p_shop_id, v_new.id, v_vname, v_vvalue, v_vbarcode, v_vprice, v_vstock, v_pos)
        returning id into v_vid;
        if v_vstock is not null and v_vstock <> 0 then
          insert into public.stock_movements (shop_id, product_id, variant_id, movement_type, quantity, quantity_after, reason, created_by)
          values (p_shop_id, v_new.id, v_vid, 'initial', v_vstock, v_vstock, 'Opening stock', auth.uid());
        end if;
      end if;
      v_keep := v_keep || v_vid;
    end loop;

    -- Removed variants: delete if never sold, otherwise deactivate to keep history.
    update public.product_variants v set is_active = false
    where v.product_id = v_new.id and not (v.id = any (v_keep)) and v.is_active
      and exists (select 1 from public.sale_items i where i.variant_id = v.id);
    delete from public.product_variants v
    where v.product_id = v_new.id and not (v.id = any (v_keep))
      and not exists (select 1 from public.sale_items i where i.variant_id = v.id);
  end if;

  select * into v_new from public.products where id = v_new.id;
  return public._product_json(v_new);
exception
  when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint like '%barcode%' then
      perform public._raise('DUPLICATE_BARCODE', 'Another product already uses this barcode.', '{"field":"barcode"}');
    elsif v_constraint like '%variants_value%' then
      perform public._raise('DUPLICATE_VARIANT', 'Two variants have the same name.', '{"field":"variants"}');
    end if;
    raise;
end;
$$;

create or replace function public.delete_product(p_product_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
begin
  select * into v_product from public.products where id = p_product_id for update;
  if not found or not public.is_shop_member(v_product.shop_id) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This product no longer exists.');
  end if;
  if exists (select 1 from public.sale_items i where i.product_id = p_product_id) then
    update public.products set is_active = false where id = p_product_id;
    update public.product_variants set is_active = false where product_id = p_product_id;
    perform public._audit(v_product.shop_id, 'product.deactivated', 'product', p_product_id, jsonb_build_object('name', v_product.name));
    return 'deactivated';
  end if;
  delete from public.products where id = p_product_id;
  perform public._audit(v_product.shop_id, 'product.deleted', 'product', p_product_id, jsonb_build_object('name', v_product.name));
  return 'deleted';
end;
$$;

create or replace function public.adjust_stock(
  p_product_id uuid,
  p_variant_id uuid,
  p_mode text,
  p_quantity numeric,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_variant public.product_variants;
  v_old numeric;
  v_new numeric;
  v_reason text := public._clean_text(p_reason);
begin
  select * into v_product from public.products where id = p_product_id for update;
  if not found or not public.is_shop_member(v_product.shop_id) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This product no longer exists.');
  end if;
  if coalesce(p_mode, '') not in ('set', 'delta') then
    perform public._raise('VALIDATION', 'Choose how to adjust stock.');
  end if;
  if p_quantity is null or p_quantity <> round(p_quantity, 3) or abs(p_quantity) > 999999999 then
    perform public._raise('VALIDATION', 'Enter a valid quantity.', '{"field":"quantity"}');
  end if;
  if v_reason is not null and char_length(v_reason) > 200 then
    perform public._raise('VALIDATION', 'Keep the reason under 200 characters.', '{"field":"reason"}');
  end if;

  if p_variant_id is not null then
    select * into v_variant from public.product_variants where id = p_variant_id and product_id = p_product_id for update;
    if not found then
      perform public._raise('NOT_FOUND', 'This variant no longer exists.');
    end if;
    v_old := coalesce(v_variant.stock_quantity, 0);
  else
    v_old := coalesce(case when v_product.stock_tracking_enabled then v_product.stock_quantity end, 0);
  end if;

  v_new := case when p_mode = 'set' then p_quantity else v_old + p_quantity end;
  if v_new < 0 then
    perform public._raise('INVALID_STOCK', 'Stock cannot go below zero.', jsonb_build_object('current', v_old));
  end if;

  if not v_product.stock_tracking_enabled then
    update public.products set stock_tracking_enabled = true, stock_quantity = case when p_variant_id is null then v_new else 0 end
    where id = p_product_id;
  elsif p_variant_id is null then
    update public.products set stock_quantity = v_new where id = p_product_id;
  end if;
  if p_variant_id is not null then
    update public.product_variants set stock_quantity = v_new where id = p_variant_id;
  end if;

  if v_new <> v_old then
    insert into public.stock_movements (shop_id, product_id, variant_id, movement_type, quantity, quantity_after, reason, created_by)
    values (v_product.shop_id, p_product_id, p_variant_id, 'adjustment', v_new - v_old, v_new, v_reason, auth.uid());
    perform public._audit(v_product.shop_id, 'stock.adjusted', 'product', p_product_id,
      jsonb_build_object('variant_id', p_variant_id, 'from', v_old, 'to', v_new, 'reason', v_reason));
  end if;

  select * into v_product from public.products where id = p_product_id;
  return public._product_json(v_product);
end;
$$;

create or replace function public.list_stock_movements(p_product_id uuid, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_shop uuid;
begin
  select shop_id into v_shop from public.products where id = p_product_id;
  if v_shop is null or not public.is_shop_member(v_shop) then
    perform public._raise('NOT_FOUND', 'This product no longer exists.');
  end if;
  return coalesce((
    select jsonb_agg(row_json order by created_at desc)
    from (
      select m.created_at, jsonb_build_object(
        'id', m.id,
        'type', m.movement_type,
        'quantity', m.quantity,
        'quantityAfter', m.quantity_after,
        'reason', m.reason,
        'variantId', m.variant_id,
        'variantLabel', (select v.variant_value from public.product_variants v where v.id = m.variant_id),
        'saleNumber', (select s.sale_number from public.sales s where s.id = m.sale_id),
        'date', m.created_at
      ) as row_json
      from public.stock_movements m
      where m.product_id = p_product_id
      order by m.created_at desc, m.id
      limit least(greatest(coalesce(p_limit, 20), 1), 200)
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.product_stats(p_product_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_shop uuid;
  v_units numeric;
  v_revenue numeric;
begin
  select shop_id into v_shop from public.products where id = p_product_id;
  if v_shop is null or not public.is_shop_member(v_shop) then
    perform public._raise('NOT_FOUND', 'This product no longer exists.');
  end if;
  select coalesce(sum(i.quantity), 0), coalesce(sum(i.row_total), 0)
    into v_units, v_revenue
  from public.sale_items i
  join public.sales s on s.id = i.sale_id
  where i.product_id = p_product_id and s.status = 'completed';
  return jsonb_build_object('unitsSold', v_units, 'revenue', v_revenue);
end;
$$;

-- -----------------------------------------------------------------------------
-- Checkout — the only way a sale is created. Atomic, idempotent, authoritative.
-- p_items: [{ "product_id": uuid, "variant_id": uuid|null, "quantity": number }]
-- -----------------------------------------------------------------------------
create or replace function public.checkout_sale(
  p_shop_id uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_payment_method text default 'cash',
  p_customer_id uuid default null,
  p_note text default null,
  p_local_transaction_id uuid default null,
  p_expected_total numeric default null,
  p_force boolean default false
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
  v_discount numeric(12, 2);
  v_total numeric(12, 2);
  v_paid numeric(12, 2);
  v_status text;
  v_note text := public._clean_text(p_note);
  v_sale_id uuid;
  v_sale_number integer;
  v_after numeric;
  v_force boolean := coalesce(p_force, false);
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

  -- Resolve authoritative prices and validate availability/stock.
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

  v_discount := coalesce(p_discount, 0);
  if v_discount < 0 or v_discount <> round(v_discount, 2) or v_discount > v_subtotal then
    perform public._raise('INVALID_DISCOUNT', 'Discount must be between 0 and the subtotal.',
      jsonb_build_object('subtotal', v_subtotal));
  end if;
  v_total := v_subtotal - v_discount;

  if p_expected_total is not null and not v_force and p_expected_total <> v_total then
    perform public._raise('PRICE_CHANGED', 'Prices changed since this cart was built. Please review the cart.',
      jsonb_build_object('expected', p_expected_total, 'actual', v_total));
  end if;

  if p_customer_id is not null and not exists (
    select 1 from public.customers c where c.id = p_customer_id and c.shop_id = p_shop_id
  ) then
    perform public._raise('CUSTOMER_NOT_FOUND', 'This customer no longer exists.');
  end if;
  if p_payment_method = 'credit' and p_customer_id is null then
    perform public._raise('CUSTOMER_REQUIRED', 'Credit needs a customer. Add one to the cart.');
  end if;

  v_paid := case when p_payment_method = 'credit' then 0 else v_total end;
  v_status := case when v_paid >= v_total then 'paid' when v_paid > 0 then 'partial' else 'unpaid' end;

  update public.shops set next_sale_number = next_sale_number + 1
  where id = p_shop_id
  returning next_sale_number - 1 into v_sale_number;

  insert into public.sales (
    shop_id, sale_number, customer_id, subtotal, discount_amount, total_amount, paid_amount,
    outstanding_amount, payment_method, payment_status, status, notes, local_transaction_id, created_by
  ) values (
    p_shop_id, v_sale_number, p_customer_id, v_subtotal, v_discount, v_total, v_paid,
    v_total - v_paid, p_payment_method, v_status, 'completed', v_note, p_local_transaction_id, v_uid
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
      -- Re-check after the decrement: covers several lines drawing on one product's stock.
      if v_after < 0 and not v_force then
        perform public._raise('INSUFFICIENT_STOCK', 'Not enough stock left of ' || (v_l->>'name') || '.',
          jsonb_build_object('productId', v_l->>'product_id', 'variantId', v_l->>'variant_id'));
      end if;
      insert into public.stock_movements (shop_id, product_id, variant_id, sale_id, movement_type, quantity, quantity_after, reason, created_by)
      values (p_shop_id, (v_l->>'product_id')::uuid, nullif(v_l->>'variant_id', '')::uuid, v_sale_id, 'sale',
              -((v_l->>'quantity')::numeric), v_after, 'Sale #' || v_sale_number, v_uid);
    end if;
  end loop;

  if v_paid > 0 then
    insert into public.payments (shop_id, sale_id, kind, payment_method, amount, created_by)
    values (p_shop_id, v_sale_id, 'payment', p_payment_method, v_paid, v_uid);
  end if;

  perform public._audit(p_shop_id, 'sale.completed', 'sale', v_sale_id, jsonb_build_object(
    'number', v_sale_number, 'total', v_total, 'payment', p_payment_method, 'forced', v_force,
    'offline', p_local_transaction_id is not null and v_force
  ));

  return public._sale_json(v_sale_id) || jsonb_build_object('duplicate', false);
end;
$$;

-- -----------------------------------------------------------------------------
-- Sales: list, detail
-- -----------------------------------------------------------------------------
create or replace function public.list_sales(
  p_shop_id uuid,
  p_search text default null,
  p_range text default 'all',
  p_payment_method text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_from timestamptz;
  v_q text := public._clean_text(replace(coalesce(p_search, ''), '#', ''));
  v_like text;
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer;
  v_items jsonb;
begin
  perform public._require_member(p_shop_id);
  select timezone into v_tz from public.shops where id = p_shop_id;
  v_from := case coalesce(p_range, 'all')
    when 'today' then ((now() at time zone v_tz)::date)::timestamp at time zone v_tz
    when 'week' then now() - interval '7 days'
    else null
  end;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with filtered as (
    select s.*
    from public.sales s
    left join public.customers c on c.id = s.customer_id
    where s.shop_id = p_shop_id
      and (v_from is null or s.created_at >= v_from)
      and (p_payment_method is null or s.payment_method = p_payment_method)
      and (v_q is null or s.sale_number::text like v_like or c.name ilike v_like)
  )
  select
    (select count(*) from filtered),
    coalesce((
      select jsonb_agg(public._sale_summary_json(ss) order by ss.created_at desc, ss.id)
      from public.sales ss
      where ss.id in (select f.id from filtered f order by f.created_at desc, f.id limit v_limit offset v_offset)
    ), '[]'::jsonb)
  into v_total, v_items;

  return jsonb_build_object('total', v_total, 'items', v_items);
end;
$$;

create or replace function public.get_sale(p_sale_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_shop uuid;
begin
  select shop_id into v_shop from public.sales where id = p_sale_id;
  if v_shop is null or not public.is_shop_member(v_shop) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This sale could not be found.');
  end if;
  return public._sale_json(p_sale_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Refund / void — never deletes; records refund payments and restocks.
-- -----------------------------------------------------------------------------
create or replace function public.refund_sale(p_sale_id uuid, p_reason text, p_restock boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales;
  v_reason text := public._clean_text(p_reason);
  v_pay record;
  v_mov record;
  v_after numeric;
  v_new_status text;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found or not public.is_shop_member(v_sale.shop_id) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This sale could not be found.');
  end if;
  if v_sale.status <> 'completed' then
    perform public._raise('ALREADY_REFUNDED', 'This sale was already refunded.');
  end if;
  if v_reason is null or char_length(v_reason) > 200 then
    perform public._raise('VALIDATION', 'Enter a reason (up to 200 characters).', '{"field":"reason"}');
  end if;

  for v_pay in
    select payment_method, sum(case when kind = 'payment' then amount else -amount end) as net
    from public.payments where sale_id = p_sale_id
    group by payment_method
    having sum(case when kind = 'payment' then amount else -amount end) > 0
    order by payment_method
  loop
    insert into public.payments (shop_id, sale_id, kind, payment_method, amount, reference, created_by)
    values (v_sale.shop_id, p_sale_id, 'refund', v_pay.payment_method, v_pay.net, left('Refund: ' || v_reason, 100), auth.uid());
  end loop;

  v_new_status := case when v_sale.paid_amount > 0 then 'refunded' else 'voided' end;
  update public.sales set
    status = v_new_status,
    refunded_amount = paid_amount,
    outstanding_amount = 0,
    status_reason = v_reason,
    refunded_at = now()
  where id = p_sale_id;

  if coalesce(p_restock, true) then
    for v_mov in
      select * from public.stock_movements where sale_id = p_sale_id and movement_type = 'sale' order by product_id, variant_id
    loop
      v_after := null;
      if v_mov.variant_id is not null then
        update public.product_variants set stock_quantity = stock_quantity - v_mov.quantity
        where id = v_mov.variant_id and stock_quantity is not null
        returning stock_quantity into v_after;
      else
        update public.products set stock_quantity = coalesce(stock_quantity, 0) - v_mov.quantity
        where id = v_mov.product_id and stock_tracking_enabled
        returning stock_quantity into v_after;
      end if;
      if v_after is not null then
        insert into public.stock_movements (shop_id, product_id, variant_id, sale_id, movement_type, quantity, quantity_after, reason, created_by)
        values (v_sale.shop_id, v_mov.product_id, v_mov.variant_id, p_sale_id, 'refund', -v_mov.quantity, v_after,
                'Refund of sale #' || v_sale.sale_number, auth.uid());
      end if;
    end loop;
  end if;

  perform public._audit(v_sale.shop_id, 'sale.' || v_new_status, 'sale', p_sale_id, jsonb_build_object(
    'number', v_sale.sale_number, 'reason', v_reason, 'refunded_amount', v_sale.paid_amount, 'restock', coalesce(p_restock, true)
  ));
  return public._sale_json(p_sale_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Payments against outstanding (credit) balances
-- -----------------------------------------------------------------------------
create or replace function public.record_sale_payment(p_sale_id uuid, p_amount numeric, p_method text, p_reference text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales;
  v_ref text := public._clean_text(p_reference);
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found or not public.is_shop_member(v_sale.shop_id) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This sale could not be found.');
  end if;
  if v_sale.status <> 'completed' then
    perform public._raise('SALE_CLOSED', 'Payments cannot be added to a refunded sale.');
  end if;
  if coalesce(p_method, '') not in ('cash', 'upi', 'card') then
    perform public._raise('VALIDATION', 'Choose Cash, UPI or Card.', '{"field":"method"}');
  end if;
  if p_amount is null or p_amount <= 0 or not public._valid_money(p_amount) then
    perform public._raise('VALIDATION', 'Enter a valid amount.', '{"field":"amount"}');
  end if;
  if p_amount > v_sale.outstanding_amount then
    perform public._raise('OVERPAYMENT', 'Only ' || v_sale.outstanding_amount || ' is due on this sale.',
      jsonb_build_object('outstanding', v_sale.outstanding_amount));
  end if;
  if v_ref is not null and char_length(v_ref) > 100 then
    perform public._raise('VALIDATION', 'Reference is too long.', '{"field":"reference"}');
  end if;

  insert into public.payments (shop_id, sale_id, kind, payment_method, amount, reference, created_by)
  values (v_sale.shop_id, p_sale_id, 'payment', p_method, p_amount, v_ref, auth.uid());
  update public.sales set
    paid_amount = paid_amount + p_amount,
    outstanding_amount = outstanding_amount - p_amount,
    payment_status = case when outstanding_amount - p_amount = 0 then 'paid' else 'partial' end
  where id = p_sale_id;
  perform public._audit(v_sale.shop_id, 'payment.recorded', 'sale', p_sale_id,
    jsonb_build_object('number', v_sale.sale_number, 'amount', p_amount, 'method', p_method));
  return public._sale_json(p_sale_id);
end;
$$;

create or replace function public.record_customer_payment(p_customer_id uuid, p_amount numeric, p_method text, p_reference text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers;
  v_due numeric(12, 2);
  v_left numeric(12, 2);
  v_take numeric(12, 2);
  v_sale record;
  v_alloc jsonb := '[]'::jsonb;
  v_ref text := public._clean_text(p_reference);
begin
  select * into v_customer from public.customers where id = p_customer_id;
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
    perform public._raise('VALIDATION', 'Enter a valid amount.', '{"field":"amount"}');
  end if;

  -- Lock the customer's open sales oldest-first, then allocate FIFO.
  perform 1 from public.sales s
  where s.customer_id = p_customer_id and s.status = 'completed' and s.outstanding_amount > 0
  order by s.created_at, s.id for update;
  select coalesce(sum(outstanding_amount), 0) into v_due
  from public.sales where customer_id = p_customer_id and status = 'completed' and outstanding_amount > 0;
  if v_due = 0 then
    perform public._raise('NOTHING_DUE', v_customer.name || ' has nothing outstanding.');
  end if;
  if p_amount > v_due then
    perform public._raise('OVERPAYMENT', 'Only ' || v_due || ' is outstanding for ' || v_customer.name || '.',
      jsonb_build_object('outstanding', v_due));
  end if;

  v_left := p_amount;
  for v_sale in
    select id, sale_number, outstanding_amount from public.sales
    where customer_id = p_customer_id and status = 'completed' and outstanding_amount > 0
    order by created_at, id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, v_sale.outstanding_amount);
    insert into public.payments (shop_id, sale_id, kind, payment_method, amount, reference, created_by)
    values (v_customer.shop_id, v_sale.id, 'payment', p_method, v_take, v_ref, auth.uid());
    update public.sales set
      paid_amount = paid_amount + v_take,
      outstanding_amount = outstanding_amount - v_take,
      payment_status = case when outstanding_amount - v_take = 0 then 'paid' else 'partial' end
    where id = v_sale.id;
    v_alloc := v_alloc || jsonb_build_object('saleId', v_sale.id, 'saleNumber', v_sale.sale_number, 'amount', v_take);
    v_left := v_left - v_take;
  end loop;

  perform public._audit(v_customer.shop_id, 'payment.recorded', 'customer', p_customer_id,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'allocations', v_alloc));
  return jsonb_build_object('allocations', v_alloc, 'outstanding', v_due - p_amount);
end;
$$;

-- -----------------------------------------------------------------------------
-- Customers: list with balances, detail with history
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
    'notes', c.notes,
    'outstanding', coalesce(agg.outstanding, 0),
    'totalSpent', coalesce(agg.spent, 0),
    'salesCount', coalesce(agg.cnt, 0),
    'lastPurchaseAt', agg.last_at
  )
  from (
    select sum(s.outstanding_amount) filter (where s.status = 'completed') as outstanding,
           sum(s.total_amount) filter (where s.status = 'completed') as spent,
           count(*) as cnt,
           max(s.created_at) as last_at
    from public.sales s where s.customer_id = c.id
  ) agg;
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
      and (v_q is null or c.name ilike v_like
           or (v_digits is not null and regexp_replace(coalesce(c.phone, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'))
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
    ), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Receipt links — random 192-bit token, only its SHA-256 hash is stored
-- -----------------------------------------------------------------------------
create or replace function public.create_receipt_token(p_sale_id uuid, p_ttl_days integer default 90)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop uuid;
  v_token text;
  v_expires timestamptz;
begin
  select shop_id into v_shop from public.sales where id = p_sale_id;
  if v_shop is null or not public.is_shop_member(v_shop) then
    if auth.uid() is null then
      perform public._raise('UNAUTHENTICATED', 'Please sign in again.');
    end if;
    perform public._raise('NOT_FOUND', 'This sale could not be found.');
  end if;
  if p_ttl_days is null or p_ttl_days < 1 or p_ttl_days > 365 then
    perform public._raise('VALIDATION', 'Link lifetime must be 1 to 365 days.');
  end if;
  v_token := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_');
  v_expires := now() + make_interval(days => p_ttl_days);
  insert into public.receipt_tokens (shop_id, sale_id, token_hash, expires_at, created_by)
  values (v_shop, p_sale_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), v_expires, auth.uid());
  return jsonb_build_object('token', v_token, 'expiresAt', v_expires);
end;
$$;

create or replace function public.revoke_receipt_tokens(p_sale_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shop uuid;
  v_count integer;
begin
  select shop_id into v_shop from public.sales where id = p_sale_id;
  if v_shop is null or not public.is_shop_member(v_shop) then
    perform public._raise('NOT_FOUND', 'This sale could not be found.');
  end if;
  update public.receipt_tokens set revoked_at = now() where sale_id = p_sale_id and revoked_at is null;
  get diagnostics v_count = row_count;
  perform public._audit(v_shop, 'receipt.links_revoked', 'sale', p_sale_id, jsonb_build_object('count', v_count));
  return v_count;
end;
$$;

-- Public, anonymous receipt view. Returns only what a printed receipt shows.
create or replace function public.get_public_receipt(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sale_id uuid;
  v_sale public.sales;
  v_shop public.shops;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32}$' then
    return null;
  end if;
  select t.sale_id into v_sale_id
  from public.receipt_tokens t
  where t.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and t.revoked_at is null
    and t.expires_at > now();
  if v_sale_id is null then
    return null;
  end if;
  select * into v_sale from public.sales where id = v_sale_id;
  select * into v_shop from public.shops where id = v_sale.shop_id;
  return jsonb_build_object(
    'shop', jsonb_build_object(
      'name', v_shop.name,
      'phone', case when coalesce((v_shop.receipt_settings->>'showPhone')::boolean, true) then v_shop.phone end,
      'currency', v_shop.currency,
      'footer', v_shop.receipt_settings->>'footer'
    ),
    'sale', jsonb_build_object(
      'number', v_sale.sale_number,
      'date', v_sale.created_at,
      'status', v_sale.status,
      'subtotal', v_sale.subtotal,
      'discount', v_sale.discount_amount,
      'total', v_sale.total_amount,
      'payment', v_sale.payment_method,
      'paidAmount', v_sale.paid_amount,
      'outstandingAmount', v_sale.outstanding_amount,
      'paymentStatus', v_sale.payment_status,
      'customerName', (select c.name from public.customers c where c.id = v_sale.customer_id),
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object(
          'name', i.product_name_snapshot,
          'variantLabel', i.variant_label_snapshot,
          'price', i.unit_price_snapshot,
          'qty', i.quantity,
          'rowTotal', i.row_total
        ) order by i.position, i.created_at)
        from public.sale_items i where i.sale_id = v_sale.id
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Daily summary — shop-local day boundaries, payment totals from payment records
-- -----------------------------------------------------------------------------
create or replace function public.daily_summary(p_shop_id uuid, p_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_day date;
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  perform public._require_member(p_shop_id);
  select timezone into v_tz from public.shops where id = p_shop_id;
  v_day := coalesce(p_date, (now() at time zone v_tz)::date);
  v_start := v_day::timestamp at time zone v_tz;
  v_end := (v_day + 1)::timestamp at time zone v_tz;

  select jsonb_build_object(
    'date', v_day,
    'timezone', v_tz,
    'salesCount', (select count(*) from public.sales s where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= v_start and s.created_at < v_end),
    'totalSales', (select coalesce(sum(s.total_amount), 0) from public.sales s where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= v_start and s.created_at < v_end),
    'itemsSold', (select coalesce(sum(i.quantity), 0) from public.sale_items i join public.sales s on s.id = i.sale_id
                  where s.shop_id = p_shop_id and s.status = 'completed' and s.created_at >= v_start and s.created_at < v_end),
    'cash', (select coalesce(sum(p.amount), 0) from public.payments p where p.shop_id = p_shop_id and p.kind = 'payment' and p.payment_method = 'cash' and p.created_at >= v_start and p.created_at < v_end),
    'upi', (select coalesce(sum(p.amount), 0) from public.payments p where p.shop_id = p_shop_id and p.kind = 'payment' and p.payment_method = 'upi' and p.created_at >= v_start and p.created_at < v_end),
    'card', (select coalesce(sum(p.amount), 0) from public.payments p where p.shop_id = p_shop_id and p.kind = 'payment' and p.payment_method = 'card' and p.created_at >= v_start and p.created_at < v_end),
    'credit', (select coalesce(sum(s.total_amount), 0) from public.sales s where s.shop_id = p_shop_id and s.status = 'completed' and s.payment_method = 'credit' and s.created_at >= v_start and s.created_at < v_end),
    'collected', (select coalesce(sum(p.amount), 0) from public.payments p join public.sales s on s.id = p.sale_id
                  where p.shop_id = p_shop_id and p.kind = 'payment' and p.created_at >= v_start and p.created_at < v_end and s.created_at < v_start),
    'refunds', (select coalesce(sum(p.amount), 0) from public.payments p where p.shop_id = p_shop_id and p.kind = 'refund' and p.created_at >= v_start and p.created_at < v_end),
    'refundCount', (select count(*) from public.sales s where s.shop_id = p_shop_id and s.status <> 'completed' and s.refunded_at >= v_start and s.refunded_at < v_end),
    'outstandingTotal', (select coalesce(sum(s.outstanding_amount), 0) from public.sales s where s.shop_id = p_shop_id and s.status = 'completed')
  ) into v_result;
  return v_result;
end;
$$;

-- -----------------------------------------------------------------------------
-- CSV import — validated again here, all-or-nothing
-- p_rows: [{ "row": 2, "name": "...", "price": 499, "costPrice": null, "category": "...",
--            "barcode": "...", "stock": 10, "unit": "pcs" }]
-- -----------------------------------------------------------------------------
create or replace function public.import_products(p_shop_id uuid, p_rows jsonb, p_duplicate_mode text default 'skip')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_rownum integer;
  v_name text;
  v_price numeric;
  v_cost numeric;
  v_cat text;
  v_cat_id uuid;
  v_barcode text;
  v_stock numeric;
  v_unit text;
  v_errors jsonb := '[]'::jsonb;
  v_existing public.products;
  v_created integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
  v_new_id uuid;
  v_delta numeric;
  v_seen_names text[] := '{}';
  v_seen_codes text[] := '{}';
begin
  perform public._require_member(p_shop_id);
  if coalesce(p_duplicate_mode, '') not in ('skip', 'update') then
    perform public._raise('VALIDATION', 'Choose how to handle duplicates.');
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    perform public._raise('VALIDATION', 'The file has no product rows.');
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    perform public._raise('VALIDATION', 'Import up to 5000 products at a time.');
  end if;

  -- Pass 1: validate every row; reject the whole batch on any error.
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_rownum := coalesce((v_row->>'row')::integer, 0);
    v_name := public._clean_text(v_row->>'name');
    v_barcode := public._clean_text(v_row->>'barcode');
    begin
      v_price := (v_row->>'price')::numeric;
      v_cost := nullif(v_row->>'costPrice', '')::numeric;
      v_stock := nullif(v_row->>'stock', '')::numeric;
    exception when others then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Price, cost or stock is not a number');
      continue;
    end;
    if v_name is null or char_length(v_name) > 120 then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Missing or too long name');
    elsif v_price is null or v_price <= 0 or not public._valid_money(v_price) then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Invalid price');
    elsif v_cost is not null and not public._valid_money(v_cost) then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Invalid cost price');
    elsif v_stock is not null and not public._valid_qty(v_stock) then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Invalid stock');
    elsif v_barcode is not null and char_length(v_barcode) > 64 then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Barcode too long');
    elsif char_length(coalesce(public._clean_text(v_row->>'category'), '')) > 50 then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Category name too long');
    elsif char_length(coalesce(public._clean_text(v_row->>'unit'), 'pcs')) > 12 then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Unit too long');
    elsif lower(v_name) = any (v_seen_names) and v_barcode is null then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Duplicate name in file');
    elsif v_barcode is not null and v_barcode = any (v_seen_codes) then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Duplicate barcode in file');
    elsif v_barcode is not null and exists (
      select 1 from public.product_variants v where v.shop_id = p_shop_id and v.barcode = v_barcode
    ) then
      v_errors := v_errors || jsonb_build_object('row', v_rownum, 'message', 'Barcode already used by a product option');
    end if;
    v_seen_names := v_seen_names || lower(coalesce(v_name, ''));
    if v_barcode is not null then
      v_seen_codes := v_seen_codes || v_barcode;
    end if;
  end loop;
  if jsonb_array_length(v_errors) > 0 then
    perform public._raise('IMPORT_INVALID', 'Some rows are not valid. Nothing was imported.',
      jsonb_build_object('errors', (select jsonb_agg(e) from (select e from jsonb_array_elements(v_errors) e limit 50) x)));
  end if;

  -- Pass 2: write.
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_name := public._clean_text(v_row->>'name');
    v_price := (v_row->>'price')::numeric;
    v_cost := nullif(v_row->>'costPrice', '')::numeric;
    v_stock := nullif(v_row->>'stock', '')::numeric;
    v_barcode := public._clean_text(v_row->>'barcode');
    v_unit := public._clean_text(v_row->>'unit');
    v_cat := public._clean_text(v_row->>'category');
    v_cat_id := null;
    if v_cat is not null then
      select id into v_cat_id from public.categories where shop_id = p_shop_id and lower(btrim(name)) = lower(v_cat);
      if v_cat_id is null then
        insert into public.categories (shop_id, name) values (p_shop_id, v_cat) returning id into v_cat_id;
      end if;
    end if;

    v_existing := null;
    if v_barcode is not null then
      select * into v_existing from public.products where shop_id = p_shop_id and barcode = v_barcode for update;
    end if;
    if v_existing.id is null then
      select * into v_existing from public.products
      where shop_id = p_shop_id and lower(btrim(name)) = lower(v_name) and (v_barcode is null or barcode is null)
      order by is_active desc, created_at limit 1 for update;
    end if;

    if v_existing.id is not null then
      if p_duplicate_mode = 'skip' then
        v_skipped := v_skipped + 1;
        continue;
      end if;
      update public.products set
        name = v_name,
        selling_price = v_price,
        cost_price = coalesce(v_cost, cost_price),
        category_id = coalesce(v_cat_id, category_id),
        barcode = coalesce(v_barcode, barcode),
        unit = coalesce(v_unit, unit),
        is_active = true,
        stock_tracking_enabled = stock_tracking_enabled or v_stock is not null,
        stock_quantity = case when v_stock is not null then v_stock else stock_quantity end
      where id = v_existing.id;
      if v_stock is not null then
        v_delta := v_stock - coalesce(case when v_existing.stock_tracking_enabled then v_existing.stock_quantity end, 0);
        if v_delta <> 0 then
          insert into public.stock_movements (shop_id, product_id, movement_type, quantity, quantity_after, reason, created_by)
          values (p_shop_id, v_existing.id, 'import', v_delta, v_stock, 'CSV import', auth.uid());
        end if;
      end if;
      v_updated := v_updated + 1;
    else
      insert into public.products (shop_id, name, selling_price, cost_price, category_id, barcode, unit, stock_tracking_enabled, stock_quantity)
      values (p_shop_id, v_name, v_price, v_cost, v_cat_id, v_barcode, coalesce(v_unit, 'pcs'), v_stock is not null, v_stock)
      returning id into v_new_id;
      if v_stock is not null and v_stock <> 0 then
        insert into public.stock_movements (shop_id, product_id, movement_type, quantity, quantity_after, reason, created_by)
        values (p_shop_id, v_new_id, 'import', v_stock, v_stock, 'CSV import', auth.uid());
      end if;
      v_created := v_created + 1;
    end if;
  end loop;

  perform public._audit(p_shop_id, 'products.imported', 'shop', p_shop_id,
    jsonb_build_object('created', v_created, 'updated', v_updated, 'skipped', v_skipped, 'mode', p_duplicate_mode));
  return jsonb_build_object('created', v_created, 'updated', v_updated, 'skipped', v_skipped);
end;
$$;

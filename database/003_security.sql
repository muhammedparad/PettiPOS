-- =============================================================================
-- SELLO — 003 security: Row-Level Security, policies and privileges
-- Principle: every table is shop-isolated by verified membership (auth.uid()).
-- Reads go through RLS. Financial writes (sales, items, payments, stock,
-- receipt tokens, audit logs) are only possible through the SECURITY DEFINER
-- RPCs in 002, which re-check membership. anon can only call get_public_receipt.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enable RLS everywhere
-- -----------------------------------------------------------------------------
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.payments enable row level security;
alter table public.stock_movements enable row level security;
alter table public.receipt_tokens enable row level security;
alter table public.audit_logs enable row level security;

-- -----------------------------------------------------------------------------
-- Policies (dropped first so this file can be re-applied)
-- -----------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public' and tablename in (
      'shops', 'shop_members', 'categories', 'products', 'product_variants', 'customers',
      'sales', 'sale_items', 'payments', 'stock_movements', 'receipt_tokens', 'audit_logs'
    )
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end;
$$;

-- shops: members read; writes only via create_shop / update_shop RPCs
create policy shops_select_member on public.shops
  for select to authenticated
  using (id in (select public.my_shop_ids()));

-- shop_members: a user sees memberships of shops they belong to
create policy shop_members_select on public.shop_members
  for select to authenticated
  using (user_id = (select auth.uid()) or shop_id in (select public.my_shop_ids()));

-- categories: full CRUD for members of the shop
create policy categories_select on public.categories
  for select to authenticated using (shop_id in (select public.my_shop_ids()));
create policy categories_insert on public.categories
  for insert to authenticated with check (shop_id in (select public.my_shop_ids()));
create policy categories_update on public.categories
  for update to authenticated
  using (shop_id in (select public.my_shop_ids()))
  with check (shop_id in (select public.my_shop_ids()));
create policy categories_delete on public.categories
  for delete to authenticated using (shop_id in (select public.my_shop_ids()));

-- products / variants: members read; writes via save_product / delete_product / adjust_stock / import_products
create policy products_select on public.products
  for select to authenticated using (shop_id in (select public.my_shop_ids()));
create policy product_variants_select on public.product_variants
  for select to authenticated using (shop_id in (select public.my_shop_ids()));

-- customers: members create/read/update (no delete — history references them)
create policy customers_select on public.customers
  for select to authenticated using (shop_id in (select public.my_shop_ids()));
create policy customers_insert on public.customers
  for insert to authenticated with check (shop_id in (select public.my_shop_ids()));
create policy customers_update on public.customers
  for update to authenticated
  using (shop_id in (select public.my_shop_ids()))
  with check (shop_id in (select public.my_shop_ids()));

-- financial records: read-only for members
create policy sales_select on public.sales
  for select to authenticated using (shop_id in (select public.my_shop_ids()));
create policy sale_items_select on public.sale_items
  for select to authenticated using (shop_id in (select public.my_shop_ids()));
create policy payments_select on public.payments
  for select to authenticated using (shop_id in (select public.my_shop_ids()));
create policy stock_movements_select on public.stock_movements
  for select to authenticated using (shop_id in (select public.my_shop_ids()));

-- receipt tokens: metadata visible to members (only hashes are stored)
create policy receipt_tokens_select on public.receipt_tokens
  for select to authenticated using (shop_id in (select public.my_shop_ids()));

-- audit logs: shop owners only
create policy audit_logs_select_owner on public.audit_logs
  for select to authenticated using (public.is_shop_owner(shop_id));

-- -----------------------------------------------------------------------------
-- Table privileges. Supabase grants ALL to anon/authenticated by default;
-- tighten to exactly what the app needs (RLS still applies on top).
-- -----------------------------------------------------------------------------
revoke all on table
  public.shops, public.shop_members, public.categories, public.products, public.product_variants,
  public.customers, public.sales, public.sale_items, public.payments, public.stock_movements,
  public.receipt_tokens, public.audit_logs
from anon, authenticated;

grant select on table
  public.shops, public.shop_members, public.categories, public.products, public.product_variants,
  public.customers, public.sales, public.sale_items, public.payments, public.stock_movements,
  public.receipt_tokens, public.audit_logs
to authenticated;

grant insert (shop_id, name), update (name), delete on table public.categories to authenticated;
grant insert (shop_id, name, phone, notes), update (name, phone, notes) on table public.customers to authenticated;

-- -----------------------------------------------------------------------------
-- Function privileges. Functions are executable by PUBLIC by default; lock down.
-- -----------------------------------------------------------------------------
-- Only SELLO's own functions are touched, so other features in the same project are unaffected.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        '_raise', 'my_shop_ids', 'is_shop_member', 'is_shop_owner', '_require_member', '_valid_money', '_valid_qty',
        '_clean_text', '_audit', '_shop_json', '_product_json', '_sale_json', '_sale_summary_json', '_customer_json',
        '_valid_timezone', 'get_my_shop', 'create_shop', 'update_shop', 'list_products', 'find_by_barcode',
        'save_product', 'delete_product', 'adjust_stock', 'list_stock_movements', 'product_stats', 'checkout_sale',
        'list_sales', 'get_sale', 'refund_sale', 'record_sale_payment', 'record_customer_payment', 'list_customers',
        'get_customer', 'create_receipt_token', 'revoke_receipt_tokens', 'get_public_receipt', 'daily_summary',
        'import_products', 'tg_set_updated_at', 'tg_check_barcode_unique', 'tg_audit_shop_update'
      )
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end;
$$;

grant execute on function public.my_shop_ids() to authenticated;
grant execute on function public.is_shop_member(uuid) to authenticated;
grant execute on function public.is_shop_owner(uuid) to authenticated;

grant execute on function public.get_my_shop() to authenticated;
grant execute on function public.create_shop(text, text, text, text, boolean, boolean, text, text) to authenticated;
grant execute on function public.update_shop(uuid, jsonb) to authenticated;
grant execute on function public.list_products(uuid, text, uuid, boolean, integer, integer) to authenticated;
grant execute on function public.find_by_barcode(uuid, text) to authenticated;
grant execute on function public.save_product(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.delete_product(uuid) to authenticated;
grant execute on function public.adjust_stock(uuid, uuid, text, numeric, text) to authenticated;
grant execute on function public.list_stock_movements(uuid, integer) to authenticated;
grant execute on function public.product_stats(uuid) to authenticated;
grant execute on function public.checkout_sale(uuid, jsonb, numeric, text, uuid, text, uuid, numeric, boolean) to authenticated;
grant execute on function public.list_sales(uuid, text, text, text, integer, integer) to authenticated;
grant execute on function public.get_sale(uuid) to authenticated;
grant execute on function public.refund_sale(uuid, text, boolean) to authenticated;
grant execute on function public.record_sale_payment(uuid, numeric, text, text) to authenticated;
grant execute on function public.record_customer_payment(uuid, numeric, text, text) to authenticated;
grant execute on function public.list_customers(uuid, text, integer, integer) to authenticated;
grant execute on function public.get_customer(uuid) to authenticated;
grant execute on function public.create_receipt_token(uuid, integer) to authenticated;
grant execute on function public.revoke_receipt_tokens(uuid) to authenticated;
grant execute on function public.daily_summary(uuid, date) to authenticated;
grant execute on function public.import_products(uuid, jsonb, text) to authenticated;

-- The only anonymous entry point: a public receipt by unguessable token.
grant execute on function public.get_public_receipt(text) to anon, authenticated;

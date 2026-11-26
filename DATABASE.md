# SELLO — Database

PostgreSQL on Supabase. Source of truth: `database/001_schema.sql`, `002_functions.sql`,
`003_security.sql` (how to apply: `database/README.md`). UUID primary keys, `timestamptz`
timestamps, money `NUMERIC(12,2)`, quantities `NUMERIC(12,3)`. No floating point anywhere.

## Tables

| Table | Purpose | Notable constraints |
| --- | --- | --- |
| `shops` | One per business; settings | currency/language/default payment enums; `receipt_settings` JSON object; `next_sale_number` (starts 1001) |
| `shop_members` | Ownership/membership (`owner`, `staff`) | unique `(shop_id, user_id)` |
| `categories` | Optional product groups | unique per shop on `lower(trim(name))` |
| `products` | Name + selling price is enough | price ≥ 0; optional cost, barcode, unit, stock; `is_active` (soft delete); category via composite FK `(category_id, shop_id)` with `ON DELETE SET NULL (category_id)`; unique barcode per shop |
| `product_variants` | Optional options (size/colour) | price override, own stock and barcode; unique value per product; `position` keeps order |
| `customers` | Optional | phone format; unique per shop by digits; notes ≤ 500 |
| `sales` | Completed transactions | unique `(shop_id, sale_number)` and `(shop_id, local_transaction_id)`; `total = subtotal − discount`; `outstanding = total − paid` while completed, 0 after refund/void; credit requires a customer |
| `sale_items` | Immutable line snapshots | name/variant/price snapshots; `row_total = round(price × qty, 2) − discount`; FKs to products/variants `ON DELETE RESTRICT` |
| `payments` | Money ledger | `kind` payment/refund; method cash/upi/card; amount > 0 |
| `stock_movements` | Stock ledger | types initial/sale/refund/adjustment/import; signed quantity + quantity after |
| `receipt_tokens` | Public receipt links | only SHA-256 hex of the token; `expires_at`; `revoked_at` |
| `audit_logs` | Critical actions | shop settings changes, product create/update/deactivate/delete, stock adjust, sale completed/refunded/voided, payments, imports, link revocation |

Every child table carries `shop_id` and references its parent with a **composite foreign key**
`(id, shop_id)`, so a row can never point at another shop's data — enforced by the database
itself, independent of RLS.

## Indexes

Shop-scoped b-tree indexes on every list/filter path (`sales (shop_id, created_at desc)`,
`products (shop_id, is_active, name)`, partial `sales … where outstanding_amount > 0`, payment and
movement time indexes) and `pg_trgm` GIN indexes on product and customer names for search.

## Triggers

- `set_updated_at` on mutable tables.
- `check_barcode_unique` — barcode unique across products **and** variants of a shop.
- `audit_shop_update` — logs changed settings (not sale-number increments).

## Functions (RPCs)

All `SECURITY DEFINER`, `search_path = ''`, verify `auth.uid()` and membership, raise stable error
codes (`P0001`, message = code, hint = human text, detail = JSON). Each call is one transaction.

| Function | Notes |
| --- | --- |
| `get_my_shop()` | Caller's membership + shop JSON |
| `create_shop(...)` | Shop + owner membership; idempotent per user (advisory lock); validates time zone |
| `update_shop(shop, patch)` | Owner only; validated patch |
| `list_products(shop, search, category, include_inactive, limit, offset)` | Escaped `ILIKE`, barcode match, paging |
| `find_by_barcode(shop, code)` | Product or variant |
| `save_product(shop, product, variants)` | Create/update incl. variants and stock movements; removed variants deleted if unsold, else deactivated |
| `delete_product(id)` | Deletes if never sold, else deactivates (history intact) |
| `adjust_stock(product, variant, set/delta, qty, reason)` | Row-locked; never below zero; movement + audit |
| `list_stock_movements`, `product_stats` | History; units sold & revenue from completed sales |
| `checkout_sale(...)` | See below |
| `list_sales`, `get_sale` | Shop-local "today"/7-day filters, payment filter, search by number/customer |
| `refund_sale(id, reason, restock)` | Refund payments per method; `refunded` if money was paid else `voided`; exact stock reversal from the sale's movements |
| `record_sale_payment`, `record_customer_payment` | Reject overpayment; customer payments allocated oldest sale first |
| `list_customers`, `get_customer` | Balances derived from sales (never stored) |
| `create_receipt_token`, `revoke_receipt_tokens`, `get_public_receipt` | Token lifecycle; the last is the only function `anon` may call |
| `daily_summary(shop, date)` | Shop-time-zone day; method totals from payment records |
| `import_products(shop, rows, skip/update)` | Re-validates every row; all-or-nothing |

### Checkout transaction (`checkout_sale`)

1. Require member; idempotency check under an advisory lock on the local transaction id.
2. Validate payload (method, ≤200 lines, quantities > 0 with ≤3 decimals, UUIDs).
3. Lock the shop row (serialises numbering) and the referenced product/variant rows (sorted).
4. Resolve **database** prices (variant override or product price); reject inactive/foreign
   products, missing variant choice, insufficient tracked stock.
5. Subtotal (sum of rounded line totals) → discount (0 ≤ d ≤ subtotal, 2 dp) → total.
6. Optional `expected_total` must match (detects price changes since the cart was built).
7. Customer must belong to the shop; credit needs a customer. Payment status derived.
8. Next sale number; insert sale, items, payment; decrement stock and re-check ≥ 0; movements.
9. Audit log; return the full sale JSON. Any error rolls back everything.

`p_force` (used only to resolve parked offline sales) skips the price and stock checks and is
recorded in the audit log.

## RLS policies

See `SECURITY.md`. Summary: members read their shop's rows; members may insert/update/delete
categories and insert/update customers (column-restricted); every other write is RPC-only; owners
read audit logs; anon reads nothing.

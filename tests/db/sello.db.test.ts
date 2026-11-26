import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, DB_URL, expectCode, type Db } from "./harness";

type Shop = { id: string; name: string; trackStock: boolean };
type Product = {
  id: string;
  name: string;
  price: number;
  stock: number | null;
  trackStock: boolean;
  active: boolean;
  variants: { id: string; value: string; stock: number | null }[];
};
type Sale = {
  id: string;
  number: number;
  total: number;
  subtotal: number;
  discount: number;
  paidAmount: number;
  outstandingAmount: number;
  refundedAmount: number;
  paymentStatus: string;
  status: string;
  duplicate?: boolean;
  lines: { name: string; price: number; qty: number; rowTotal: number }[];
  payments: { kind: string; method: string; amount: number }[];
};

const run = DB_URL ? describe : describe.skip;

run("SELLO database (RLS, checkout, payments, refunds, receipts)", () => {
  let db: Db;
  let A: string; // owner of shop A
  let B: string; // owner of shop B
  let shopA: Shop;
  let shopB: Shop;

  const checkout = (
    uid: string,
    shopId: string,
    items: { product_id: string; variant_id?: string | null; quantity: number }[],
    extra: Record<string, unknown> = {},
  ) =>
    db.rpc<Sale>(uid, "checkout_sale", {
      p_shop_id: shopId,
      p_items: items,
      p_payment_method: "cash",
      ...extra,
    });
  const product = (
    uid: string,
    shopId: string,
    p: Record<string, unknown>,
    variants: unknown[] | null = null,
  ) =>
    db.rpc<Product>(uid, "save_product", { p_shop_id: shopId, p_product: p, p_variants: variants });

  beforeAll(async () => {
    db = await createTestDb();
    A = await db.createUser("a@shop.test");
    B = await db.createUser("b@shop.test");
    shopA = (
      await db.rpc<{ shop: Shop }>(A, "create_shop", {
        p_name: "Trend Wear",
        p_stock_tracking: true,
        p_timezone: "Asia/Kolkata",
      })
    ).shop;
    shopB = (await db.rpc<{ shop: Shop }>(B, "create_shop", { p_name: "Other Shop" })).shop;
  }, 60_000);
  afterAll(async () => db?.drop());

  describe("shops & membership", () => {
    it("creates the shop with an owner membership and is idempotent", async () => {
      expect(shopA.name).toBe("Trend Wear");
      const again = await db.rpc<{ shop: Shop; role: string }>(A, "create_shop", {
        p_name: "Something else",
      });
      expect(again.shop.id).toBe(shopA.id);
      expect(again.role).toBe("owner");
      const mine = await db.rpc<{ shop: Shop }>(A, "get_my_shop");
      expect(mine.shop.id).toBe(shopA.id);
    });

    it("validates shop input and falls back on an unknown time zone", async () => {
      const C = await db.createUser("c@shop.test");
      await expectCode(db.rpc(C, "create_shop", { p_name: "   " }), "VALIDATION");
      await expectCode(db.rpc(C, "create_shop", { p_name: "X", p_currency: "JPY" }), "VALIDATION");
      const r = await db.rpc<{ shop: { timezone: string } }>(C, "create_shop", {
        p_name: "Zone",
        p_timezone: "Mars/Olympus",
      });
      expect(r.shop.timezone).toBe("Asia/Kolkata");
    });

    it("lets only the owner update settings, validated", async () => {
      const s = await db.rpc<{ name: string; phone: string; receiptSettings: { footer: string } }>(
        A,
        "update_shop",
        {
          p_shop_id: shopA.id,
          p_patch: { phone: "98470 12345", receiptSettings: { footer: "Visit again" } },
        },
      );
      expect(s.phone).toBe("98470 12345");
      expect(s.receiptSettings.footer).toBe("Visit again");
      await expectCode(
        db.rpc(A, "update_shop", { p_shop_id: shopA.id, p_patch: { timezone: "Nowhere/Land" } }),
        "VALIDATION",
      );
      await expectCode(
        db.rpc(B, "update_shop", { p_shop_id: shopA.id, p_patch: { name: "Hacked" } }),
        "FORBIDDEN",
      );
      const audit = await db.asUser(A, (q) =>
        q(
          "select action from public.audit_logs where shop_id = $1 and action = 'shop.settings_changed'",
          [shopA.id],
        ),
      );
      expect(audit.rowCount).toBeGreaterThan(0);
    });

    it("requires a signed-in user", async () => {
      await expectCode(db.rpc(null, "get_my_shop"), "42501"); // anon may not even call it
    });
  });

  describe("row-level security", () => {
    let pA: Product;
    let catA: string;
    let custA: string;
    let saleA: Sale;

    beforeAll(async () => {
      catA = (
        await db.asUser(A, (q) =>
          q("insert into public.categories (shop_id, name) values ($1, 'Shirts') returning id", [
            shopA.id,
          ]),
        )
      ).rows[0].id;
      custA = (
        await db.asUser(A, (q) =>
          q(
            "insert into public.customers (shop_id, name, phone) values ($1, 'Anjali', '98470 11111') returning id",
            [shopA.id],
          ),
        )
      ).rows[0].id;
      pA = await product(A, shopA.id, {
        name: "Linen Shirt",
        price: 1299,
        categoryId: catA,
        stock: 10,
      });
      saleA = await checkout(A, shopA.id, [{ product_id: pA.id, quantity: 1 }], {
        p_customer_id: custA,
      });
    });

    it("User B cannot read User A's products, customers, sales or payments", async () => {
      for (const table of [
        "products",
        "customers",
        "sales",
        "sale_items",
        "payments",
        "stock_movements",
        "categories",
        "audit_logs",
        "receipt_tokens",
      ]) {
        const r = await db.asUser(B, (q) =>
          q(`select * from public.${table} where shop_id = $1`, [shopA.id]),
        );
        expect(r.rowCount, table).toBe(0);
      }
      const shops = await db.asUser(B, (q) => q("select id from public.shops"));
      expect(shops.rows.map((r) => r.id)).toEqual([shopB.id]);
    });

    it("User B cannot modify User A's data", async () => {
      const upd = await db.asUser(B, (q) =>
        q("update public.categories set name = 'Pwned' where id = $1", [catA]),
      );
      expect(upd.rowCount).toBe(0);
      const del = await db.asUser(B, (q) =>
        q("delete from public.categories where id = $1", [catA]),
      );
      expect(del.rowCount).toBe(0);
      const updC = await db.asUser(B, (q) =>
        q("update public.customers set name = 'Pwned' where id = $1", [custA]),
      );
      expect(updC.rowCount).toBe(0);
      await expectCode(
        db.asUser(B, (q) =>
          q("insert into public.categories (shop_id, name) values ($1, 'Injected')", [shopA.id]),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(B, (q) =>
          q("insert into public.customers (shop_id, name) values ($1, 'Injected')", [shopA.id]),
        ),
        "42501",
      );
      // moving a row into another shop is blocked by column privileges (shop_id is immutable)
      await expectCode(
        db.asUser(B, (q) =>
          q("update public.customers set shop_id = $1 where shop_id = $2", [shopA.id, shopB.id]),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q("update public.categories set shop_id = $1 where id = $2", [shopB.id, catA]),
        ),
        "42501",
      );
    });

    it("User B cannot use A's shop through the RPCs", async () => {
      await expectCode(product(B, shopA.id, { name: "X", price: 1 }), "FORBIDDEN");
      await expectCode(checkout(B, shopA.id, [{ product_id: pA.id, quantity: 1 }]), "FORBIDDEN");
      await expectCode(
        checkout(B, shopB.id, [{ product_id: pA.id, quantity: 1 }]),
        "PRODUCT_UNAVAILABLE",
      );
      await expectCode(db.rpc(B, "get_sale", { p_sale_id: saleA.id }), "NOT_FOUND");
      await expectCode(
        db.rpc(B, "refund_sale", { p_sale_id: saleA.id, p_reason: "x" }),
        "NOT_FOUND",
      );
      await expectCode(
        db.rpc(B, "record_sale_payment", { p_sale_id: saleA.id, p_amount: 1, p_method: "cash" }),
        "NOT_FOUND",
      );
      await expectCode(db.rpc(B, "create_receipt_token", { p_sale_id: saleA.id }), "NOT_FOUND");
      await expectCode(db.rpc(B, "revoke_receipt_tokens", { p_sale_id: saleA.id }), "NOT_FOUND");
      await expectCode(db.rpc(B, "delete_product", { p_product_id: pA.id }), "NOT_FOUND");
      await expectCode(
        db.rpc(B, "adjust_stock", {
          p_product_id: pA.id,
          p_variant_id: null,
          p_mode: "set",
          p_quantity: 0,
        }),
        "NOT_FOUND",
      );
      await expectCode(db.rpc(B, "get_customer", { p_customer_id: custA }), "NOT_FOUND");
      await expectCode(
        db.rpc(B, "record_customer_payment", {
          p_customer_id: custA,
          p_amount: 1,
          p_method: "cash",
        }),
        "NOT_FOUND",
      );
      await expectCode(db.rpc(B, "list_products", { p_shop_id: shopA.id }), "FORBIDDEN");
      await expectCode(db.rpc(B, "list_sales", { p_shop_id: shopA.id }), "FORBIDDEN");
      await expectCode(db.rpc(B, "list_customers", { p_shop_id: shopA.id }), "FORBIDDEN");
      await expectCode(db.rpc(B, "daily_summary", { p_shop_id: shopA.id }), "FORBIDDEN");
      await expectCode(
        db.rpc(B, "import_products", {
          p_shop_id: shopA.id,
          p_rows: [{ row: 2, name: "x", price: 1 }],
        }),
        "FORBIDDEN",
      );
      // B cannot attach A's customer to B's own sale either
      const pB = await product(B, shopB.id, { name: "B item", price: 10 });
      await expectCode(
        checkout(B, shopB.id, [{ product_id: pB.id, quantity: 1 }], { p_customer_id: custA }),
        "CUSTOMER_NOT_FOUND",
      );
    });

    it("nobody can write financial tables directly, not even the owner", async () => {
      await expectCode(
        db.asUser(A, (q) =>
          q(
            "insert into public.sales (shop_id, sale_number, subtotal, total_amount, payment_method, payment_status) values ($1, 1, 0, 0, 'cash', 'paid')",
            [shopA.id],
          ),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q("update public.sales set total_amount = 0 where id = $1", [saleA.id]),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) => q("delete from public.sales where id = $1", [saleA.id])),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q(
            "insert into public.payments (shop_id, sale_id, payment_method, amount) values ($1, $2, 'cash', 5)",
            [shopA.id, saleA.id],
          ),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q("update public.products set selling_price = 1 where id = $1", [pA.id]),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q("update public.products set stock_quantity = 999 where id = $1", [pA.id]),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q("update public.shops set next_sale_number = 1 where id = $1", [shopA.id]),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q("insert into public.shop_members (shop_id, user_id, role) values ($1, $2, 'owner')", [
            shopB.id,
            A,
          ]),
        ),
        "42501",
      );
      await expectCode(
        db.asUser(A, (q) =>
          q("insert into public.audit_logs (shop_id, action, entity_type) values ($1, 'x', 'y')", [
            shopA.id,
          ]),
        ),
        "42501",
      );
    });

    it("anonymous users cannot read business data or call RPCs", async () => {
      for (const table of [
        "shops",
        "products",
        "customers",
        "sales",
        "payments",
        "receipt_tokens",
      ]) {
        await expectCode(
          db.asUser(null, (q) => q(`select * from public.${table}`)),
          "42501",
        );
      }
      await expectCode(
        db.rpc(null, "checkout_sale", { p_shop_id: shopA.id, p_items: [] }),
        "42501",
      );
      await expectCode(db.rpc(null, "list_products", { p_shop_id: shopA.id }), "42501");
      await expectCode(db.rpc(null, "create_receipt_token", { p_sale_id: saleA.id }), "42501");
    });
  });

  describe("products, categories and stock", () => {
    it("creates a product with only a name and a price", async () => {
      const p = await product(A, shopA.id, { name: "  Cotton   Tee ", price: 499 });
      expect(p.name).toBe("Cotton Tee");
      expect(p.trackStock).toBe(false);
      expect(p.stock).toBeNull();
    });

    it("rejects invalid prices and names", async () => {
      await expectCode(product(A, shopA.id, { name: "Bad", price: -1 }), "VALIDATION");
      await expectCode(product(A, shopA.id, { name: "Bad", price: 1.234 }), "VALIDATION");
      await expectCode(product(A, shopA.id, { name: "", price: 10 }), "VALIDATION");
      await expectCode(product(A, shopA.id, { name: "Bad", price: "abc" }), "VALIDATION");
      await expectCode(product(A, shopA.id, { name: "Bad", price: 10, stock: -2 }), "VALIDATION");
      await expectCode(
        product(A, shopA.id, {
          name: "Bad",
          price: 10,
          categoryId: "00000000-0000-0000-0000-000000000000",
        }),
        "CATEGORY_NOT_FOUND",
      );
    });

    it("records opening stock and edits as stock movements", async () => {
      const p = await product(A, shopA.id, { name: "Polo", price: 799, stock: 5 });
      const edited = await product(A, shopA.id, { id: p.id, name: "Polo", price: 799, stock: 8 });
      expect(edited.stock).toBe(8);
      const moves = await db.rpc<{ type: string; quantity: number; quantityAfter: number }[]>(
        A,
        "list_stock_movements",
        { p_product_id: p.id },
      );
      expect(moves.map((m) => [m.type, m.quantity, m.quantityAfter])).toEqual([
        ["adjustment", 3, 8],
        ["initial", 5, 5],
      ]);
      const adj = await db.rpc<Product>(A, "adjust_stock", {
        p_product_id: p.id,
        p_variant_id: null,
        p_mode: "delta",
        p_quantity: -2,
        p_reason: "Damaged",
      });
      expect(adj.stock).toBe(6);
      await expectCode(
        db.rpc(A, "adjust_stock", {
          p_product_id: p.id,
          p_variant_id: null,
          p_mode: "delta",
          p_quantity: -7,
        }),
        "INVALID_STOCK",
      );
      const untracked = await product(A, shopA.id, { id: p.id, name: "Polo", price: 799 });
      expect(untracked.trackStock).toBe(false);
      expect(untracked.stock).toBeNull();
    });

    it("keeps barcodes unique across products and variants in a shop", async () => {
      await product(A, shopA.id, { name: "Socks", price: 249, barcode: "8901" });
      await expectCode(
        product(A, shopA.id, { name: "Socks 2", price: 249, barcode: "8901" }),
        "DUPLICATE_BARCODE",
      );
      await expectCode(
        product(A, shopA.id, { name: "Tee", price: 499 }, [{ value: "M", barcode: "8901" }]),
        "DUPLICATE_BARCODE",
      );
      // the same barcode in another shop is fine
      await product(B, shopB.id, { name: "Socks", price: 249, barcode: "8901" });
      const found = await db.rpc<{ product: Product; variantId: string | null }>(
        A,
        "find_by_barcode",
        { p_shop_id: shopA.id, p_barcode: "8901" },
      );
      expect(found.product.name).toBe("Socks");
    });

    it("supports optional variants with their own price, barcode and stock", async () => {
      const p = await product(A, shopA.id, { name: "Kurta", price: 899, stock: 0 }, [
        { name: "Size", value: "M", stock: 2 },
        { name: "Size", value: "L", priceOverride: 949, stock: 1, barcode: "KUR-L" },
      ]);
      expect(p.variants.map((v) => v.value)).toEqual(["M", "L"]);
      await expectCode(
        product(A, shopA.id, { name: "Kurta 2", price: 899 }, [{ value: "M" }, { value: "m" }]),
        "DUPLICATE_VARIANT",
      );
      const byCode = await db.rpc<{ product: Product; variantId: string }>(A, "find_by_barcode", {
        p_shop_id: shopA.id,
        p_barcode: "KUR-L",
      });
      expect(byCode.variantId).toBe(p.variants[1]!.id);

      await expectCode(
        checkout(A, shopA.id, [{ product_id: p.id, quantity: 1 }]),
        "VARIANT_REQUIRED",
      );
      const sale = await checkout(A, shopA.id, [
        { product_id: p.id, variant_id: p.variants[1]!.id, quantity: 1 },
      ]);
      expect(sale.total).toBe(949);
      await expectCode(
        checkout(A, shopA.id, [{ product_id: p.id, variant_id: p.variants[1]!.id, quantity: 1 }]),
        "INSUFFICIENT_STOCK",
      );

      // removing a sold variant deactivates it; an unsold one is deleted
      const kept = await product(
        A,
        shopA.id,
        { id: p.id, name: "Kurta", price: 899, stock: 0 },
        [],
      );
      expect(kept.variants).toEqual([]);
      const rows = await db.admin(
        "select variant_value, is_active from public.product_variants where product_id = $1 order by variant_value",
        [p.id],
      );
      expect(rows.rows).toEqual([{ variant_value: "L", is_active: false }]);
    });

    it("deactivates sold products instead of deleting them; deletes unsold ones", async () => {
      const sold = await product(A, shopA.id, { name: "Belt", price: 449 });
      const sale = await checkout(A, shopA.id, [{ product_id: sold.id, quantity: 2 }]);
      expect(await db.rpc(A, "delete_product", { p_product_id: sold.id })).toBe("deactivated");
      const again = await db.rpc<Sale>(A, "get_sale", { p_sale_id: sale.id });
      expect(again.lines[0]!.name).toBe("Belt");
      await expectCode(
        checkout(A, shopA.id, [{ product_id: sold.id, quantity: 1 }]),
        "PRODUCT_UNAVAILABLE",
      );
      const list = await db.rpc<{ items: Product[] }>(A, "list_products", {
        p_shop_id: shopA.id,
        p_search: "Belt",
      });
      expect(list.items).toHaveLength(0);

      const unsold = await product(A, shopA.id, { name: "Cap", price: 349, stock: 3 });
      expect(await db.rpc(A, "delete_product", { p_product_id: unsold.id })).toBe("deleted");
      const log = await db.asUser(A, (q) =>
        q("select action from public.audit_logs where entity_id = any($1) order by created_at", [
          [sold.id, unsold.id],
        ]),
      );
      expect(log.rows.map((r) => r.action)).toEqual(
        expect.arrayContaining(["product.deactivated", "product.deleted"]),
      );
    });

    it("deleting a category keeps its products", async () => {
      const cat = (
        await db.asUser(A, (q) =>
          q("insert into public.categories (shop_id, name) values ($1, 'Temp') returning id", [
            shopA.id,
          ]),
        )
      ).rows[0].id;
      const p = await product(A, shopA.id, { name: "Scarf", price: 299, categoryId: cat });
      await db.asUser(A, (q) => q("delete from public.categories where id = $1", [cat]));
      const r = await db.admin("select category_id, shop_id from public.products where id = $1", [
        p.id,
      ]);
      expect(r.rows[0]).toEqual({ category_id: null, shop_id: shopA.id });
      await expectCode(
        db.asUser(A, (q) =>
          q("insert into public.categories (shop_id, name) values ($1, 'shirts')", [shopA.id]),
        ),
        "23505",
      );
    });

    it("searches by name and barcode, safely", async () => {
      const r = await db.rpc<{ total: number; items: Product[] }>(A, "list_products", {
        p_shop_id: shopA.id,
        p_search: "linen",
      });
      expect(r.items.map((p) => p.name)).toEqual(["Linen Shirt"]);
      const wild = await db.rpc<{ total: number }>(A, "list_products", {
        p_shop_id: shopA.id,
        p_search: "%",
      });
      expect(wild.total).toBe(0);
      const page = await db.rpc<{ total: number; items: Product[] }>(A, "list_products", {
        p_shop_id: shopA.id,
        p_limit: 2,
      });
      expect(page.items).toHaveLength(2);
      expect(page.total).toBeGreaterThan(2);
    });
  });

  describe("checkout", () => {
    let tee: Product;
    let jeans: Product;
    beforeAll(async () => {
      tee = await product(A, shopA.id, { name: "Graphic Tee", price: 699.5, stock: 10 });
      jeans = await product(A, shopA.id, { name: "Slim Jeans", price: 1499, stock: 3 });
    });

    it("computes every amount server-side from database prices", async () => {
      const s = await checkout(
        A,
        shopA.id,
        [
          { product_id: tee.id, quantity: 3 },
          { product_id: jeans.id, quantity: 1 },
        ],
        { p_discount: 98.5 },
      );
      expect(s.subtotal).toBe(3597.5);
      expect(s.discount).toBe(98.5);
      expect(s.total).toBe(3499);
      expect(s.paidAmount).toBe(3499);
      expect(s.paymentStatus).toBe("paid");
      expect(s.lines.map((l) => [l.name, l.price, l.qty, l.rowTotal])).toEqual([
        ["Graphic Tee", 699.5, 3, 2098.5],
        ["Slim Jeans", 1499, 1, 1499],
      ]);
      expect(s.payments).toEqual([
        expect.objectContaining({ kind: "payment", method: "cash", amount: 3499 }),
      ]);
      const stock = await db.admin(
        "select name, stock_quantity::float as q from public.products where id = any($1) order by name",
        [[tee.id, jeans.id]],
      );
      expect(stock.rows).toEqual([
        { name: "Graphic Tee", q: 7 },
        { name: "Slim Jeans", q: 2 },
      ]);
    });

    it("rejects tampered or invalid carts", async () => {
      await expectCode(checkout(A, shopA.id, []), "EMPTY_CART");
      await expectCode(checkout(A, shopA.id, [{ product_id: tee.id, quantity: 0 }]), "VALIDATION");
      await expectCode(checkout(A, shopA.id, [{ product_id: tee.id, quantity: -1 }]), "VALIDATION");
      await expectCode(
        checkout(A, shopA.id, [{ product_id: "not-a-uuid", quantity: 1 }]),
        "VALIDATION",
      );
      await expectCode(
        checkout(A, shopA.id, [{ product_id: tee.id, quantity: 1 }], { p_discount: 700 }),
        "INVALID_DISCOUNT",
      );
      await expectCode(
        checkout(A, shopA.id, [{ product_id: tee.id, quantity: 1 }], { p_discount: -5 }),
        "INVALID_DISCOUNT",
      );
      await expectCode(
        checkout(A, shopA.id, [{ product_id: tee.id, quantity: 1 }], {
          p_payment_method: "bitcoin",
        }),
        "VALIDATION",
      );
      await expectCode(
        checkout(A, shopA.id, [{ product_id: tee.id, quantity: 1 }], { p_expected_total: 1 }),
        "PRICE_CHANGED",
      );
      await expectCode(
        checkout(A, shopA.id, [{ product_id: tee.id, quantity: 1 }], {
          p_payment_method: "credit",
        }),
        "CUSTOMER_REQUIRED",
      );
    });

    it("is atomic: a failing line leaves no sale, no stock change and no used number", async () => {
      const before = await db.admin("select next_sale_number from public.shops where id = $1", [
        shopA.id,
      ]);
      const sales = await db.admin(
        "select count(*)::int as n from public.sales where shop_id = $1",
        [shopA.id],
      );
      await expectCode(
        checkout(A, shopA.id, [
          { product_id: tee.id, quantity: 1 },
          { product_id: jeans.id, quantity: 50 },
        ]),
        "INSUFFICIENT_STOCK",
      );
      const after = await db.admin("select next_sale_number from public.shops where id = $1", [
        shopA.id,
      ]);
      const sales2 = await db.admin(
        "select count(*)::int as n from public.sales where shop_id = $1",
        [shopA.id],
      );
      const stock = await db.admin(
        "select stock_quantity::float as q from public.products where id = $1",
        [tee.id],
      );
      expect(after.rows[0]).toEqual(before.rows[0]);
      expect(sales2.rows[0].n).toBe(sales.rows[0].n);
      expect(stock.rows[0].q).toBe(7);
    });

    it("is idempotent for the same local transaction id", async () => {
      const id = "11111111-2222-4333-8444-555555555555";
      const first = await checkout(A, shopA.id, [{ product_id: tee.id, quantity: 1 }], {
        p_local_transaction_id: id,
      });
      const second = await checkout(A, shopA.id, [{ product_id: tee.id, quantity: 1 }], {
        p_local_transaction_id: id,
      });
      expect(second.id).toBe(first.id);
      expect(first.duplicate).toBe(false);
      expect(second.duplicate).toBe(true);
      const n = await db.admin(
        "select count(*)::int as n from public.sales where local_transaction_id = $1",
        [id],
      );
      expect(n.rows[0].n).toBe(1);
    });

    it("never oversells under concurrent checkouts", async () => {
      const last = await product(A, shopA.id, { name: "Last Three", price: 100, stock: 3 });
      const attempts = await Promise.allSettled(
        Array.from({ length: 6 }, () =>
          checkout(A, shopA.id, [{ product_id: last.id, quantity: 1 }]),
        ),
      );
      const ok = attempts.filter((a) => a.status === "fulfilled") as PromiseFulfilledResult<Sale>[];
      const failed = attempts.filter((a) => a.status === "rejected") as PromiseRejectedResult[];
      expect(ok).toHaveLength(3);
      expect(failed.every((f) => (f.reason as Error).message === "INSUFFICIENT_STOCK")).toBe(true);
      const numbers = ok.map((o) => o.value.number);
      expect(new Set(numbers).size).toBe(3);
      const stock = await db.admin(
        "select stock_quantity::float as q from public.products where id = $1",
        [last.id],
      );
      expect(stock.rows[0].q).toBe(0);
    });

    it("allocates unique, increasing sale numbers per shop", async () => {
      const pB = await product(B, shopB.id, { name: "Pen", price: 10 });
      const b1 = await checkout(B, shopB.id, [{ product_id: pB.id, quantity: 1 }]);
      const b2 = await checkout(B, shopB.id, [{ product_id: pB.id, quantity: 1 }]);
      expect(b1.number).toBe(1001);
      expect(b2.number).toBe(1002);
    });

    it("ignores stock when the shop does not track stock", async () => {
      const pB = await product(B, shopB.id, { name: "Notebook", price: 40, stock: 1 });
      const s = await checkout(B, shopB.id, [{ product_id: pB.id, quantity: 5 }]);
      expect(s.total).toBe(200);
      const stock = await db.admin(
        "select stock_quantity::float as q from public.products where id = $1",
        [pB.id],
      );
      expect(stock.rows[0].q).toBe(1);
    });

    it("can force an offline sale through stock and price checks (audited)", async () => {
      const p = await product(A, shopA.id, { name: "Offline Item", price: 50, stock: 1 });
      const s = await checkout(A, shopA.id, [{ product_id: p.id, quantity: 2 }], {
        p_force: true,
        p_expected_total: 90,
        p_local_transaction_id: "99999999-2222-4333-8444-555555555555",
      });
      expect(s.total).toBe(100);
      const stock = await db.admin(
        "select stock_quantity::float as q from public.products where id = $1",
        [p.id],
      );
      expect(stock.rows[0].q).toBe(-1);
      const log = await db.admin("select details from public.audit_logs where entity_id = $1", [
        s.id,
      ]);
      expect(log.rows[0].details.forced).toBe(true);
    });
  });

  describe("credit, payments and balances", () => {
    let cust: string;
    let item: Product;
    let s1: Sale;
    let s2: Sale;
    beforeAll(async () => {
      cust = (
        await db.asUser(A, (q) =>
          q("insert into public.customers (shop_id, name) values ($1, 'Rahul') returning id", [
            shopA.id,
          ]),
        )
      ).rows[0].id;
      item = await product(A, shopA.id, { name: "Credit Item", price: 500 });
      s1 = await checkout(A, shopA.id, [{ product_id: item.id, quantity: 1 }], {
        p_payment_method: "credit",
        p_customer_id: cust,
      });
      s2 = await checkout(A, shopA.id, [{ product_id: item.id, quantity: 2 }], {
        p_payment_method: "credit",
        p_customer_id: cust,
      });
    });

    it("records a credit sale as unpaid with the full amount outstanding", () => {
      expect(s1.paymentStatus).toBe("unpaid");
      expect(s1.paidAmount).toBe(0);
      expect(s1.outstandingAmount).toBe(500);
      expect(s1.payments).toEqual([]);
    });

    it("records partial and full payments against a sale, rejecting overpayment", async () => {
      const partial = await db.rpc<Sale>(A, "record_sale_payment", {
        p_sale_id: s1.id,
        p_amount: 200,
        p_method: "upi",
      });
      expect(partial.paymentStatus).toBe("partial");
      expect(partial.outstandingAmount).toBe(300);
      await expectCode(
        db.rpc(A, "record_sale_payment", { p_sale_id: s1.id, p_amount: 300.01, p_method: "cash" }),
        "OVERPAYMENT",
      );
      await expectCode(
        db.rpc(A, "record_sale_payment", { p_sale_id: s1.id, p_amount: 0, p_method: "cash" }),
        "VALIDATION",
      );
      await expectCode(
        db.rpc(A, "record_sale_payment", { p_sale_id: s1.id, p_amount: 10, p_method: "credit" }),
        "VALIDATION",
      );
      const full = await db.rpc<Sale>(A, "record_sale_payment", {
        p_sale_id: s1.id,
        p_amount: 300,
        p_method: "cash",
      });
      expect(full.paymentStatus).toBe("paid");
      expect(full.payments.map((p) => [p.method, p.amount])).toEqual([
        ["upi", 200],
        ["cash", 300],
      ]);
    });

    it("allocates a customer payment oldest-first and derives the balance from sales", async () => {
      const before = await db.rpc<{ customer: { outstanding: number } }>(A, "get_customer", {
        p_customer_id: cust,
      });
      expect(before.customer.outstanding).toBe(1000);
      await expectCode(
        db.rpc(A, "record_customer_payment", {
          p_customer_id: cust,
          p_amount: 1000.01,
          p_method: "cash",
        }),
        "OVERPAYMENT",
      );
      const r = await db.rpc<{
        outstanding: number;
        allocations: { saleId: string; amount: number }[];
      }>(A, "record_customer_payment", { p_customer_id: cust, p_amount: 600, p_method: "cash" });
      expect(r.outstanding).toBe(400);
      expect(r.allocations).toEqual([{ saleId: s2.id, saleNumber: s2.number, amount: 600 }]);
      const detail = await db.rpc<{
        customer: { outstanding: number; totalSpent: number };
        payments: unknown[];
        sales: unknown[];
      }>(A, "get_customer", { p_customer_id: cust });
      expect(detail.customer.outstanding).toBe(400);
      expect(detail.customer.totalSpent).toBe(1500);
      expect(detail.payments).toHaveLength(3);
      expect(detail.sales).toHaveLength(2);
      const list = await db.rpc<{ items: { id: string; outstanding: number }[] }>(
        A,
        "list_customers",
        { p_shop_id: shopA.id, p_search: "rah" },
      );
      expect(list.items).toEqual([expect.objectContaining({ id: cust, outstanding: 400 })]);
    });
  });

  describe("refunds and voids", () => {
    it("refunds a paid sale with traceable refund payments and restocks", async () => {
      const p = await product(A, shopA.id, { name: "Refund Me", price: 250, stock: 5 });
      const s = await checkout(A, shopA.id, [{ product_id: p.id, quantity: 2 }], {
        p_payment_method: "upi",
      });
      await expectCode(db.rpc(A, "refund_sale", { p_sale_id: s.id, p_reason: "  " }), "VALIDATION");
      const r = await db.rpc<Sale>(A, "refund_sale", {
        p_sale_id: s.id,
        p_reason: "Customer returned items",
      });
      expect(r.status).toBe("refunded");
      expect(r.refundedAmount).toBe(500);
      expect(r.outstandingAmount).toBe(0);
      expect(r.lines).toHaveLength(1);
      expect(r.payments.map((x) => [x.kind, x.method, x.amount])).toEqual([
        ["payment", "upi", 500],
        ["refund", "upi", 500],
      ]);
      const stock = await db.admin(
        "select stock_quantity::float as q from public.products where id = $1",
        [p.id],
      );
      expect(stock.rows[0].q).toBe(5);
      await expectCode(
        db.rpc(A, "refund_sale", { p_sale_id: s.id, p_reason: "again" }),
        "ALREADY_REFUNDED",
      );
      await expectCode(
        db.rpc(A, "record_sale_payment", { p_sale_id: s.id, p_amount: 1, p_method: "cash" }),
        "SALE_CLOSED",
      );
    });

    it("voids an unpaid credit sale without inventing refund money", async () => {
      const cust = (
        await db.asUser(A, (q) =>
          q("insert into public.customers (shop_id, name) values ($1, 'Void Test') returning id", [
            shopA.id,
          ]),
        )
      ).rows[0].id;
      const p = await product(A, shopA.id, { name: "Void Item", price: 100 });
      const s = await checkout(A, shopA.id, [{ product_id: p.id, quantity: 1 }], {
        p_payment_method: "credit",
        p_customer_id: cust,
      });
      const v = await db.rpc<Sale>(A, "refund_sale", {
        p_sale_id: s.id,
        p_reason: "Wrong item billed",
      });
      expect(v.status).toBe("voided");
      expect(v.payments).toEqual([]);
      const c = await db.rpc<{ customer: { outstanding: number } }>(A, "get_customer", {
        p_customer_id: cust,
      });
      expect(c.customer.outstanding).toBe(0);
    });
  });

  describe("receipt links", () => {
    let sale: Sale;
    let token: string;
    beforeAll(async () => {
      const cust = (
        await db.asUser(A, (q) =>
          q(
            "insert into public.customers (shop_id, name, phone) values ($1, 'Fathima', '90372 88110') returning id",
            [shopA.id],
          ),
        )
      ).rows[0].id;
      const p = await product(A, shopA.id, { name: "Receipt Item", price: 120 });
      sale = await checkout(A, shopA.id, [{ product_id: p.id, quantity: 2 }], {
        p_customer_id: cust,
      });
      token = (await db.rpc<{ token: string }>(A, "create_receipt_token", { p_sale_id: sale.id }))
        .token;
    });

    it("uses unpredictable tokens and stores only their hash", async () => {
      expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
      const other = (
        await db.rpc<{ token: string }>(A, "create_receipt_token", { p_sale_id: sale.id })
      ).token;
      expect(other).not.toBe(token);
      const rows = await db.admin(
        "select token_hash from public.receipt_tokens where sale_id = $1",
        [sale.id],
      );
      expect(
        rows.rows.every((r) => r.token_hash !== token && /^[0-9a-f]{64}$/.test(r.token_hash)),
      ).toBe(true);
    });

    it("shows anonymous users only the receipt, without the customer's phone", async () => {
      const r = await db.rpc<{ shop: Record<string, unknown>; sale: Record<string, unknown> }>(
        null,
        "get_public_receipt",
        { p_token: token },
      );
      expect(r.sale["number"]).toBe(sale.number);
      expect(r.sale["total"]).toBe(240);
      expect(r.sale["customerName"]).toBe("Fathima");
      expect(JSON.stringify(r)).not.toContain("90372");
      expect(Object.keys(r.shop).sort()).toEqual(["currency", "footer", "name", "phone"]);
      expect(r.sale["id"]).toBeUndefined();
    });

    it("returns nothing for wrong, malformed, expired or revoked tokens", async () => {
      expect(await db.rpc(null, "get_public_receipt", { p_token: "A".repeat(32) })).toBeNull();
      expect(await db.rpc(null, "get_public_receipt", { p_token: "' or 1=1 --" })).toBeNull();
      expect(await db.rpc(null, "get_public_receipt", { p_token: sale.id })).toBeNull();
      const t2 = (
        await db.rpc<{ token: string }>(A, "create_receipt_token", { p_sale_id: sale.id })
      ).token;
      await db.admin(
        "update public.receipt_tokens set expires_at = now() - interval '1 minute' where token_hash = encode(extensions.digest($1, 'sha256'), 'hex')",
        [t2],
      );
      expect(await db.rpc(null, "get_public_receipt", { p_token: t2 })).toBeNull();
      const revoked = await db.rpc<number>(A, "revoke_receipt_tokens", { p_sale_id: sale.id });
      expect(revoked).toBeGreaterThan(0);
      expect(await db.rpc(null, "get_public_receipt", { p_token: token })).toBeNull();
    });
  });

  describe("daily summary", () => {
    it("totals payment methods from payment records within shop-local day boundaries", async () => {
      const C = await db.createUser("summary@shop.test");
      const shop = (
        await db.rpc<{ shop: Shop }>(C, "create_shop", {
          p_name: "Summary Shop",
          p_timezone: "Asia/Kolkata",
        })
      ).shop;
      const cust = (
        await db.asUser(C, (q) =>
          q("insert into public.customers (shop_id, name) values ($1, 'Due') returning id", [
            shop.id,
          ]),
        )
      ).rows[0].id;
      const p = await product(C, shop.id, { name: "Thing", price: 100 });
      const cash = await checkout(C, shop.id, [{ product_id: p.id, quantity: 1 }], {
        p_payment_method: "cash",
      });
      await checkout(C, shop.id, [{ product_id: p.id, quantity: 2 }], { p_payment_method: "upi" });
      await checkout(C, shop.id, [{ product_id: p.id, quantity: 3 }], { p_payment_method: "card" });
      const credit = await checkout(C, shop.id, [{ product_id: p.id, quantity: 4 }], {
        p_payment_method: "credit",
        p_customer_id: cust,
      });
      await db.rpc(C, "record_sale_payment", {
        p_sale_id: credit.id,
        p_amount: 150,
        p_method: "cash",
      });
      const refunded = await checkout(C, shop.id, [{ product_id: p.id, quantity: 5 }], {
        p_payment_method: "cash",
      });
      await db.rpc(C, "refund_sale", { p_sale_id: refunded.id, p_reason: "Duplicate sale" });
      // a sale from yesterday 23:30 IST must not count today
      const old = await checkout(C, shop.id, [{ product_id: p.id, quantity: 9 }], {
        p_payment_method: "cash",
      });
      await db.admin(
        "update public.sales set created_at = ((now() at time zone 'Asia/Kolkata')::date - 1 + time '23:30') at time zone 'Asia/Kolkata' where id = $1",
        [old.id],
      );
      await db.admin(
        "update public.payments set created_at = ((now() at time zone 'Asia/Kolkata')::date - 1 + time '23:30') at time zone 'Asia/Kolkata' where sale_id = $1",
        [old.id],
      );

      const s = await db.rpc<Record<string, number>>(C, "daily_summary", { p_shop_id: shop.id });
      expect(s["salesCount"]).toBe(4);
      expect(s["totalSales"]).toBe(1000);
      expect(s["itemsSold"]).toBe(10);
      expect(s["cash"]).toBe(100 + 150 + 500); // includes the refunded sale's original cash payment
      expect(s["upi"]).toBe(200);
      expect(s["card"]).toBe(300);
      expect(s["credit"]).toBe(400);
      expect(s["refunds"]).toBe(500);
      expect(s["refundCount"]).toBe(1);
      expect(s["outstandingTotal"]).toBe(250);
      expect(cash.number).toBe(1001);

      const y = await db.rpc<Record<string, number>>(C, "daily_summary", {
        p_shop_id: shop.id,
        p_date: new Date(Date.now() - 864e5 + 5.5 * 36e5).toISOString().slice(0, 10),
      });
      expect(y["salesCount"]).toBe(1);
      expect(y["cash"]).toBe(900);
    });
  });

  describe("sales history", () => {
    it("filters by payment and search with pagination", async () => {
      const all = await db.rpc<{ total: number; items: { number: number; payment: string }[] }>(
        A,
        "list_sales",
        { p_shop_id: shopA.id, p_limit: 5 },
      );
      expect(all.items).toHaveLength(5);
      expect(all.total).toBeGreaterThan(5);
      const credit = await db.rpc<{ items: { payment: string }[] }>(A, "list_sales", {
        p_shop_id: shopA.id,
        p_payment_method: "credit",
      });
      expect(credit.items.length).toBeGreaterThan(0);
      expect(credit.items.every((s) => s.payment === "credit")).toBe(true);
      const byCustomer = await db.rpc<{ items: { customerName: string }[] }>(A, "list_sales", {
        p_shop_id: shopA.id,
        p_search: "rahul",
      });
      expect(byCustomer.items.every((s) => s.customerName === "Rahul")).toBe(true);
      const byNumber = await db.rpc<{ items: { number: number }[] }>(A, "list_sales", {
        p_shop_id: shopA.id,
        p_search: "#1001",
      });
      expect(byNumber.items.map((s) => s.number)).toContain(1001);
      const today = await db.rpc<{ total: number }>(A, "list_sales", {
        p_shop_id: shopA.id,
        p_range: "today",
      });
      expect(today.total).toBe(all.total);
    });
  });

  describe("CSV import", () => {
    it("rejects the whole batch when any row is invalid", async () => {
      const C = await db.createUser("import@shop.test");
      const shop = (await db.rpc<{ shop: Shop }>(C, "create_shop", { p_name: "Import Shop" })).shop;
      const err = await expectCode(
        db.rpc(C, "import_products", {
          p_shop_id: shop.id,
          p_rows: [
            { row: 2, name: "Good", price: 10 },
            { row: 3, name: "Bad", price: 0 },
          ],
        }),
        "IMPORT_INVALID",
      );
      expect(JSON.parse(err.detail!).errors).toEqual([{ row: 3, message: "Invalid price" }]);
      const n = await db.admin(
        "select count(*)::int as n from public.products where shop_id = $1",
        [shop.id],
      );
      expect(n.rows[0].n).toBe(0);

      const rows = [
        { row: 2, name: "Tee", price: 499, category: "Tops", stock: 10, barcode: "111" },
        { row: 3, name: "Shirt", price: 899, category: "tops" },
      ];
      const r1 = await db.rpc(C, "import_products", { p_shop_id: shop.id, p_rows: rows });
      expect(r1).toEqual({ created: 2, updated: 0, skipped: 0 });
      const cats = await db.admin(
        "select count(*)::int as n from public.categories where shop_id = $1",
        [shop.id],
      );
      expect(cats.rows[0].n).toBe(1);
      const r2 = await db.rpc(C, "import_products", { p_shop_id: shop.id, p_rows: rows });
      expect(r2).toEqual({ created: 0, updated: 0, skipped: 2 });
      const r3 = await db.rpc(C, "import_products", {
        p_shop_id: shop.id,
        p_rows: [{ row: 2, name: "Tee", price: 549, barcode: "111", stock: 4 }],
        p_duplicate_mode: "update",
      });
      expect(r3).toEqual({ created: 0, updated: 1, skipped: 0 });
      const tee = await db.admin(
        "select selling_price::float as price, stock_quantity::float as stock from public.products where shop_id = $1 and barcode = '111'",
        [shop.id],
      );
      expect(tee.rows[0]).toEqual({ price: 549, stock: 4 });
      const moves = await db.admin(
        "select movement_type, quantity::float as q from public.stock_movements where shop_id = $1 order by created_at",
        [shop.id],
      );
      expect(moves.rows).toEqual([
        { movement_type: "import", q: 10 },
        { movement_type: "import", q: -6 },
      ]);
    });
  });
});

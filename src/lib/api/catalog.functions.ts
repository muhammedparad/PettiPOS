import { createServerFn } from "@tanstack/react-start";
import { AppError } from "@/lib/errors";
import type { Category, Paged, Product, StockMovement } from "@/lib/domain/types";
import {
  categoryNameSchema,
  importSchema,
  parseInput,
  saveProductSchema,
  stockAdjustSchema,
} from "@/lib/domain/validation";
import { check, requireShop, run } from "@/lib/server/run.server";
import { z } from "zod";

const uuid = z.string().uuid();
const id = (v: unknown, what = "item") => {
  const r = uuid.safeParse(v);
  if (!r.success) throw new AppError("NOT_FOUND", `This ${what} could not be found.`);
  return r.data;
};

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------
export type ListProductsInput = {
  search?: string;
  categoryId?: string;
  includeInactive?: boolean;
  limit?: number;
  offset?: number;
};

export const listProductsFn = createServerFn({ method: "POST" })
  .validator((d: ListProductsInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      const limit = Math.min(Math.max(Number(data.limit) || 1000, 1), 2000);
      const offset = Math.max(Number(data.offset) || 0, 0);
      return check(
        await supabase.rpc("list_products", {
          p_shop_id: shopId,
          p_search: typeof data.search === "string" ? data.search.slice(0, 100) : null,
          p_category_id: data.categoryId ? id(data.categoryId, "category") : null,
          p_include_inactive: !!data.includeInactive,
          p_limit: limit,
          p_offset: offset,
        }),
      ) as Paged<Product>;
    }),
  );

export const findByBarcodeFn = createServerFn({ method: "POST" })
  .validator((d: { barcode: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const code = typeof data.barcode === "string" ? data.barcode.trim().slice(0, 64) : "";
      if (!code) return null;
      const { supabase, shopId } = await requireShop();
      return check(
        await supabase.rpc("find_by_barcode", { p_shop_id: shopId, p_barcode: code }),
      ) as {
        product: Product;
        variantId?: string;
      } | null;
    }),
  );

export type SaveProductInput = {
  product: {
    id?: string;
    name: string;
    price: number;
    costPrice?: number;
    categoryId?: string;
    barcode?: string;
    unit?: string;
    stock?: number;
  };
  variants?: {
    id?: string;
    name?: string;
    value: string;
    barcode?: string;
    priceOverride?: number;
    stock?: number;
  }[];
};

export const saveProductFn = createServerFn({ method: "POST" })
  .validator((d: SaveProductInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(saveProductSchema, data);
      const { supabase, shopId } = await requireShop();
      return check(
        await supabase.rpc("save_product", {
          p_shop_id: shopId,
          p_product: input.product,
          p_variants: input.variants ?? null,
        }),
      ) as Product;
    }),
  );

export const deleteProductFn = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("delete_product", { p_product_id: id(data.id, "product") }),
      ) as "deleted" | "deactivated";
    }),
  );

export type AdjustStockInput = {
  productId: string;
  variantId?: string;
  mode: "set" | "delta";
  quantity: number;
  reason?: string;
};

export const adjustStockFn = createServerFn({ method: "POST" })
  .validator((d: AdjustStockInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(stockAdjustSchema, data);
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("adjust_stock", {
          p_product_id: input.productId,
          p_variant_id: input.variantId ?? null,
          p_mode: input.mode,
          p_quantity: input.quantity,
          p_reason: input.reason ?? null,
        }),
      ) as Product;
    }),
  );

export const stockMovementsFn = createServerFn({ method: "POST" })
  .validator((d: { productId: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("list_stock_movements", {
          p_product_id: id(data.productId, "product"),
          p_limit: 20,
        }),
      ) as StockMovement[];
    }),
  );

export const productStatsFn = createServerFn({ method: "POST" })
  .validator((d: { productId: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireShop();
      return check(
        await supabase.rpc("product_stats", { p_product_id: id(data.productId, "product") }),
      ) as { unitsSold: number; revenue: number };
    }),
  );

// ---------------------------------------------------------------------------
// Categories (direct table access, protected by RLS + column privileges)
// ---------------------------------------------------------------------------
export const listCategoriesFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase, shopId } = await requireShop();
    const rows = check(
      await supabase
        .from("categories")
        .select("id, name")
        .eq("shop_id", shopId)
        .order("created_at")
        .order("id"),
    );
    return rows as Category[];
  }),
);

export const createCategoryFn = createServerFn({ method: "POST" })
  .validator((d: { name: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const name = parseInput(categoryNameSchema, data.name);
      const { supabase, shopId } = await requireShop();
      return check(
        await supabase
          .from("categories")
          .insert({ shop_id: shopId, name })
          .select("id, name")
          .single(),
      ) as Category;
    }),
  );

export const renameCategoryFn = createServerFn({ method: "POST" })
  .validator((d: { id: string; name: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const name = parseInput(categoryNameSchema, data.name);
      const { supabase, shopId } = await requireShop();
      const rows = check(
        await supabase
          .from("categories")
          .update({ name })
          .eq("id", id(data.id, "category"))
          .eq("shop_id", shopId)
          .select("id, name"),
      ) as Category[];
      if (!rows[0]) throw new AppError("CATEGORY_NOT_FOUND");
      return rows[0];
    }),
  );

/** Deleting a category never deletes products: they simply become uncategorised. */
export const deleteCategoryFn = createServerFn({ method: "POST" })
  .validator((d: { id: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      const rows = check(
        await supabase
          .from("categories")
          .delete()
          .eq("id", id(data.id, "category"))
          .eq("shop_id", shopId)
          .select("id"),
      ) as {
        id: string;
      }[];
      if (!rows[0]) throw new AppError("CATEGORY_NOT_FOUND");
      return true;
    }),
  );

// ---------------------------------------------------------------------------
// CSV import / export
// ---------------------------------------------------------------------------
export type ImportInput = {
  rows: {
    row: number;
    name: string;
    price: number;
    costPrice?: number | undefined;
    category?: string | undefined;
    barcode?: string | undefined;
    stock?: number | undefined;
    unit?: string | undefined;
  }[];
  duplicateMode: "skip" | "update";
};

export const importProductsFn = createServerFn({ method: "POST" })
  .validator((d: ImportInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(importSchema, data);
      const { supabase, shopId } = await requireShop();
      return check(
        await supabase.rpc("import_products", {
          p_shop_id: shopId,
          p_rows: input.rows,
          p_duplicate_mode: input.duplicateMode,
        }),
      ) as { created: number; updated: number; skipped: number };
    }),
  );

export type ExportRow = {
  name: string;
  price: number;
  costPrice?: number;
  category?: string;
  barcode?: string;
  stock?: number;
  unit: string;
  active: boolean;
};

/** All products of the caller's shop only (RLS + explicit shop filter), paged internally. */
export const exportProductsFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase, shopId } = await requireShop();
    const out: ExportRow[] = [];
    for (let from = 0; ; from += 1000) {
      const rows = check(
        await supabase
          .from("products")
          .select(
            "name, selling_price, cost_price, barcode, stock_quantity, stock_tracking_enabled, unit, is_active, category:categories(name)",
          )
          .eq("shop_id", shopId)
          .order("created_at")
          .order("id")
          .range(from, from + 999),
      ) as unknown as {
        name: string;
        selling_price: number;
        cost_price?: number;
        barcode?: string;
        stock_quantity?: number;
        stock_tracking_enabled: boolean;
        unit: string;
        is_active: boolean;
        category?: { name: string } | { name: string }[];
      }[];
      for (const r of rows) {
        const row: ExportRow = {
          name: r.name,
          price: Number(r.selling_price),
          unit: r.unit,
          active: r.is_active,
        };
        if (r.cost_price !== undefined) row.costPrice = Number(r.cost_price);
        const cat = Array.isArray(r.category) ? r.category[0]?.name : r.category?.name;
        if (cat) row.category = cat;
        if (r.barcode) row.barcode = r.barcode;
        if (r.stock_tracking_enabled && r.stock_quantity !== undefined)
          row.stock = Number(r.stock_quantity);
        out.push(row);
      }
      if (rows.length < 1000 || from > 50_000) break;
    }
    return out;
  }),
);

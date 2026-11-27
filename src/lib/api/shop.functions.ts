import { createServerFn } from "@tanstack/react-start";
import type { DailySummary, Membership, Shop } from "@/lib/domain/types";
import { createShopSchema, parseInput, shopPatchSchema } from "@/lib/domain/validation";
import { check, requireShop, requireUser, run } from "@/lib/server/run.server";

export type CreateShopInput = {
  name: string;
  shopType?: string;
  currency: string;
  language: string;
  timezone?: string;
  trackStock: boolean;
  useBarcode: boolean;
  phone?: string;
};

/** Creates the caller's shop and owner membership in one transaction (idempotent). */
export const createShopFn = createServerFn({ method: "POST" })
  .validator((d: CreateShopInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(createShopSchema, data);
      const { supabase } = await requireUser();
      const membership = check(
        await supabase.rpc("create_shop", {
          p_name: input.name,
          p_currency: input.currency,
          p_language: input.language,
          p_timezone: input.timezone,
          p_stock_tracking: input.trackStock,
          p_barcode: input.useBarcode,
          p_phone: input.phone ?? null,
          p_shop_type: input.shopType,
        }),
      ) as Membership;
      check(
        await supabase.rpc("activate_initial_shop_subscription", {
          p_shop_id: membership.shop.id,
        }),
      );
      return membership;
    }),
  );

export type ShopPatch = {
  name?: string;
  phone?: string | null;
  currency?: string;
  language?: string;
  timezone?: string;
  trackStock?: boolean;
  useBarcode?: boolean;
  defaultPayment?: "cash" | "upi" | "card";
  receiptSettings?: { footer?: string; showPhone?: boolean };
};

/** Owner-only settings update; validated here and again in the database. */
export const updateShopFn = createServerFn({ method: "POST" })
  .validator((d: ShopPatch) => d)
  .handler(({ data }) =>
    run(async () => {
      const patch = parseInput(shopPatchSchema, data);
      const { supabase, shopId } = await requireShop();
      return check(
        await supabase.rpc("update_shop", { p_shop_id: shopId, p_patch: patch }),
      ) as Shop;
    }),
  );

/** Daily totals with shop-local day boundaries; payment totals come from payment records. */
export const dailySummaryFn = createServerFn({ method: "POST" })
  .validator((d: { date?: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      const date =
        typeof data.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : null;
      return check(
        await supabase.rpc("daily_summary", { p_shop_id: shopId, p_date: date }),
      ) as DailySummary;
    }),
  );

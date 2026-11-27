import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type {
  BusinessAnalytics,
  LoyaltyCustomer,
  LoyaltyCustomerDetail,
  LoyaltySettings,
  OfferType,
  PromotionalOffer,
} from "@/lib/domain/types";
import { stripNulls } from "@/lib/domain/types";
import {
  adjustPointsSchema,
  analyticsDaysSchema,
  loyaltySettingsInputSchema,
  parseInput,
  promotionalOfferSchema,
  redeemPointsSchema,
} from "@/lib/domain/validation";
import { AppError } from "@/lib/errors";
import { check, requireShop, run } from "@/lib/server/run.server";

const customerUuid = z.string().uuid();

export const getLoyaltySettingsFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase, shopId } = await requireShop();
    const res = check(await supabase.rpc("get_loyalty_settings", { p_shop_id: shopId }));
    return stripNulls(res as LoyaltySettings);
  }),
);

export const upsertLoyaltySettingsFn = createServerFn({ method: "POST" })
  .validator((d: Omit<LoyaltySettings, "shopId">) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(loyaltySettingsInputSchema, data);
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("upsert_loyalty_settings", {
          p_shop_id: shopId,
          p_enabled: input.enabled,
          p_earn_amount: input.earnAmountPerPoint,
          p_point_value: input.pointValueAmount,
          p_min_redeem: input.minRedeemPoints,
          p_regular_orders: input.regularMinOrders,
          p_high_value: input.highValueMinSpent,
          p_inactive_days: input.inactiveDays,
        }),
      );
      return stripNulls(res as LoyaltySettings);
    }),
  );

export const listLoyaltyCustomersFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase, shopId } = await requireShop();
    const res = check(await supabase.rpc("list_loyalty_customers", { p_shop_id: shopId }));
    return stripNulls((res ?? []) as LoyaltyCustomer[]);
  }),
);

export const getCustomerLoyaltyDetailFn = createServerFn({ method: "POST" })
  .validator((d: { customerId: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const parsedId = customerUuid.safeParse(data.customerId);
      if (!parsedId.success) throw new AppError("NOT_FOUND");
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("get_customer_loyalty_detail", {
          p_shop_id: shopId,
          p_customer_id: parsedId.data,
        }),
      );
      return stripNulls(res as LoyaltyCustomerDetail);
    }),
  );

export const redeemCustomerPointsFn = createServerFn({ method: "POST" })
  .validator((d: { customerId: string; points: number; note?: string | undefined }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(redeemPointsSchema, data);
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("redeem_customer_points", {
          p_shop_id: shopId,
          p_customer_id: input.customerId,
          p_points: input.points,
          p_note: input.note ?? "Reward redemption",
        }),
      );
      return stripNulls(res as { pointsBalance: number; discountValue: number });
    }),
  );

export const adjustCustomerPointsFn = createServerFn({ method: "POST" })
  .validator((d: { customerId: string; pointsDelta: number; reason: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(adjustPointsSchema, data);
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("adjust_customer_points", {
          p_shop_id: shopId,
          p_customer_id: input.customerId,
          p_points_delta: input.pointsDelta,
          p_reason: input.reason,
        }),
      );
      return stripNulls(res as { pointsBalance: number; delta: number });
    }),
  );

export const listPromotionalOffersFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase, shopId } = await requireShop();
    const res = check(await supabase.rpc("list_promotional_offers", { p_shop_id: shopId }));
    return stripNulls((res ?? []) as PromotionalOffer[]);
  }),
);

export const upsertPromotionalOfferFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      id?: string | undefined;
      name: string;
      offerType: OfferType;
      discountValue: number;
      minPurchaseAmount?: number | undefined;
      pointsCost?: number | undefined;
      isActive: boolean;
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(promotionalOfferSchema, data);
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("upsert_promotional_offer", {
          p_shop_id: shopId,
          p_id: input.id ?? null,
          p_name: input.name,
          p_offer_type: input.offerType,
          p_discount_value: input.discountValue,
          p_min_purchase: input.minPurchaseAmount ?? null,
          p_points_cost: input.pointsCost ?? null,
          p_is_active: input.isActive,
        }),
      );
      return stripNulls(res as { id: string; name: string });
    }),
  );

export const getBusinessAnalyticsFn = createServerFn({ method: "POST" })
  .validator((d?: { days?: number | undefined }) => d ?? {})
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(analyticsDaysSchema, data);
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("get_business_analytics", {
          p_shop_id: shopId,
          p_days: input.days,
        }),
      );
      return stripNulls(res as BusinessAnalytics);
    }),
  );

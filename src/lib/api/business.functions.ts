import { createServerFn } from "@tanstack/react-start";
import type {
  BusinessAnalytics,
  LoyaltyCustomer,
  LoyaltyCustomerDetail,
  LoyaltySettings,
  OfferType,
  PromotionalOffer,
} from "@/lib/domain/types";
import { stripNulls } from "@/lib/domain/types";
import { check, requireShop, run } from "@/lib/server/run.server";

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
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("upsert_loyalty_settings", {
          p_shop_id: shopId,
          p_enabled: data.enabled,
          p_earn_amount: data.earnAmountPerPoint,
          p_point_value: data.pointValueAmount,
          p_min_redeem: data.minRedeemPoints,
          p_regular_orders: data.regularMinOrders,
          p_high_value: data.highValueMinSpent,
          p_inactive_days: data.inactiveDays,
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
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("get_customer_loyalty_detail", {
          p_shop_id: shopId,
          p_customer_id: data.customerId,
        }),
      );
      return stripNulls(res as LoyaltyCustomerDetail);
    }),
  );

export const redeemCustomerPointsFn = createServerFn({ method: "POST" })
  .validator((d: { customerId: string; points: number; note?: string | undefined }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("redeem_customer_points", {
          p_shop_id: shopId,
          p_customer_id: data.customerId,
          p_points: data.points,
          p_note: data.note ?? "Reward redemption",
        }),
      );
      return stripNulls(res as { pointsBalance: number; discountValue: number });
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
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("upsert_promotional_offer", {
          p_shop_id: shopId,
          p_id: data.id ?? null,
          p_name: data.name,
          p_offer_type: data.offerType,
          p_discount_value: data.discountValue,
          p_min_purchase: data.minPurchaseAmount ?? null,
          p_points_cost: data.pointsCost ?? null,
          p_is_active: data.isActive,
        }),
      );
      return stripNulls(res as { id: string; name: string });
    }),
  );

export const getBusinessAnalyticsFn = createServerFn({ method: "POST" })
  .validator((d?: { days?: number | undefined }) => d ?? {})
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("get_business_analytics", {
          p_shop_id: shopId,
          p_days: data.days ?? 30,
        }),
      );
      return stripNulls(res as BusinessAnalytics);
    }),
  );

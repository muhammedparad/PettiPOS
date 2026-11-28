import type { AccountContext, PlanTier, SubscriptionStatus } from "@/lib/domain/types";

export type StorageMode = "local" | "cloud";

export type PlanEntitlements = {
  tier: PlanTier;
  planName: string;
  subscriptionStatus: SubscriptionStatus;
  storageMode: StorageMode;
  productLimit: number; // -1 = unlimited
  cloudBackup: boolean;
  cloudSync: boolean;
  stockAlerts: boolean;
  customerCredit: boolean;
  csvTools: boolean;
  standardReports: boolean;
  basicCustomerInsights: boolean;
  loyalty: boolean;
  rewardRedemption: boolean;
  customerSegmentation: boolean;
  promotions: boolean;
  profitAnalysis: boolean;
  advancedProductInsights: boolean;
  advancedInventoryInsights: boolean;
  advancedReports: boolean;
  isBlocked: boolean;
};

export const FREE_PRODUCT_LIMIT = 10;

export function resolveEntitlements(ctx?: AccountContext | null): PlanEntitlements {
  const sub = ctx?.subscription;
  const plan = sub?.plan;
  const subStatus: SubscriptionStatus = sub?.status ?? "free";
  const rawTier =
    plan?.limits?.tier ??
    (plan?.slug === "starter-free"
      ? "free"
      : plan?.slug === "business"
        ? "business"
        : sub
          ? "pro"
          : "free");

  const tier: PlanTier =
    rawTier === "business" || rawTier === "pro" || rawTier === "free" ? rawTier : "pro";

  const isBlocked =
    subStatus === "expired" ||
    subStatus === "suspended" ||
    subStatus === "cancelled" ||
    subStatus === "pending";

  const effectiveTier: PlanTier = isBlocked ? "free" : tier;
  const isProOrAbove = !isBlocked && (effectiveTier === "pro" || effectiveTier === "business");
  const isBusiness = !isBlocked && effectiveTier === "business";

  const storageMode: StorageMode =
    effectiveTier === "free" || plan?.limits?.storage_mode === "local" ? "local" : "cloud";

  const productLimit =
    effectiveTier === "free"
      ? FREE_PRODUCT_LIMIT
      : typeof plan?.limits?.max_products === "number"
        ? plan.limits.max_products
        : effectiveTier === "pro"
          ? 2500
          : -1;

  return {
    tier: effectiveTier,
    planName:
      plan?.name ??
      (effectiveTier === "free" ? "Starter Free" : effectiveTier === "pro" ? "Pro" : "Business"),
    subscriptionStatus: subStatus,
    storageMode,
    productLimit,
    cloudBackup: isProOrAbove,
    cloudSync: isProOrAbove,
    stockAlerts: isProOrAbove,
    customerCredit: isProOrAbove,
    csvTools: isProOrAbove,
    standardReports: isProOrAbove,
    basicCustomerInsights: isProOrAbove,
    loyalty: isBusiness,
    rewardRedemption: isBusiness,
    customerSegmentation: isBusiness,
    promotions: isBusiness,
    profitAnalysis: isBusiness,
    advancedProductInsights: isBusiness,
    advancedInventoryInsights: isBusiness,
    advancedReports: isBusiness,
    isBlocked,
  };
}

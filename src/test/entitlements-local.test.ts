import { describe, expect, it } from "vitest";
import { FREE_PRODUCT_LIMIT, resolveEntitlements } from "@/lib/domain/entitlements";
import type { AccountContext, Plan, PlanTier, SubscriptionStatus } from "@/lib/domain/types";
import {
  adminUpsertPlanSchema,
  migrateLocalDataSchema,
  parseInput,
  promotionalOfferSchema,
  redeemPointsSchema,
} from "@/lib/domain/validation";
import { AppError } from "@/lib/errors";
import { localPosStore } from "@/lib/local-pos/store";
import { memoryKV } from "@/lib/offline/kv";

function makeCtx(
  slug: string,
  tier: PlanTier,
  status: SubscriptionStatus,
  maxProducts: number,
): AccountContext {
  const plan: Plan = {
    id: `plan-${slug}`,
    slug,
    name: slug === "starter-free" ? "Starter Free" : slug === "business" ? "Business" : "Pro",
    description: "",
    priceAmount: slug === "starter-free" ? 0 : slug === "business" ? 799 : 499,
    currency: "INR",
    billingCycle: slug === "starter-free" ? "free" : "monthly",
    trialDays: slug === "starter-free" ? 0 : 14,
    features: [],
    limits: {
      tier,
      storage_mode: tier === "free" ? "local" : "cloud",
      max_products: maxProducts,
      max_monthly_sales: -1,
      max_staff: 1,
    },
    isActive: true,
    isPublic: true,
    sortOrder: 1,
  };

  return {
    profile: {
      userId: "user-1",
      email: "owner@example.com",
      fullName: "Shop Owner",
      approvalStatus: "approved",
      isSuperAdmin: false,
    },
    membership: {
      role: "owner",
      shop: {
        id: "shop-1",
        name: "My Shop",
        shopType: "retail",
        currency: "INR",
        language: "English",
        timezone: "Asia/Kolkata",
        trackStock: true,
        useBarcode: false,
        defaultPayment: "cash",
        receiptSettings: { showPhone: false },
      },
    },
    subscription: {
      id: "sub-1",
      shopId: "shop-1",
      planId: plan.id,
      status,
      currentPeriodStart: new Date().toISOString(),
      plan,
    },
  };
}

describe("resolveEntitlements", () => {
  it("enforces Free plan local-only storage and 10 product cap", () => {
    const e = resolveEntitlements(makeCtx("starter-free", "free", "free", 10));
    expect(e.tier).toBe("free");
    expect(e.storageMode).toBe("local");
    expect(e.productLimit).toBe(FREE_PRODUCT_LIMIT);
    expect(e.cloudSync).toBe(false);
    expect(e.cloudBackup).toBe(false);
    expect(e.customerCredit).toBe(false);
    expect(e.csvTools).toBe(false);
    expect(e.loyalty).toBe(false);
    expect(e.promotions).toBe(false);
    expect(e.profitAnalysis).toBe(false);
  });

  it("enforces Pro plan cloud features while blocking Business features", () => {
    const e = resolveEntitlements(makeCtx("pro", "pro", "active", 2500));
    expect(e.tier).toBe("pro");
    expect(e.storageMode).toBe("cloud");
    expect(e.productLimit).toBe(2500);
    expect(e.cloudSync).toBe(true);
    expect(e.stockAlerts).toBe(true);
    expect(e.customerCredit).toBe(true);
    expect(e.csvTools).toBe(true);
    expect(e.standardReports).toBe(true);
    expect(e.loyalty).toBe(false);
    expect(e.customerSegmentation).toBe(false);
    expect(e.promotions).toBe(false);
    expect(e.profitAnalysis).toBe(false);
  });

  it("unlocks all Business features on active or trial Business subscription", () => {
    for (const status of ["active", "trial"] as const) {
      const e = resolveEntitlements(makeCtx("business", "business", status, -1));
      expect(e.tier).toBe("business");
      expect(e.storageMode).toBe("cloud");
      expect(e.productLimit).toBe(-1);
      expect(e.loyalty).toBe(true);
      expect(e.rewardRedemption).toBe(true);
      expect(e.customerSegmentation).toBe(true);
      expect(e.promotions).toBe(true);
      expect(e.profitAnalysis).toBe(true);
      expect(e.advancedInventoryInsights).toBe(true);
    }
  });

  it("revokes paid cloud entitlements when subscription is expired, suspended, or pending", () => {
    for (const status of ["expired", "suspended", "cancelled", "pending"] as const) {
      const e = resolveEntitlements(makeCtx("business", "business", status, -1));
      expect(e.isBlocked).toBe(true);
      expect(e.storageMode).toBe("local");
      expect(e.cloudSync).toBe(false);
      expect(e.loyalty).toBe(false);
    }
  });
});

describe("localPosStore (Free plan IndexedDB engine)", () => {
  it("allows up to 10 products and rejects the 11th with PLAN_LIMIT_PRODUCTS", async () => {
    const kv = memoryKV();
    const shopId = "shop-free-1";
    for (let i = 1; i <= 10; i++) {
      await localPosStore.saveProduct(
        shopId,
        { product: { name: `Item ${i}`, price: 100 + i } },
        kv,
      );
    }
    const list = await localPosStore.listProducts(shopId, {}, kv);
    expect(list.total).toBe(10);

    await expect(
      localPosStore.saveProduct(shopId, { product: { name: "Item 11", price: 200 } }, kv),
    ).rejects.toMatchObject({ code: "PLAN_LIMIT_PRODUCTS" } satisfies Partial<AppError>);
  });

  it("blocks duplicate barcodes including UPC-A / EAN-13 zero-prefix equivalents on Free plan", async () => {
    const kv = memoryKV();
    const shopId = "shop-free-dup";
    await localPosStore.saveProduct(
      shopId,
      { product: { name: "Soda", price: 40, barcode: "012345678905" } },
      kv,
    );
    await expect(
      localPosStore.saveProduct(
        shopId,
        { product: { name: "Soda Copy", price: 40, barcode: "0012345678905" } },
        kv,
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_BARCODE" } satisfies Partial<AppError>);
  });

  it("completes local cash checkout, blocks credit checkout, supports refund restock, and exports migration bundle", async () => {
    const kv = memoryKV();
    const shopId = "shop-free-2";
    const prod = await localPosStore.saveProduct(
      shopId,
      { product: { name: "Tea Pack", price: 50, stock: 10 } },
      kv,
    );
    const cust = await localPosStore.createCustomer(
      shopId,
      { name: "Asha", phone: "9876543210" },
      kv,
    );

    await expect(
      localPosStore.checkout(
        shopId,
        {
          items: [{ productId: prod.id, quantity: 1 }],
          discount: 0,
          paymentMethod: "credit",
          customerId: cust.id,
          localTransactionId: "tx-credit-1",
        },
        kv,
      ),
    ).rejects.toMatchObject({ code: "PLAN_REQUIRED_PRO" } satisfies Partial<AppError>);

    const sale = await localPosStore.checkout(
      shopId,
      {
        items: [{ productId: prod.id, quantity: 3 }],
        discount: 10,
        paymentMethod: "cash",
        customerId: cust.id,
        localTransactionId: "tx-cash-1",
      },
      kv,
    );
    expect(sale.total).toBe(140);
    expect(sale.status).toBe("completed");

    const afterSaleProd = await localPosStore.listProducts(shopId, {}, kv);
    expect(afterSaleProd.items[0]?.stock).toBe(7);

    const summaryBeforeRefund = await localPosStore.dailySummary(
      shopId,
      sale.date.slice(0, 10),
      kv,
    );
    expect(summaryBeforeRefund.totalSales).toBe(140);
    expect(summaryBeforeRefund.cash).toBe(140);
    expect(summaryBeforeRefund.itemsSold).toBe(3);

    await localPosStore.refundSale(shopId, sale.id, "Returned", true, kv);
    const afterRefundProd = await localPosStore.listProducts(shopId, {}, kv);
    expect(afterRefundProd.items[0]?.stock).toBe(10);

    const bundle = await localPosStore.exportMigrationBundle(shopId, kv);
    expect(bundle.products).toHaveLength(1);
    expect(bundle.customers).toHaveLength(1);
  });

  it("rejects duplicate barcodes and invalid prices locally", async () => {
    const kv = memoryKV();
    const shopId = "shop-free-dup";
    await localPosStore.saveProduct(
      shopId,
      { product: { name: "Item A", price: 50, barcode: "890123456" } },
      kv,
    );
    await expect(
      localPosStore.saveProduct(
        shopId,
        { product: { name: "Item B", price: 60, barcode: "890123456" } },
        kv,
      ),
    ).rejects.toMatchObject({ code: "DUPLICATE_BARCODE" } satisfies Partial<AppError>);

    await expect(
      localPosStore.saveProduct(shopId, { product: { name: "Free Item", price: 0 } }, kv),
    ).rejects.toMatchObject({ code: "VALIDATION" } satisfies Partial<AppError>);
  });
});

describe("SaaS & Business Zod validation schemas", () => {
  it("rejects invalid promotional percentages, point redemptions, and oversized migrations", () => {
    expect(() =>
      parseInput(promotionalOfferSchema, {
        name: "Bad Offer",
        offerType: "percentage",
        discountValue: 150,
        isActive: true,
      }),
    ).toThrow(/100%/);

    expect(() =>
      parseInput(redeemPointsSchema, {
        customerId: "11111111-1111-4111-8111-111111111111",
        points: 0,
      }),
    ).toThrow(/at least 1/);

    expect(() =>
      parseInput(adminUpsertPlanSchema, {
        slug: "BAD SLUG!",
        name: "Plan",
        description: "",
        priceAmount: 100,
        currency: "INR",
        billingCycle: "monthly",
        trialDays: 0,
        features: ["Feature"],
        limits: {},
        isActive: true,
        isPublic: true,
        sortOrder: 1,
      }),
    ).toThrow(/Slug/);

    expect(() =>
      parseInput(migrateLocalDataSchema, {
        shopId: "not-a-uuid",
        products: [],
        customers: [],
      }),
    ).toThrow();
  });
});

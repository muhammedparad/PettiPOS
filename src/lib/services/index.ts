// Client service layer. UI components never call the database directly: they call these
// services, which either route to local IndexedDB (Free plan) or server functions (Pro/Business).
import { AppError, unwrap } from "@/lib/errors";
import { resolveEntitlements, type PlanEntitlements } from "@/lib/domain/entitlements";
import type { AccountContext } from "@/lib/domain/types";
import { localPosStore } from "@/lib/local-pos/store";
import * as auth from "@/lib/api/auth.functions";
import * as shop from "@/lib/api/shop.functions";
import * as catalog from "@/lib/api/catalog.functions";
import * as customers from "@/lib/api/customers.functions";
import * as sales from "@/lib/api/sales.functions";
import * as platform from "@/lib/api/platform.functions";
import * as business from "@/lib/api/business.functions";

export type { SessionInfo } from "@/lib/api/auth.functions";
export type { UpsertPlanInput } from "@/lib/api/platform.functions";
export type { CheckoutInput, ListSalesInput } from "@/lib/api/sales.functions";
export type {
  SaveProductInput,
  ImportInput,
  ExportRow,
  ListProductsInput,
} from "@/lib/api/catalog.functions";
export type { ShopPatch, CreateShopInput } from "@/lib/api/shop.functions";
export type { CustomerInput } from "@/lib/api/customers.functions";

let runtimeScope: { shopId?: string | undefined; entitlements: PlanEntitlements } = {
  entitlements: resolveEntitlements(null),
};

export function setServiceRuntimeContext(
  shopId: string | undefined,
  ctx: AccountContext | null | undefined,
) {
  runtimeScope = { shopId, entitlements: resolveEntitlements(ctx) };
}

export function getServiceEntitlements(): PlanEntitlements {
  return runtimeScope.entitlements;
}

const isLocalMode = () =>
  !!runtimeScope.shopId &&
  (runtimeScope.shopId.startsWith("pending-preview-") ||
    runtimeScope.entitlements.storageMode === "local");
const localShopId = () => runtimeScope.shopId!;

export const authService = {
  session: () => unwrap(auth.getSessionFn()),
  signUp: (data: {
    name: string;
    email: string;
    phone: string;
    password: string;
    planSlug?: string | undefined;
  }) => unwrap(auth.signUpFn({ data })),
  signIn: (data: { email: string; password: string }) => unwrap(auth.signInFn({ data })),
  signOut: () => unwrap(auth.signOutFn()),
  requestPasswordReset: (email: string) => unwrap(auth.requestPasswordResetFn({ data: { email } })),
  resendConfirmation: (email: string) => unwrap(auth.resendConfirmationFn({ data: { email } })),
  verifySignupOtp: (data: { email: string; token: string }) =>
    unwrap(auth.verifySignupOtpFn({ data })),
  completeLink: (data: { code?: string; tokenHash?: string; type?: string; next?: string }) =>
    unwrap(auth.completeAuthLinkFn({ data })),
  updatePassword: (password: string) => unwrap(auth.updatePasswordFn({ data: { password } })),
  updateAccount: (data: { name: string; email: string }) => unwrap(auth.updateAccountFn({ data })),
};

export const shopService = {
  create: (data: shop.CreateShopInput) => unwrap(shop.createShopFn({ data })),
};

export const settingsService = {
  update: (patch: shop.ShopPatch) => {
    if (runtimeScope.shopId?.startsWith("pending-preview-")) {
      return Promise.reject(
        new AppError("FORBIDDEN", "Shop settings save to the cloud once your account is approved."),
      );
    }
    return unwrap(shop.updateShopFn({ data: patch }));
  },
};

export const productService = {
  list: (data: catalog.ListProductsInput) =>
    isLocalMode()
      ? localPosStore.listProducts(localShopId(), data)
      : unwrap(catalog.listProductsFn({ data })),
  save: (data: catalog.SaveProductInput) =>
    isLocalMode()
      ? localPosStore.saveProduct(localShopId(), data)
      : unwrap(catalog.saveProductFn({ data })),
  remove: (id: string) =>
    isLocalMode()
      ? localPosStore.deleteProduct(localShopId(), id)
      : unwrap(catalog.deleteProductFn({ data: { id } })),
  findByBarcode: (barcode: string) =>
    isLocalMode()
      ? localPosStore.findByBarcode(localShopId(), barcode)
      : unwrap(catalog.findByBarcodeFn({ data: { barcode } })),
  stats: (productId: string) =>
    isLocalMode()
      ? Promise.resolve({ unitsSold: 0, revenue: 0 })
      : unwrap(catalog.productStatsFn({ data: { productId } })),
};

export const categoryService = {
  list: () =>
    isLocalMode()
      ? localPosStore.listCategories(localShopId())
      : unwrap(catalog.listCategoriesFn()),
  create: (name: string) =>
    isLocalMode()
      ? localPosStore.createCategory(localShopId(), name)
      : unwrap(catalog.createCategoryFn({ data: { name } })),
  rename: (id: string, name: string) =>
    isLocalMode()
      ? localPosStore.renameCategory(localShopId(), id, name)
      : unwrap(catalog.renameCategoryFn({ data: { id, name } })),
  remove: (id: string) =>
    isLocalMode()
      ? localPosStore.deleteCategory(localShopId(), id)
      : unwrap(catalog.deleteCategoryFn({ data: { id } })),
};

export const stockService = {
  adjust: (data: catalog.AdjustStockInput) => {
    if (isLocalMode()) {
      return Promise.reject(
        new AppError("PLAN_REQUIRED_PRO", "Full inventory adjustments require Pro."),
      );
    }
    return unwrap(catalog.adjustStockFn({ data }));
  },
  movements: (productId: string) =>
    isLocalMode() ? Promise.resolve([]) : unwrap(catalog.stockMovementsFn({ data: { productId } })),
};

export const customerService = {
  list: (data: { search?: string; limit?: number; offset?: number }) =>
    isLocalMode()
      ? localPosStore.listCustomers(localShopId(), data.search, data.limit, data.offset)
      : unwrap(customers.listCustomersFn({ data })),
  get: (id: string) =>
    isLocalMode()
      ? localPosStore.getCustomer(localShopId(), id)
      : unwrap(customers.getCustomerFn({ data: { id } })),
  create: (data: customers.CustomerInput) =>
    isLocalMode()
      ? localPosStore.createCustomer(localShopId(), data)
      : unwrap(customers.createCustomerFn({ data })),
  update: (id: string, data: customers.CustomerInput) =>
    isLocalMode()
      ? localPosStore.updateCustomer(localShopId(), id, data)
      : unwrap(customers.updateCustomerFn({ data: { ...data, id } })),
};

export const checkoutService = {
  checkout: (data: sales.CheckoutInput) =>
    isLocalMode()
      ? localPosStore.checkout(localShopId(), data)
      : unwrap(sales.checkoutFn({ data })),
};

export const salesService = {
  list: (data: sales.ListSalesInput) =>
    isLocalMode()
      ? localPosStore.listSales(localShopId(), data)
      : unwrap(sales.listSalesFn({ data })),
  get: (id: string) =>
    isLocalMode()
      ? localPosStore.getSale(localShopId(), id)
      : unwrap(sales.getSaleFn({ data: { id } })),
  refund: (data: { saleId: string; reason: string; restock?: boolean }) =>
    isLocalMode()
      ? localPosStore.refundSale(localShopId(), data.saleId, data.reason, data.restock)
      : unwrap(sales.refundSaleFn({ data })),
};

export const paymentService = {
  recordForSale: (data: {
    saleId: string;
    amount: number;
    method: "cash" | "upi" | "card";
    reference?: string;
  }) => {
    if (isLocalMode()) {
      return Promise.reject(
        new AppError("PLAN_REQUIRED_PRO", "Customer credit tracking requires Pro (₹499/month)."),
      );
    }
    return unwrap(sales.recordSalePaymentFn({ data }));
  },
  recordForCustomer: (data: {
    customerId: string;
    amount: number;
    method: "cash" | "upi" | "card";
    reference?: string;
  }) => {
    if (isLocalMode()) {
      return Promise.reject(
        new AppError("PLAN_REQUIRED_PRO", "Customer credit tracking requires Pro (₹499/month)."),
      );
    }
    return unwrap(customers.recordCustomerPaymentFn({ data }));
  },
  settleObligation: (data: {
    customerId: string;
    amount: number;
    method: "cash" | "upi" | "card";
    note?: string;
  }) => {
    if (isLocalMode()) {
      return Promise.reject(
        new AppError("PLAN_REQUIRED_PRO", "Customer balance settlement requires Pro (₹499/month)."),
      );
    }
    return unwrap(customers.settleCustomerObligationFn({ data }));
  },
};

export const receiptService = {
  createLink: (saleId: string) => {
    if (isLocalMode()) {
      return Promise.reject(
        new AppError("PLAN_REQUIRED_PRO", "Cloud digital receipt links require Pro (₹499/month)."),
      );
    }
    return unwrap(sales.createReceiptLinkFn({ data: { saleId } }));
  },
  getPublic: (token: string) => unwrap(sales.getPublicReceiptFn({ data: { token } })),
};

export const reportService = {
  dailySummary: (date?: string) =>
    isLocalMode()
      ? localPosStore.dailySummary(localShopId(), date)
      : unwrap(shop.dailySummaryFn({ data: date ? { date } : {} })),
};

export const importExportService = {
  importProducts: (data: catalog.ImportInput) => {
    if (isLocalMode()) {
      return Promise.reject(
        new AppError("PLAN_REQUIRED_PRO", "CSV import requires Pro (₹499/month) or Business."),
      );
    }
    return unwrap(catalog.importProductsFn({ data }));
  },
  exportProducts: () => {
    if (isLocalMode()) {
      return Promise.reject(
        new AppError("PLAN_REQUIRED_PRO", "CSV export requires Pro (₹499/month) or Business."),
      );
    }
    return unwrap(catalog.exportProductsFn());
  },
};

export const platformService = {
  publicPlans: () => unwrap(platform.getPublicPlansFn()),
  accountContext: () => unwrap(platform.getAccountContextFn()),
  registerIntent: (data: {
    planSlug?: string | undefined;
    fullName?: string | undefined;
    phone?: string | undefined;
  }) => unwrap(platform.registerAccountIntentFn({ data })),
  activateInitialSubscription: (shopId: string) =>
    unwrap(platform.activateInitialSubscriptionFn({ data: { shopId } })),
  requestPlanTransition: (data: { shopId: string; targetPlanSlug: string }) =>
    unwrap(platform.requestPlanTransitionFn({ data })),
  migrateLocalData: (data: Parameters<typeof platform.migrateLocalDataToCloudFn>[0]["data"]) =>
    unwrap(platform.migrateLocalDataToCloudFn({ data })),
  adminListRegistrations: () => unwrap(platform.adminListRegistrationsFn()),
  adminReviewUser: (data: {
    userId: string;
    decision: "approve" | "reject" | "suspend" | "reactivate";
    reason?: string | undefined;
  }) => unwrap(platform.adminReviewUserFn({ data })),
  adminDeleteUser: (userId: string) => unwrap(platform.adminDeleteUserFn({ data: { userId } })),
  adminListPlans: () => unwrap(platform.adminListPlansFn()),
  adminUpsertPlan: (data: platform.UpsertPlanInput) => unwrap(platform.adminUpsertPlanFn({ data })),
  adminListSubscriptions: () => unwrap(platform.adminListSubscriptionsFn()),
  adminUpdateSubscription: (data: {
    shopId: string;
    planId: string;
    status: "free" | "trial" | "pending" | "active" | "expired" | "cancelled" | "suspended";
    reason?: string | undefined;
  }) => unwrap(platform.adminUpdateSubscriptionFn({ data })),
  adminSetUserPlan: (data: { userId: string; planId: string }) =>
    unwrap(platform.adminSetUserPlanFn({ data })),
  adminListAuditLogs: (limit?: number) =>
    unwrap(platform.adminListAuditLogsFn({ data: limit ? { limit } : {} })),
};

export const businessService = {
  loyaltySettings: () => unwrap(business.getLoyaltySettingsFn()),
  saveLoyaltySettings: (data: Parameters<typeof business.upsertLoyaltySettingsFn>[0]["data"]) =>
    unwrap(business.upsertLoyaltySettingsFn({ data })),
  loyaltyCustomers: () => unwrap(business.listLoyaltyCustomersFn()),
  customerDetail: (customerId: string) =>
    unwrap(business.getCustomerLoyaltyDetailFn({ data: { customerId } })),
  redeemPoints: (data: { customerId: string; points: number; note?: string | undefined }) =>
    unwrap(business.redeemCustomerPointsFn({ data })),
  adjustPoints: (data: { customerId: string; pointsDelta: number; reason: string }) =>
    unwrap(business.adjustCustomerPointsFn({ data })),
  offers: () => unwrap(business.listPromotionalOffersFn()),
  saveOffer: (data: Parameters<typeof business.upsertPromotionalOfferFn>[0]["data"]) =>
    unwrap(business.upsertPromotionalOfferFn({ data })),
  analytics: (days?: number) =>
    unwrap(business.getBusinessAnalyticsFn({ data: days ? { days } : {} })),
};

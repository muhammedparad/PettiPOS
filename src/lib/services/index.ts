// Client service layer. UI components never call the database directly: they call these
// services, which call server functions and turn their Result into data or an AppError.
import { unwrap } from "@/lib/errors";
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

export const authService = {
  session: () => unwrap(auth.getSessionFn()),
  signUp: (data: { name: string; email: string; password: string; planSlug?: string | undefined }) =>
    unwrap(auth.signUpFn({ data })),
  signIn: (data: { email: string; password: string }) => unwrap(auth.signInFn({ data })),
  signOut: () => unwrap(auth.signOutFn()),
  requestPasswordReset: (email: string) => unwrap(auth.requestPasswordResetFn({ data: { email } })),
  resendConfirmation: (email: string) => unwrap(auth.resendConfirmationFn({ data: { email } })),
  completeLink: (data: { code?: string; tokenHash?: string; type?: string; next?: string }) =>
    unwrap(auth.completeAuthLinkFn({ data })),
  updatePassword: (password: string) => unwrap(auth.updatePasswordFn({ data: { password } })),
  updateAccount: (data: { name: string; email: string }) => unwrap(auth.updateAccountFn({ data })),
};

export const shopService = {
  create: (data: shop.CreateShopInput) => unwrap(shop.createShopFn({ data })),
};

export const settingsService = {
  update: (patch: shop.ShopPatch) => unwrap(shop.updateShopFn({ data: patch })),
};

export const productService = {
  list: (data: catalog.ListProductsInput) => unwrap(catalog.listProductsFn({ data })),
  save: (data: catalog.SaveProductInput) => unwrap(catalog.saveProductFn({ data })),
  remove: (id: string) => unwrap(catalog.deleteProductFn({ data: { id } })),
  findByBarcode: (barcode: string) => unwrap(catalog.findByBarcodeFn({ data: { barcode } })),
  stats: (productId: string) => unwrap(catalog.productStatsFn({ data: { productId } })),
};

export const categoryService = {
  list: () => unwrap(catalog.listCategoriesFn()),
  create: (name: string) => unwrap(catalog.createCategoryFn({ data: { name } })),
  rename: (id: string, name: string) => unwrap(catalog.renameCategoryFn({ data: { id, name } })),
  remove: (id: string) => unwrap(catalog.deleteCategoryFn({ data: { id } })),
};

export const stockService = {
  adjust: (data: catalog.AdjustStockInput) => unwrap(catalog.adjustStockFn({ data })),
  movements: (productId: string) => unwrap(catalog.stockMovementsFn({ data: { productId } })),
};

export const customerService = {
  list: (data: { search?: string; limit?: number; offset?: number }) =>
    unwrap(customers.listCustomersFn({ data })),
  get: (id: string) => unwrap(customers.getCustomerFn({ data: { id } })),
  create: (data: customers.CustomerInput) => unwrap(customers.createCustomerFn({ data })),
  update: (id: string, data: customers.CustomerInput) =>
    unwrap(customers.updateCustomerFn({ data: { ...data, id } })),
};

export const checkoutService = {
  checkout: (data: sales.CheckoutInput) => unwrap(sales.checkoutFn({ data })),
};

export const salesService = {
  list: (data: sales.ListSalesInput) => unwrap(sales.listSalesFn({ data })),
  get: (id: string) => unwrap(sales.getSaleFn({ data: { id } })),
  refund: (data: { saleId: string; reason: string; restock?: boolean }) =>
    unwrap(sales.refundSaleFn({ data })),
};

export const paymentService = {
  recordForSale: (data: {
    saleId: string;
    amount: number;
    method: "cash" | "upi" | "card";
    reference?: string;
  }) => unwrap(sales.recordSalePaymentFn({ data })),
  recordForCustomer: (data: {
    customerId: string;
    amount: number;
    method: "cash" | "upi" | "card";
    reference?: string;
  }) => unwrap(customers.recordCustomerPaymentFn({ data })),
};

export const receiptService = {
  createLink: (saleId: string) => unwrap(sales.createReceiptLinkFn({ data: { saleId } })),
  getPublic: (token: string) => unwrap(sales.getPublicReceiptFn({ data: { token } })),
};

export const reportService = {
  dailySummary: (date?: string) => unwrap(shop.dailySummaryFn({ data: date ? { date } : {} })),
};

export const importExportService = {
  importProducts: (data: catalog.ImportInput) => unwrap(catalog.importProductsFn({ data })),
  exportProducts: () => unwrap(catalog.exportProductsFn()),
};

export const platformService = {
  publicPlans: () => unwrap(platform.getPublicPlansFn()),
  accountContext: () => unwrap(platform.getAccountContextFn()),
  registerIntent: (data: { planSlug?: string | undefined; fullName?: string | undefined }) =>
    unwrap(platform.registerAccountIntentFn({ data })),
  activateInitialSubscription: (shopId: string) =>
    unwrap(platform.activateInitialSubscriptionFn({ data: { shopId } })),
  adminListRegistrations: () => unwrap(platform.adminListRegistrationsFn()),
  adminReviewUser: (data: {
    userId: string;
    decision: "approve" | "reject" | "suspend" | "reactivate";
    reason?: string | undefined;
  }) => unwrap(platform.adminReviewUserFn({ data })),
  adminListPlans: () => unwrap(platform.adminListPlansFn()),
  adminUpsertPlan: (data: platform.UpsertPlanInput) =>
    unwrap(platform.adminUpsertPlanFn({ data })),
  adminListSubscriptions: () => unwrap(platform.adminListSubscriptionsFn()),
  adminUpdateSubscription: (data: {
    shopId: string;
    planId: string;
    status: "free" | "trial" | "pending" | "active" | "expired" | "cancelled" | "suspended";
    reason?: string | undefined;
  }) => unwrap(platform.adminUpdateSubscriptionFn({ data })),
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
  offers: () => unwrap(business.listPromotionalOffersFn()),
  saveOffer: (data: Parameters<typeof business.upsertPromotionalOfferFn>[0]["data"]) =>
    unwrap(business.upsertPromotionalOfferFn({ data })),
  analytics: (days?: number) => unwrap(business.getBusinessAnalyticsFn({ data: days ? { days } : {} })),
};

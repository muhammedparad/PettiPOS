// Shared domain types. Server RPCs return exactly these shapes (camelCase JSON);
// `normalize*` helpers turn database nulls into undefined for the UI.

export type PaymentMethod = "cash" | "upi" | "card" | "credit";
export type CollectMethod = Exclude<PaymentMethod, "credit">;
export type RecordedPaymentMethod = CollectMethod | "shop_credit";
export type PaymentStatus = "paid" | "partial" | "unpaid";
export type SaleStatus = "completed" | "refunded" | "voided";
export type Currency = "INR" | "USD" | "AED" | "EUR" | "GBP";
export type Language = "English" | "Malayalam" | "Hindi";

export type ReceiptSettings = { footer?: string | undefined; showPhone?: boolean | undefined };

export type Shop = {
  id: string;
  name: string;
  shopType: string;
  phone?: string | undefined;
  currency: string;
  language: string;
  timezone: string;
  trackStock: boolean;
  useBarcode: boolean;
  defaultPayment: CollectMethod;
  receiptSettings: ReceiptSettings;
};

export type User = {
  id: string;
  name: string;
  email: string;
  emailConfirmed: boolean;
  pendingEmail?: string | undefined;
};

export type Membership = { role: "owner" | "staff"; shop: Shop };

export type Category = { id: string; name: string };

export type Variant = {
  id: string;
  name: string;
  value: string;
  barcode?: string | undefined;
  priceOverride?: number | undefined;
  stock?: number | undefined;
};

export type Product = {
  id: string;
  name: string;
  price: number;
  costPrice?: number | undefined;
  categoryId?: string | undefined;
  barcode?: string | undefined;
  /** Undefined when stock is not tracked for this product. */
  stock?: number | undefined;
  trackStock: boolean;
  unit: string;
  active: boolean;
  variants: Variant[];
};

export type Customer = {
  id: string;
  name: string;
  phone?: string | undefined;
  customerCode?: string | undefined;
  notes?: string | undefined;
  /** Customer owes shop (unpaid/partial credit sales). Never merged with changeOwed. */
  outstanding: number;
  /** Shop owes customer (unhanded change / store credit owed). Never merged with outstanding. */
  changeOwed?: number | undefined;
  /** Available loyalty points (populated for Business tier shops). */
  pointsBalance?: number | undefined;
  totalSpent: number;
  salesCount: number;
  lastPurchaseAt?: string | undefined;
};

export type SaleLine = {
  id: string;
  productId?: string | undefined;
  variantId?: string | undefined;
  name: string;
  variantLabel?: string | undefined;
  price: number;
  qty: number;
  rowTotal: number;
};

export type SalePayment = {
  id: string;
  kind: "payment" | "refund";
  method: RecordedPaymentMethod;
  amount: number;
  reference?: string | undefined;
  date: string;
};

export type SaleCustomer = { id: string; name: string; phone?: string | undefined };

export type Sale = {
  id: string;
  /** Undefined only for an offline sale that has not synced yet. */
  number?: number | undefined;
  date: string;
  lines: SaleLine[];
  subtotal: number;
  discount: number;
  total: number;
  payment: PaymentMethod;
  paidAmount: number;
  refundedAmount: number;
  outstandingAmount: number;
  amountTendered?: number | undefined;
  changeDue?: number | undefined;
  changeReturned?: number | undefined;
  changeOwed?: number | undefined;
  paymentConfirmed?: boolean | undefined;
  pointsRedeemed?: number | undefined;
  pointsDiscount?: number | undefined;
  paymentStatus: PaymentStatus;
  status: SaleStatus;
  refundReason?: string | undefined;
  note?: string | undefined;
  customerId?: string | undefined;
  customer?: SaleCustomer | undefined;
  payments: SalePayment[];
  /** Set when this sale is waiting in the offline queue. */
  pendingSync?: boolean | undefined;
};

export type SaleSummary = {
  id: string;
  number: number;
  date: string;
  total: number;
  payment: PaymentMethod;
  paymentStatus: PaymentStatus;
  outstandingAmount: number;
  status: SaleStatus;
  customerId?: string | undefined;
  customerName?: string | undefined;
};

export type CustomerPayment = {
  id: string;
  saleId: string;
  saleNumber: number;
  kind: "payment" | "refund";
  method: RecordedPaymentMethod;
  amount: number;
  reference?: string | undefined;
  date: string;
};

export type CustomerObligation = {
  id: string;
  saleId?: string | undefined;
  saleNumber?: number | undefined;
  kind: "change_owed" | "settlement" | "refund_credit" | "checkout_offset";
  amount: number;
  method?: CollectMethod | "sale_offset" | undefined;
  note?: string | undefined;
  date: string;
};

export type CustomerDetail = {
  customer: Customer;
  sales: SaleSummary[];
  payments: CustomerPayment[];
  obligations?: CustomerObligation[] | undefined;
};

export type StockMovement = {
  id: string;
  type: "initial" | "sale" | "refund" | "adjustment" | "import";
  quantity: number;
  quantityAfter: number;
  reason?: string | undefined;
  variantId?: string | undefined;
  variantLabel?: string | undefined;
  saleNumber?: number | undefined;
  date: string;
};

export type DailySummary = {
  date: string;
  timezone: string;
  salesCount: number;
  totalSales: number;
  itemsSold: number;
  cash: number;
  upi: number;
  card: number;
  credit: number;
  collected: number;
  refunds: number;
  refundCount: number;
  outstandingTotal: number;
};

export type PublicReceipt = {
  shop: { name: string; phone?: string | undefined; currency: string; footer?: string | undefined };
  sale: {
    number: number;
    date: string;
    status: SaleStatus;
    subtotal: number;
    discount: number;
    total: number;
    payment: PaymentMethod;
    paidAmount: number;
    outstandingAmount: number;
    paymentStatus: PaymentStatus;
    customerName?: string | undefined;
    lines: {
      name: string;
      variantLabel?: string | undefined;
      price: number;
      qty: number;
      rowTotal: number;
    }[];
  };
};

export type Paged<T> = { total: number; items: T[] };

// ---------------------------------------------------------------------------
// SaaS Platform: Plans, Approval, Subscriptions & Super Admin
// ---------------------------------------------------------------------------
export type ApprovalStatus = "pending" | "approved" | "rejected" | "suspended";
export type SubscriptionStatus =
  "free" | "trial" | "pending" | "active" | "expired" | "cancelled" | "suspended";
export type BillingCycle = "free" | "monthly" | "yearly";
export type PlanTier = "free" | "pro" | "business";

export type PlanLimits = {
  tier?: PlanTier | string | undefined;
  storage_mode?: "local" | "cloud" | undefined;
  max_products?: number | undefined;
  max_monthly_sales?: number | undefined;
  max_staff?: number | undefined;
};

export type Plan = {
  id: string;
  slug: string;
  name: string;
  description: string;
  priceAmount: number;
  currency: string;
  billingCycle: BillingCycle;
  trialDays: number;
  features: string[];
  limits: PlanLimits;
  isActive: boolean;
  isPublic: boolean;
  sortOrder: number;
};

export type AccountProfile = {
  userId: string;
  email: string;
  fullName: string;
  phone?: string | undefined;
  approvalStatus: ApprovalStatus;
  selectedPlanId?: string | undefined;
  rejectionReason?: string | undefined;
  isSuperAdmin: boolean;
  createdAt?: string | undefined;
};

export type ShopSubscription = {
  id: string;
  shopId: string;
  planId: string;
  status: SubscriptionStatus;
  trialEndsAt?: string | undefined;
  currentPeriodStart: string;
  currentPeriodEnd?: string | undefined;
  plan: Plan;
};

export type AccountContext = {
  profile: AccountProfile;
  membership: Membership | null;
  subscription: ShopSubscription | null;
};

export type AdminRegistration = {
  userId: string;
  email: string;
  fullName: string;
  phone?: string | undefined;
  approvalStatus: ApprovalStatus;
  emailConfirmed?: boolean | undefined;
  rejectionReason?: string | undefined;
  isSuperAdmin: boolean;
  selectedPlanId?: string | undefined;
  selectedPlanName?: string | undefined;
  reviewedAt?: string | undefined;
  createdAt: string;
};

export type AdminSubscriptionRow = {
  shopId: string;
  shopName: string;
  ownerEmail?: string | undefined;
  planId: string;
  planName: string;
  status: SubscriptionStatus;
  trialEndsAt?: string | undefined;
  updatedAt: string;
};

export type PlatformAuditLog = {
  id: string;
  actorId?: string | undefined;
  targetUserId?: string | undefined;
  targetShopId?: string | undefined;
  action: string;
  metadata: Record<string, string | number | boolean | null | undefined>;
  createdAt: string;
};

// ---------------------------------------------------------------------------
// Business Plan: Loyalty, Segmentation, Offers & Analytics
// ---------------------------------------------------------------------------
export type LoyaltySettings = {
  shopId: string;
  enabled: boolean;
  earnAmountPerPoint: number;
  pointValueAmount: number;
  minRedeemPoints: number;
  regularMinOrders: number;
  highValueMinSpent: number;
  inactiveDays: number;
};

export type CustomerSegment = "Regulars" | "High-value" | "Inactive" | "New";

export type LoyaltyCustomer = {
  id: string;
  name: string;
  phone?: string | undefined;
  pointsBalance: number;
  lifetimeEarned: number;
  lifetimeRedeemed: number;
  totalSpent: number;
  purchasesCount: number;
  lastPurchaseAt?: string | undefined;
  segment: CustomerSegment;
};

export type LoyaltyTransaction = {
  id: string;
  kind: "earn" | "redeem" | "refund_reverse" | "redeem_restore" | "adjust";
  points: number;
  description: string;
  createdAt: string;
};

export type LoyaltyCustomerDetail = {
  transactions: LoyaltyTransaction[];
  frequentProducts: { name: string; qty: number; total: number }[];
};

export type OfferType = "percentage" | "fixed" | "min_purchase" | "product" | "loyalty_reward";

export type PromotionalOffer = {
  id: string;
  name: string;
  offerType: OfferType;
  discountValue: number;
  minPurchaseAmount?: number | undefined;
  productId?: string | undefined;
  pointsCost?: number | undefined;
  isActive: boolean;
  createdAt: string;
};

export type BusinessAnalytics = {
  days: number;
  currentRevenue: number;
  previousRevenue: number;
  currentOrders: number;
  previousOrders: number;
  avgTransactionValue: number;
  estimatedProfit: number;
  estimatedMarginPct: number;
  costCoveragePct?: number | undefined;
  bestSelling: { name: string; qty: number; revenue: number }[];
  slowMoving: { id: string; name: string; stock?: number | undefined; soldQty: number }[];
  categoryPerformance: { category: string; revenue: number; qty: number }[];
  inventoryInsights: {
    totalStockValue: number;
    lowStockCount: number;
    costedProductsCount?: number | undefined;
    totalProductsCount?: number | undefined;
  };
};

// ---------------------------------------------------------------------------
// null → undefined normalisation (Postgres JSON uses null; UI types use undefined)
// ---------------------------------------------------------------------------
type Nullable<T> = { [K in keyof T]: T[K] extends infer V ? V | null : never };

export function stripNulls<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => stripNulls(v)) as T;
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== null && v !== undefined) out[k] = stripNulls(v);
    }
    return out as T;
  }
  return value;
}

export type Raw<T> = Nullable<T>;

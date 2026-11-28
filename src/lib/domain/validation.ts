import { z } from "zod";
import { AppError } from "@/lib/errors";

// Shared validation: the same schemas run in forms (UX) and in server functions
// (enforcement). The database re-validates financial rules again in its RPCs.

const money = z
  .number({ error: "Enter a valid amount" })
  .finite()
  .min(0, "Must be zero or more")
  .max(9_999_999_999.99, "Amount is too large")
  .refine((n) => Math.round(n * 100) / 100 === n, "Use at most 2 decimals");

const positiveMoney = money.refine((n) => n > 0, "Enter an amount above zero");

const qty = z
  .number({ error: "Enter a valid quantity" })
  .finite()
  .min(0, "Must be zero or more")
  .max(999_999_999, "Quantity is too large")
  .refine((n) => Math.round(n * 1000) / 1000 === n, "Use at most 3 decimals");

const uuid = z.string().uuid();
const cleanText = (max: number) =>
  z
    .string()
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, `Keep it under ${max} characters`));
const required = (max: number, msg: string) => cleanText(max).pipe(z.string().min(1, msg));
const optionalText = (max: number) =>
  cleanText(max)
    .optional()
    .transform((s) => (s ? s : undefined));

export const phoneSchema = z
  .string()
  .transform((s) => s.trim())
  .refine((s) => s === "" || /^[0-9+() -]{6,20}$/.test(s), "Enter a valid phone number")
  .transform((s) => (s ? s : undefined));

export const requiredPhoneSchema = z
  .string()
  .trim()
  .min(1, "Enter your phone number")
  .refine((s) => /^[0-9+() -]{6,20}$/.test(s), "Enter a valid phone number");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address")
  .max(254);
export const passwordSchema = z
  .string()
  .min(6, "Use at least 6 characters")
  .max(72, "Use at most 72 characters");

export const signUpSchema = z.object({
  name: required(80, "Enter your name"),
  email: emailSchema,
  phone: requiredPhoneSchema,
  password: passwordSchema,
});
export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password").max(72),
});
export const emailOnlySchema = z.object({ email: emailSchema });
export const newPasswordSchema = z.object({ password: passwordSchema });
export const accountSchema = z.object({
  name: required(80, "Enter your name"),
  email: emailSchema,
});

export const currencies = ["INR", "USD", "AED", "EUR", "GBP"] as const;
export const languages = ["English", "Malayalam", "Hindi"] as const;
export const shopTypes = [
  "retail",
  "clothing",
  "grocery",
  "electronics",
  "pharmacy",
  "stationery",
  "footwear",
  "other",
] as const;

export const createShopSchema = z.object({
  name: required(80, "Enter your shop name"),
  shopType: z.enum(shopTypes).default("retail"),
  currency: z.enum(currencies),
  language: z.enum(languages),
  timezone: z.string().min(1).max(64).default("Asia/Kolkata"),
  trackStock: z.boolean(),
  useBarcode: z.boolean(),
  phone: phoneSchema.optional(),
});

export const shopPatchSchema = z
  .object({
    name: required(80, "Enter your shop name"),
    phone: phoneSchema.nullable(),
    currency: z.enum(currencies),
    language: z.enum(languages),
    timezone: z.string().min(1).max(64),
    trackStock: z.boolean(),
    useBarcode: z.boolean(),
    defaultPayment: z.enum(["cash", "upi", "card"]),
    receiptSettings: z.object({ footer: optionalText(120), showPhone: z.boolean().optional() }),
  })
  .partial();

export const categoryNameSchema = required(50, "Enter a category name");

export const variantInputSchema = z.object({
  id: uuid.optional(),
  name: optionalText(40),
  value: required(60, "Name each option, e.g. “M” or “Blue”"),
  barcode: optionalText(64),
  priceOverride: money.optional(),
  stock: qty.optional(),
});

export const productInputSchema = z.object({
  id: uuid.optional(),
  name: required(120, "Enter a product name"),
  price: positiveMoney,
  costPrice: money.optional(),
  categoryId: uuid.optional(),
  barcode: optionalText(64),
  unit: optionalText(12),
  stock: qty.optional(),
});

export const saveProductSchema = z.object({
  product: productInputSchema,
  variants: z.array(variantInputSchema).max(100, "Up to 100 options per product").optional(),
});

export const customerInputSchema = z.object({
  name: required(80, "Enter the customer's name"),
  phone: phoneSchema.optional(),
  customerCode: optionalText(24),
  notes: optionalText(500),
});

export const checkoutSchema = z.object({
  items: z
    .array(
      z.object({
        productId: uuid,
        variantId: uuid.optional(),
        quantity: qty.refine((n) => n > 0, "Quantity must be above zero"),
      }),
    )
    .min(1, "Add at least one product")
    .max(200, "Too many lines in one sale"),
  discount: money.default(0),
  paymentMethod: z.enum(["cash", "upi", "card", "credit"]),
  customerId: uuid.optional(),
  note: optionalText(500),
  localTransactionId: uuid,
  expectedTotal: money.optional(),
  force: z.boolean().optional(),
  amountPaid: money.optional(),
  amountTendered: money.optional(),
  changeReturned: money.optional(),
  paymentConfirmed: z.boolean().optional(),
  redeemPoints: z.number().int().min(0).max(1_000_000).optional(),
  applyShopCredit: z.boolean().optional(),
  reference: optionalText(100),
});

export const settleObligationSchema = z.object({
  customerId: uuid,
  amount: positiveMoney,
  method: z.enum(["cash", "upi", "card"]).default("cash"),
  note: optionalText(200),
});

export const adjustPointsSchema = z.object({
  customerId: uuid,
  pointsDelta: z
    .number()
    .int("Enter whole points")
    .refine((n) => n !== 0 && Math.abs(n) <= 1_000_000, "Enter a non-zero points adjustment"),
  reason: required(200, "Enter a reason for this points adjustment").refine(
    (s) => s.length >= 2,
    "Reason must be at least 2 characters",
  ),
});

export const paymentSchema = z.object({
  amount: positiveMoney,
  method: z.enum(["cash", "upi", "card"]),
  reference: optionalText(100),
});

export const refundSchema = z.object({
  saleId: uuid,
  reason: required(200, "Enter a reason"),
  restock: z.boolean().default(true),
});

export const stockAdjustSchema = z.object({
  productId: uuid,
  variantId: uuid.optional(),
  mode: z.enum(["set", "delta"]),
  quantity: z
    .number()
    .finite()
    .refine(
      (n) => Math.abs(n) <= 999_999_999 && Math.round(n * 1000) / 1000 === n,
      "Enter a valid quantity",
    ),
  reason: optionalText(200),
});

export const importRowSchema = z.object({
  row: z.number().int().min(1),
  name: required(120, "Missing name"),
  price: positiveMoney,
  costPrice: money.optional(),
  category: optionalText(50),
  barcode: optionalText(64),
  stock: qty.optional(),
  unit: optionalText(12),
});
export const importSchema = z.object({
  rows: z
    .array(importRowSchema)
    .min(1, "The file has no product rows")
    .max(5000, "Import up to 5000 products at a time"),
  duplicateMode: z.enum(["skip", "update"]),
});

export const listSchema = z.object({
  search: z.string().max(100).optional(),
  limit: z.number().int().min(1).max(2000).optional(),
  offset: z.number().int().min(0).optional(),
});

export const loyaltySettingsInputSchema = z.object({
  enabled: z.boolean(),
  earnAmountPerPoint: positiveMoney,
  pointValueAmount: positiveMoney,
  minRedeemPoints: z.number().int().min(1).max(100_000),
  regularMinOrders: z.number().int().min(1).max(10_000),
  highValueMinSpent: money,
  inactiveDays: z.number().int().min(1).max(3650),
});

export const redeemPointsSchema = z.object({
  customerId: uuid,
  points: z.number().int().min(1, "Enter at least 1 point").max(1_000_000),
  note: optionalText(200),
});

export const promotionalOfferSchema = z
  .object({
    id: uuid.optional(),
    name: required(80, "Enter an offer name"),
    offerType: z.enum(["percentage", "fixed", "min_purchase", "product", "loyalty_reward"]),
    discountValue: money,
    minPurchaseAmount: money.optional(),
    pointsCost: z.number().int().min(0).max(1_000_000).optional(),
    isActive: z.boolean(),
  })
  .refine((d) => d.offerType !== "percentage" || d.discountValue <= 100, {
    message: "Percentage discount cannot exceed 100%",
    path: ["discountValue"],
  });

export const analyticsDaysSchema = z.object({
  days: z.number().int().min(1).max(365).default(30),
});

export const planTransitionSchema = z.object({
  shopId: uuid,
  targetPlanSlug: z
    .string()
    .trim()
    .regex(/^[a-z0-9-]+$/, "Invalid plan slug")
    .max(60),
});

export const migrateLocalDataSchema = z.object({
  shopId: uuid,
  products: z
    .array(
      z.object({
        name: required(120, "Missing product name"),
        price: positiveMoney,
        unit: optionalText(12),
        barcode: optionalText(64),
        trackStock: z.boolean().optional(),
        stock: qty.optional(),
      }),
    )
    .max(500),
  customers: z
    .array(
      z.object({
        name: required(80, "Missing customer name"),
        phone: phoneSchema.optional(),
        notes: optionalText(500),
      }),
    )
    .max(500),
});

export const adminReviewUserSchema = z.object({
  userId: uuid,
  decision: z.enum(["approve", "reject", "suspend", "reactivate"]),
  reason: optionalText(300),
});

export const adminUpsertPlanSchema = z.object({
  id: uuid.optional(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, "Slug must contain lowercase letters, numbers, and hyphens")
    .max(60),
  name: required(60, "Enter a plan name"),
  description: z.string().max(300).default(""),
  priceAmount: money,
  currency: z.enum(currencies),
  billingCycle: z.enum(["free", "monthly", "yearly"]),
  trialDays: z.number().int().min(0).max(365),
  features: z.array(required(140, "Empty feature")).max(30),
  limits: z.object({
    tier: z.enum(["free", "pro", "business"]).optional(),
    storage_mode: z.enum(["local", "cloud"]).optional(),
    max_products: z.number().int().min(-1).max(1_000_000).optional(),
    max_monthly_sales: z.number().int().min(-1).max(10_000_000).optional(),
    max_staff: z.number().int().min(1).max(1000).optional(),
  }),
  isActive: z.boolean(),
  isPublic: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
});

export const adminUpdateSubscriptionSchema = z.object({
  shopId: uuid,
  planId: uuid,
  status: z.enum(["free", "trial", "pending", "active", "expired", "cancelled", "suspended"]),
  reason: optionalText(300),
});

/** Parse or throw a VALIDATION AppError naming the first invalid field. */
export function parseInput<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const field = issue?.path.map(String).join(".");
  throw new AppError(
    "VALIDATION",
    issue?.message ?? "Some details are not valid.",
    field ? { field } : undefined,
  );
}

/** Field → message map for forms. */
export function fieldErrors<S extends z.ZodType>(schema: S, data: unknown): Record<string, string> {
  const r = schema.safeParse(data);
  if (r.success) return {};
  const out: Record<string, string> = {};
  for (const i of r.error.issues) {
    const k = String(i.path[0] ?? "_");
    out[k] ??= i.message;
  }
  return out;
}

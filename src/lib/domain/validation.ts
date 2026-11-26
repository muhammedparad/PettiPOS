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

export const createShopSchema = z.object({
  name: required(80, "Enter your shop name"),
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

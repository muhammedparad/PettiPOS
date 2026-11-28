// One error model for the whole app. Server functions never throw raw database or
// auth errors to the browser: they return { ok: false, error: { code, message } }.

export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NO_SHOP"
  | "NOT_FOUND"
  | "VALIDATION"
  | "EMPTY_CART"
  | "PRODUCT_UNAVAILABLE"
  | "VARIANT_REQUIRED"
  | "INSUFFICIENT_STOCK"
  | "PRICE_CHANGED"
  | "INVALID_DISCOUNT"
  | "CUSTOMER_REQUIRED"
  | "CUSTOMER_NOT_FOUND"
  | "CATEGORY_NOT_FOUND"
  | "OVERPAYMENT"
  | "NOTHING_DUE"
  | "SALE_CLOSED"
  | "ALREADY_REFUNDED"
  | "INVALID_STOCK"
  | "DUPLICATE_BARCODE"
  | "DUPLICATE_VARIANT"
  | "DUPLICATE_NAME"
  | "DUPLICATE_PHONE"
  | "IMPORT_INVALID"
  | "AUTH_INVALID_CREDENTIALS"
  | "AUTH_EMAIL_NOT_CONFIRMED"
  | "AUTH_USER_EXISTS"
  | "AUTH_WEAK_PASSWORD"
  | "AUTH_LINK_INVALID"
  | "RATE_LIMITED"
  | "CONFIG_MISSING"
  | "NETWORK"
  | "SERVER_ERROR"
  | "FREE_LOCAL_ONLY"
  | "PLAN_LIMIT_PRODUCTS"
  | "PLAN_LIMIT_SALES"
  | "PLAN_REQUIRED_PRO"
  | "PLAN_REQUIRED_BUSINESS"
  | "SUBSCRIPTION_BLOCKED"
  | "SUBSCRIPTION_EXPIRED";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type ErrorDetails = { [key: string]: Json };
export type ErrorPayload = { code: ErrorCode; message: string; details?: ErrorDetails | undefined };
export type Result<T> = { ok: true; data: T } | { ok: false; error: ErrorPayload };

export const defaultMessages: Record<ErrorCode, string> = {
  UNAUTHENTICATED: "Your session has ended. Please sign in again.",
  FORBIDDEN: "You don't have access to do that.",
  NO_SHOP: "Set up your shop first.",
  NOT_FOUND: "That item could not be found. It may have been removed.",
  VALIDATION: "Some details are not valid.",
  EMPTY_CART: "Add at least one product to the cart.",
  PRODUCT_UNAVAILABLE: "A product in the cart is no longer available.",
  VARIANT_REQUIRED: "Choose an option for this product.",
  INSUFFICIENT_STOCK: "Not enough stock for this sale.",
  PRICE_CHANGED: "Prices changed since this cart was built. Please review the cart.",
  INVALID_DISCOUNT: "Discount must be between 0 and the subtotal.",
  CUSTOMER_REQUIRED: "Credit needs a customer. Add one to the cart.",
  CUSTOMER_NOT_FOUND: "This customer no longer exists.",
  CATEGORY_NOT_FOUND: "That category no longer exists.",
  OVERPAYMENT: "That is more than the amount due.",
  NOTHING_DUE: "Nothing is outstanding.",
  SALE_CLOSED: "Payments cannot be added to a refunded sale.",
  ALREADY_REFUNDED: "This sale was already refunded.",
  INVALID_STOCK: "Stock cannot go below zero.",
  DUPLICATE_BARCODE: "Another product already uses this barcode.",
  DUPLICATE_VARIANT: "Two options have the same name.",
  DUPLICATE_NAME: "That name is already in use.",
  DUPLICATE_PHONE: "A customer with this phone number already exists.",
  IMPORT_INVALID: "Some rows are not valid. Nothing was imported.",
  AUTH_INVALID_CREDENTIALS: "Email or password is incorrect.",
  AUTH_EMAIL_NOT_CONFIRMED: "Confirm your email address first.",
  AUTH_USER_EXISTS: "An account with this email already exists.",
  AUTH_WEAK_PASSWORD: "Choose a stronger password.",
  AUTH_LINK_INVALID: "This link is invalid or has expired.",
  RATE_LIMITED: "Too many attempts. Please wait a minute and try again.",
  CONFIG_MISSING: "PettiPOS is not connected to its database yet.",
  NETWORK: "You're offline or the connection dropped. Please try again.",
  SERVER_ERROR: "Something went wrong. Please try again.",
  FREE_LOCAL_ONLY:
    "Free plan stores operational data locally on your device. Upgrade to Pro for cloud storage.",
  PLAN_LIMIT_PRODUCTS: "Free plan allows up to 10 products. Upgrade to Pro to add more products.",
  PLAN_LIMIT_SALES: "Monthly sales limit reached for your plan. Upgrade to continue selling.",
  PLAN_REQUIRED_PRO: "Upgrade to Pro (₹499/month) to unlock this feature.",
  PLAN_REQUIRED_BUSINESS:
    "Upgrade to Business (₹799/month) to unlock loyalty, offers, and analytics.",
  SUBSCRIPTION_BLOCKED: "Your subscription is currently inactive or suspended.",
  SUBSCRIPTION_EXPIRED: "Your trial or plan period has ended.",
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: ErrorDetails | undefined;
  constructor(code: ErrorCode, message?: string, details?: ErrorDetails) {
    super(message || defaultMessages[code]);
    this.name = "AppError";
    this.code = code;
    this.details = details;
  }
  toPayload(): ErrorPayload {
    return this.details
      ? { code: this.code, message: this.message, details: this.details }
      : { code: this.code, message: this.message };
  }
}

export const isAppError = (e: unknown): e is AppError => e instanceof AppError;
export const errorCode = (e: unknown): ErrorCode | undefined =>
  isAppError(e) ? e.code : undefined;
export const errorMessage = (e: unknown) =>
  isAppError(e) ? e.message : defaultMessages.SERVER_ERROR;

/** Errors worth retrying automatically (transport problems), as opposed to business-rule rejections. */
export const isRetryable = (e: unknown) =>
  errorCode(e) === "NETWORK" || errorCode(e) === "SERVER_ERROR";

export function fieldOf(e: unknown): string | undefined {
  const f = isAppError(e) ? e.details?.["field"] : undefined;
  return typeof f === "string" ? f : undefined;
}

/** Unwraps a server function Result, turning transport failures into NETWORK errors. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let res: Result<T>;
  try {
    res = await call;
  } catch (e) {
    throw transportError(e);
  }
  if (!res || typeof res !== "object" || !("ok" in res)) throw new AppError("SERVER_ERROR");
  if (res.ok) return res.data;
  throw new AppError(res.error.code, res.error.message, res.error.details);
}

export function transportError(e: unknown): AppError {
  if (isAppError(e)) return e;
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const msg = e instanceof Error ? e.message : String(e);
  if (offline || e instanceof TypeError || /fetch|network|load failed|connection/i.test(msg))
    return new AppError("NETWORK");
  return new AppError("SERVER_ERROR");
}

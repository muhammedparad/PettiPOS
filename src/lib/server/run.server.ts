import type { SupabaseClient } from "@supabase/supabase-js";
import { getRequestUrl } from "@tanstack/react-start/server";
import {
  AppError,
  defaultMessages,
  type ErrorCode,
  type ErrorDetails,
  type Result,
} from "@/lib/errors";
import { stripNulls, type AccountContext, type Membership } from "@/lib/domain/types";
import { getSupabaseServerClient } from "./supabase.server";

const KNOWN = new Set<string>(Object.keys(defaultMessages));

type PgLikeError = {
  message?: string | undefined;
  details?: string | null | undefined;
  hint?: string | null | undefined;
  code?: string | undefined;
  status?: number | undefined;
};

/** Translate a PostgREST / Postgres error into an AppError without leaking internals. */
export function mapDbError(e: PgLikeError): AppError {
  const message = e.message ?? "";
  for (const planCode of [
    "FREE_LOCAL_ONLY",
    "PLAN_LIMIT_PRODUCTS",
    "PLAN_LIMIT_SALES",
    "PLAN_REQUIRED_PRO",
    "PLAN_REQUIRED_BUSINESS",
    "SUBSCRIPTION_BLOCKED",
    "SUBSCRIPTION_EXPIRED",
  ] as const) {
    if (message.startsWith(planCode)) {
      const detail = message.slice(planCode.length).replace(/^:\s*/, "").trim();
      return new AppError(planCode, detail || undefined);
    }
  }
  if (e.code === "P0001" && KNOWN.has(message)) {
    let details: ErrorDetails | undefined;
    try {
      details = e.details ? (JSON.parse(e.details) as ErrorDetails) : undefined;
    } catch {
      details = undefined;
    }
    return new AppError(message as ErrorCode, e.hint || undefined, details);
  }
  if (e.code === "23505") {
    if (/categories_shop_name/.test(message))
      return new AppError("DUPLICATE_NAME", "A category with this name already exists.", {
        field: "name",
      });
    if (/customers_shop_phone/.test(message))
      return new AppError("DUPLICATE_PHONE", undefined, { field: "phone" });
    if (/barcode/.test(message))
      return new AppError("DUPLICATE_BARCODE", undefined, { field: "barcode" });
    return new AppError("DUPLICATE_NAME");
  }
  if (e.code === "23514" || e.code === "22P02" || e.code === "22003" || e.code === "23502")
    return new AppError("VALIDATION");
  if (e.code === "42501") return new AppError("FORBIDDEN");
  if (e.code === "PGRST301" || e.code === "PGRST302" || e.status === 401)
    return new AppError("UNAUTHENTICATED");
  if (e.code === "PGRST116") return new AppError("NOT_FOUND");
  if (e.status === 429) return new AppError("RATE_LIMITED");
  return new AppError("SERVER_ERROR");
}

type AuthLikeError = {
  code?: string | undefined;
  message?: string | undefined;
  status?: number | undefined;
  name?: string | undefined;
};

export function mapAuthError(e: AuthLikeError): AppError {
  const code = e.code ?? "";
  const msg = (e.message ?? "").toLowerCase();
  if (code === "invalid_credentials" || msg.includes("invalid login credentials"))
    return new AppError("AUTH_INVALID_CREDENTIALS");
  if (code === "email_not_confirmed" || msg.includes("email not confirmed"))
    return new AppError("AUTH_EMAIL_NOT_CONFIRMED");
  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    msg.includes("already registered")
  )
    return new AppError("AUTH_USER_EXISTS");
  if (code === "weak_password" || msg.includes("password should"))
    return new AppError("AUTH_WEAK_PASSWORD", e.message);
  if (code === "same_password")
    return new AppError("VALIDATION", "Choose a password different from your current one.", {
      field: "password",
    });
  if (code === "over_email_send_rate_limit")
    return new AppError(
      "RATE_LIMITED",
      "Email sending limit reached right now. Please try again later or contact support.",
    );
  if (code.startsWith("over_") || e.status === 429) return new AppError("RATE_LIMITED");
  if (
    code === "otp_expired" ||
    code === "flow_state_expired" ||
    code === "flow_state_not_found" ||
    code === "bad_code_verifier" ||
    msg.includes("expired") ||
    msg.includes("invalid flow")
  )
    return new AppError("AUTH_LINK_INVALID");
  if (
    code === "session_not_found" ||
    code === "refresh_token_not_found" ||
    code === "user_not_found" ||
    e.name === "AuthSessionMissingError"
  )
    return new AppError("UNAUTHENTICATED");
  if (code === "email_address_invalid" || code === "validation_failed")
    return new AppError("VALIDATION", "Enter a valid email address.", { field: "email" });
  if (code === "signup_disabled")
    return new AppError("FORBIDDEN", "New sign-ups are turned off for this site.");
  if (e.status === 0 || e.name === "AuthRetryableFetchError")
    return new AppError("SERVER_ERROR", "Couldn't reach the sign-in service. Please try again.");
  return new AppError("SERVER_ERROR");
}

/** Runs a server function body and always returns a predictable Result. */
export async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    const err = e instanceof AppError ? e : new AppError("SERVER_ERROR");
    if (!(e instanceof AppError) || err.code === "SERVER_ERROR")
      console.error("[pettipos] server function failed:", e);
    return { ok: false, error: err.toPayload() };
  }
}

/** Throws a mapped AppError if a Supabase call failed; returns data with nulls stripped. */
export function check<T>(res: { data: T; error: PgLikeError | null }): T {
  if (res.error) throw mapDbError(res.error);
  return stripNulls(res.data);
}

export type Ctx = { supabase: SupabaseClient; userId: string };
export type ShopCtx = Ctx & { shopId: string; role: Membership["role"]; membership: Membership };

/** Requires a server-verified session (validates JWT against Supabase Auth). */
export async function requireUser(): Promise<Ctx> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) throw mapAuthError(error);
  if (!data.user) throw new AppError("UNAUTHENTICATED");
  return { supabase, userId: data.user.id };
}

/**
 * Resolves the caller's shop server-side and verifies account approval & subscription status.
 * Never trusts client-provided shop IDs, plan tiers, or approval flags.
 */
export async function requireShop(): Promise<ShopCtx> {
  const ctx = await requireUser();
  const accountCtx = check(
    await ctx.supabase.rpc("get_my_account_context"),
  ) as AccountContext | null;
  if (!accountCtx) throw new AppError("UNAUTHENTICATED");

  const { profile, membership, subscription } = accountCtx;
  if (!profile.isSuperAdmin && profile.approvalStatus !== "approved") {
    throw new AppError(
      "FORBIDDEN",
      "Your account is awaiting Super Admin approval or has been restricted.",
    );
  }
  if (!membership) throw new AppError("NO_SHOP");

  if (subscription) {
    if (subscription.status === "expired") {
      throw new AppError("SUBSCRIPTION_EXPIRED", "Your subscription or trial period has expired.");
    }
    if (subscription.status === "suspended" || subscription.status === "cancelled") {
      throw new AppError("SUBSCRIPTION_BLOCKED", "Your shop subscription is currently inactive.");
    }
  }

  return { ...ctx, shopId: membership.shop.id, role: membership.role, membership };
}

/** Canonical origin for links in emails/receipts: explicit env var, Vercel production URL, else request origin. */
export function siteOrigin(): string {
  const configured =
    import.meta.env.VITE_SITE_URL || process.env["VITE_SITE_URL"] || process.env["SITE_URL"];
  if (configured) return configured.replace(/\/+$/, "");
  if (process.env["VERCEL_ENV"] === "production" && process.env["VERCEL_PROJECT_PRODUCTION_URL"]) {
    return `https://${process.env["VERCEL_PROJECT_PRODUCTION_URL"].replace(/\/+$/, "")}`;
  }
  return getRequestUrl({ xForwardedHost: true, xForwardedProto: true }).origin;
}

/** Only same-site relative paths are allowed as post-auth redirects (no open redirects). */
export function safeNext(next: unknown, fallback = "/sell"): string {
  return typeof next === "string" &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    !next.includes("\\")
    ? next
    : fallback;
}

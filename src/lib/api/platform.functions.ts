import { createServerFn } from "@tanstack/react-start";
import type {
  AccountContext,
  AdminRegistration,
  AdminSubscriptionRow,
  BillingCycle,
  Plan,
  PlanLimits,
  PlatformAuditLog,
  SubscriptionStatus,
} from "@/lib/domain/types";
import { stripNulls } from "@/lib/domain/types";
import {
  adminReviewUserSchema,
  adminUpdateSubscriptionSchema,
  adminUpsertPlanSchema,
  migrateLocalDataSchema,
  parseInput,
  planTransitionSchema,
} from "@/lib/domain/validation";
import { AppError } from "@/lib/errors";
import { check, requireShop, requireUser, run } from "@/lib/server/run.server";
import { getSupabaseAnonClient, getSupabaseServerClient } from "@/lib/server/supabase.server";

export const getPublicPlansFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseAnonClient();
    const data = check(await supabase.rpc("get_public_plans"));
    return stripNulls((data ?? []) as Plan[]);
  }),
);

export const getAccountContextFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseServerClient();
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes.user) return null;
    const data = check(await supabase.rpc("get_my_account_context"));
    return data ? stripNulls(data as AccountContext) : null;
  }),
);

export const registerAccountIntentFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      planSlug?: string | undefined;
      fullName?: string | undefined;
      phone?: string | undefined;
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireUser();
      const res = check(
        await supabase.rpc("register_account_intent", {
          p_plan_slug: typeof data.planSlug === "string" ? data.planSlug.trim().slice(0, 60) : null,
          p_full_name: typeof data.fullName === "string" ? data.fullName.trim().slice(0, 80) : null,
          p_phone: typeof data.phone === "string" ? data.phone.trim().slice(0, 20) : null,
        }),
      );
      return stripNulls(
        res as {
          userId: string;
          email: string;
          fullName: string;
          phone?: string | undefined;
          approvalStatus: string;
          selectedPlanId?: string | undefined;
          isSuperAdmin: boolean;
        },
      );
    }),
  );

export const activateInitialSubscriptionFn = createServerFn({ method: "POST" })
  .validator((d: { shopId: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const { supabase, shopId } = await requireShop();
      const res = check(
        await supabase.rpc("activate_initial_shop_subscription", {
          p_shop_id: data.shopId === shopId ? shopId : shopId,
        }),
      );
      return stripNulls(
        res as { status: SubscriptionStatus; planSlug: string; trialEndsAt?: string },
      );
    }),
  );

// ---------------------------------------------------------------------------
// Super Admin Server Functions (Postgres enforces is_super_admin() on every call)
// ---------------------------------------------------------------------------
export const adminListRegistrationsFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase } = await requireUser();
    const res = check(await supabase.rpc("admin_list_registrations"));
    return stripNulls((res ?? []) as AdminRegistration[]);
  }),
);

export const adminReviewUserFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      userId: string;
      decision: "approve" | "reject" | "suspend" | "reactivate";
      reason?: string | undefined;
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(adminReviewUserSchema, data);
      const { supabase } = await requireUser();
      const res = check(
        await supabase.rpc("admin_review_user", {
          p_user_id: input.userId,
          p_decision: input.decision,
          p_reason: input.reason ?? null,
        }),
      );
      return stripNulls(res as { userId: string; approvalStatus: string });
    }),
  );

export const adminDeleteUserFn = createServerFn({ method: "POST" })
  .validator((d: { userId: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const userId = typeof data.userId === "string" ? data.userId.trim() : "";
      if (!/^[0-9a-f-]{36}$/i.test(userId)) {
        throw new AppError("VALIDATION", "Invalid user ID");
      }
      const { supabase } = await requireUser();
      const raw = await supabase.rpc("admin_delete_user", {
        p_user_id: userId,
      });
      if (raw.error) {
        console.error("[pettipos] admin_delete_user failed:", raw.error);
        throw new AppError("SERVER_ERROR", raw.error.message || "Could not delete user.");
      }
      return stripNulls(raw.data as { deletedUserId: string; email: string });
    }),
  );

export const adminListPlansFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase } = await requireUser();
    const res = check(await supabase.rpc("admin_list_plans"));
    return stripNulls((res ?? []) as Plan[]);
  }),
);

export type UpsertPlanInput = {
  id?: string | undefined;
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

export const adminUpsertPlanFn = createServerFn({ method: "POST" })
  .validator((d: UpsertPlanInput) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(adminUpsertPlanSchema, data);
      const { supabase } = await requireUser();
      const res = check(
        await supabase.rpc("admin_upsert_plan", {
          p_id: input.id ?? null,
          p_slug: input.slug,
          p_name: input.name,
          p_description: input.description,
          p_price_amount: input.priceAmount,
          p_currency: input.currency,
          p_billing_cycle: input.billingCycle,
          p_trial_days: input.trialDays,
          p_features: input.features,
          p_limits: input.limits,
          p_is_active: input.isActive,
          p_is_public: input.isPublic,
          p_sort_order: input.sortOrder,
        }),
      );
      return stripNulls(res as { id: string; slug: string });
    }),
  );

export const adminListSubscriptionsFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const { supabase } = await requireUser();
    const res = check(await supabase.rpc("admin_list_subscriptions"));
    return stripNulls((res ?? []) as AdminSubscriptionRow[]);
  }),
);

export const adminUpdateSubscriptionFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      shopId: string;
      planId: string;
      status: SubscriptionStatus;
      reason?: string | undefined;
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(adminUpdateSubscriptionSchema, data);
      const { supabase } = await requireUser();
      const raw = await supabase.rpc("admin_update_subscription", {
        p_shop_id: input.shopId,
        p_plan_id: input.planId,
        p_status: input.status,
        p_reason: input.reason ?? null,
      });
      if (raw.error) {
        console.error("[pettipos] admin_update_subscription failed:", raw.error);
        throw new AppError("SERVER_ERROR", raw.error.message || "Could not update subscription.");
      }
      return stripNulls(raw.data as { shopId: string; status: SubscriptionStatus });
    }),
  );

export const adminSetUserPlanFn = createServerFn({ method: "POST" })
  .validator((d: { userId: string; planId: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const userId = typeof data.userId === "string" ? data.userId.trim() : "";
      const planId = typeof data.planId === "string" ? data.planId.trim() : "";
      if (!/^[0-9a-f-]{36}$/i.test(userId) || !/^[0-9a-f-]{36}$/i.test(planId)) {
        throw new AppError("VALIDATION", "Invalid user or plan ID");
      }
      const { supabase } = await requireUser();
      const raw = await supabase.rpc("admin_set_user_plan", {
        p_user_id: userId,
        p_plan_id: planId,
      });
      if (raw.error) {
        console.error("[pettipos] admin_set_user_plan failed:", raw.error);
        throw new AppError("SERVER_ERROR", raw.error.message || "Could not update user plan.");
      }
      return stripNulls(raw.data as { userId: string; planId: string; planName: string });
    }),
  );

export const adminListAuditLogsFn = createServerFn({ method: "POST" })
  .validator((d?: { limit?: number | undefined }) => d ?? {})
  .handler(({ data }) =>
    run(async () => {
      const { supabase } = await requireUser();
      const limit = Math.min(Math.max(Number(data.limit) || 50, 1), 200);
      const res = check(await supabase.rpc("admin_list_audit_logs", { p_limit: limit }));
      return stripNulls((res ?? []) as PlatformAuditLog[]);
    }),
  );

export const requestPlanTransitionFn = createServerFn({ method: "POST" })
  .validator((d: { shopId: string; targetPlanSlug: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(planTransitionSchema, data);
      const { supabase } = await requireUser();
      const accountCtx = check(
        await supabase.rpc("get_my_account_context"),
      ) as AccountContext | null;
      if (
        !accountCtx?.profile ||
        (!accountCtx.profile.isSuperAdmin && accountCtx.profile.approvalStatus !== "approved")
      ) {
        throw new AppError("FORBIDDEN");
      }
      if (!accountCtx.membership || accountCtx.membership.shop.id !== input.shopId) {
        throw new AppError("FORBIDDEN");
      }
      const res = check(
        await supabase.rpc("request_plan_transition", {
          p_shop_id: accountCtx.membership.shop.id,
          p_target_plan_slug: input.targetPlanSlug,
        }),
      );
      return stripNulls(
        res as { planSlug: string; status: SubscriptionStatus; trialEndsAt?: string },
      );
    }),
  );

export const migrateLocalDataToCloudFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      shopId: string;
      products: {
        name: string;
        price: number;
        unit?: string;
        barcode?: string;
        trackStock?: boolean;
        stock?: number;
      }[];
      customers: { name: string; phone?: string; notes?: string }[];
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const input = parseInput(migrateLocalDataSchema, data);
      const { supabase, shopId } = await requireShop();
      if (input.shopId !== shopId) throw new AppError("FORBIDDEN");
      const res = check(
        await supabase.rpc("migrate_local_data_to_cloud", {
          p_shop_id: shopId,
          p_products: input.products,
          p_customers: input.customers,
        }),
      );
      return stripNulls(res as { migratedProducts: number; migratedCustomers: number });
    }),
  );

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
import { check, run } from "@/lib/server/run.server";
import { getSupabaseServerClient } from "@/lib/server/supabase.server";

export const getPublicPlansFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseServerClient();
    const data = check(await supabase.rpc("get_public_plans"));
    return stripNulls((data ?? []) as Plan[]);
  }),
);

export const getAccountContextFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseServerClient();
    const data = check(await supabase.rpc("get_my_account_context"));
    return data ? stripNulls(data as AccountContext) : null;
  }),
);

export const registerAccountIntentFn = createServerFn({ method: "POST" })
  .validator((d: { planSlug?: string | undefined; fullName?: string | undefined }) => d)
  .handler(({ data }) =>
    run(async () => {
      const supabase = getSupabaseServerClient();
      const res = check(
        await supabase.rpc("register_account_intent", {
          p_plan_slug: data.planSlug ?? null,
          p_full_name: data.fullName ?? null,
        }),
      );
      return stripNulls(
        res as {
          userId: string;
          email: string;
          fullName: string;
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
      const supabase = getSupabaseServerClient();
      const res = check(
        await supabase.rpc("activate_initial_shop_subscription", {
          p_shop_id: data.shopId,
        }),
      );
      return stripNulls(res as { status: SubscriptionStatus; planSlug: string; trialEndsAt?: string });
    }),
  );

// ---------------------------------------------------------------------------
// Super Admin Server Functions (Postgres enforces is_super_admin() on every call)
// ---------------------------------------------------------------------------
export const adminListRegistrationsFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseServerClient();
    const res = check(await supabase.rpc("admin_list_registrations"));
    return stripNulls((res ?? []) as AdminRegistration[]);
  }),
);

export const adminReviewUserFn = createServerFn({ method: "POST" })
  .validator((d: { userId: string; decision: "approve" | "reject" | "suspend" | "reactivate"; reason?: string | undefined }) => d)
  .handler(({ data }) =>
    run(async () => {
      const supabase = getSupabaseServerClient();
      const res = check(
        await supabase.rpc("admin_review_user", {
          p_user_id: data.userId,
          p_decision: data.decision,
          p_reason: data.reason ?? null,
        }),
      );
      return stripNulls(res as { userId: string; approvalStatus: string });
    }),
  );

export const adminListPlansFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseServerClient();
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
      const supabase = getSupabaseServerClient();
      const res = check(
        await supabase.rpc("admin_upsert_plan", {
          p_id: data.id ?? null,
          p_slug: data.slug,
          p_name: data.name,
          p_description: data.description,
          p_price_amount: data.priceAmount,
          p_currency: data.currency,
          p_billing_cycle: data.billingCycle,
          p_trial_days: data.trialDays,
          p_features: data.features,
          p_limits: data.limits,
          p_is_active: data.isActive,
          p_is_public: data.isPublic,
          p_sort_order: data.sortOrder,
        }),
      );
      return stripNulls(res as { id: string; slug: string });
    }),
  );

export const adminListSubscriptionsFn = createServerFn({ method: "POST" }).handler(() =>
  run(async () => {
    const supabase = getSupabaseServerClient();
    const res = check(await supabase.rpc("admin_list_subscriptions"));
    return stripNulls((res ?? []) as AdminSubscriptionRow[]);
  }),
);

export const adminUpdateSubscriptionFn = createServerFn({ method: "POST" })
  .validator((d: { shopId: string; planId: string; status: SubscriptionStatus; reason?: string | undefined }) => d)
  .handler(({ data }) =>
    run(async () => {
      const supabase = getSupabaseServerClient();
      const res = check(
        await supabase.rpc("admin_update_subscription", {
          p_shop_id: data.shopId,
          p_plan_id: data.planId,
          p_status: data.status,
          p_reason: data.reason ?? null,
        }),
      );
      return stripNulls(res as { shopId: string; status: SubscriptionStatus });
    }),
  );

export const adminListAuditLogsFn = createServerFn({ method: "POST" })
  .validator((d?: { limit?: number | undefined }) => d ?? {})
  .handler(({ data }) =>
    run(async () => {
      const supabase = getSupabaseServerClient();
      const res = check(await supabase.rpc("admin_list_audit_logs", { p_limit: data.limit ?? 50 }));
      return stripNulls((res ?? []) as PlatformAuditLog[]);
    }),
  );

export const requestPlanTransitionFn = createServerFn({ method: "POST" })
  .validator((d: { shopId: string; targetPlanSlug: string }) => d)
  .handler(({ data }) =>
    run(async () => {
      const supabase = getSupabaseServerClient();
      const res = check(
        await supabase.rpc("request_plan_transition", {
          p_shop_id: data.shopId,
          p_target_plan_slug: data.targetPlanSlug,
        }),
      );
      return stripNulls(res as { planSlug: string; status: SubscriptionStatus; trialEndsAt?: string });
    }),
  );

export const migrateLocalDataToCloudFn = createServerFn({ method: "POST" })
  .validator(
    (d: {
      shopId: string;
      products: { name: string; price: number; unit?: string; barcode?: string; trackStock?: boolean; stock?: number }[];
      customers: { name: string; phone?: string; notes?: string }[];
    }) => d,
  )
  .handler(({ data }) =>
    run(async () => {
      const supabase = getSupabaseServerClient();
      const res = check(
        await supabase.rpc("migrate_local_data_to_cloud", {
          p_shop_id: data.shopId,
          p_products: data.products,
          p_customers: data.customers,
        }),
      );
      return stripNulls(res as { migratedProducts: number; migratedCustomers: number });
    }),
  );

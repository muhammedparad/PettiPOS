import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudUpload,
  Crown,
  HardDrive,
  Loader2,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/sello/AppShell";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/lib/domain/types";
import { errorMessage } from "@/lib/errors";
import {
  invalidateCatalog,
  invalidateCustomers,
  qk,
  useAccountContext,
  useCatalog,
  useEntitlements,
  usePublicPlans,
  useSession,
} from "@/lib/hooks/queries";
import { localPosStore } from "@/lib/local-pos/store";
import { platformService } from "@/lib/services";

export const Route = createFileRoute("/subscription")({
  head: () => ({
    meta: [{ title: "Plan & Subscription — PettiPOS" }],
  }),
  component: () => (
    <AppShell>
      <SubscriptionPage />
    </AppShell>
  ),
});

function formatPlanPrice(plan: Plan) {
  if (plan.priceAmount === 0) return "₹0";
  return `₹${plan.priceAmount.toLocaleString("en-IN")}`;
}

function SubscriptionPage() {
  const { shop, isPendingPreview } = useSession();
  const { data: ctx } = useAccountContext(true);
  const entitlements = useEntitlements();
  const { data: plans = [], isLoading: plansLoading } = usePublicPlans();
  const { products } = useCatalog();
  const qc = useQueryClient();

  const [confirmPlan, setConfirmPlan] = useState<Plan | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const [transitioning, setTransitioning] = useState(false);

  useEffect(() => {
    if (confirmPlan) {
      confirmRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [confirmPlan]);
  const [migrating, setMigrating] = useState(false);
  const [clearingLocal, setClearingLocal] = useState(false);
  const [migrationResult, setMigrationResult] = useState<{
    migratedProducts: number;
    migratedCustomers: number;
  } | null>(null);

  const localBundleQ = useQuery({
    queryKey: ["local-migration-bundle", shop?.id],
    queryFn: () => localPosStore.exportMigrationBundle(shop!.id),
    enabled: !!shop?.id,
  });

  const localProducts = localBundleQ.data?.products ?? [];
  const localCustomers = localBundleQ.data?.customers ?? [];
  const hasLocalRecords = localProducts.length > 0 || localCustomers.length > 0;
  const canMigrateToCloud =
    !!shop?.id &&
    hasLocalRecords &&
    entitlements.storageMode === "cloud" &&
    (entitlements.subscriptionStatus === "active" || entitlements.subscriptionStatus === "trial");

  const currentSlug = ctx?.subscription?.plan.slug ?? "starter-free";

  const handlePlanTransition = async () => {
    if (!shop?.id || !confirmPlan || transitioning) return;
    setTransitioning(true);
    try {
      const res = await platformService.requestPlanTransition({
        shopId: shop.id,
        targetPlanSlug: confirmPlan.slug,
      });
      await qc.invalidateQueries({ queryKey: qk.accountContext });
      await qc.invalidateQueries({ queryKey: qk.session });
      await invalidateCatalog(qc);
      await invalidateCustomers(qc);
      if (res.status === "pending") {
        toast.info(
          `Switched to ${confirmPlan.name} (pending verification). Features unlock after verification.`,
        );
      } else if (res.status === "trial") {
        toast.success(`${confirmPlan.name} trial activated! You can now sync data to the cloud.`);
      } else {
        toast.success(`Switched to ${confirmPlan.name}.`);
      }
      setConfirmPlan(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setTransitioning(false);
    }
  };

  const handleMigrateToCloud = async () => {
    if (!shop?.id || !localBundleQ.data || migrating) return;
    setMigrating(true);
    try {
      const payload = {
        shopId: shop.id,
        products: localBundleQ.data.products.map((p) => ({
          name: p.name,
          price: p.price,
          unit: p.unit,
          ...(p.barcode ? { barcode: p.barcode } : {}),
          trackStock: p.trackStock,
          ...(p.stock !== undefined ? { stock: p.stock } : {}),
        })),
        customers: localBundleQ.data.customers.map((c) => ({
          name: c.name,
          ...(c.phone ? { phone: c.phone } : {}),
          ...(c.notes ? { notes: c.notes } : {}),
        })),
      };
      const res = await platformService.migrateLocalData(payload);
      setMigrationResult(res);
      await invalidateCatalog(qc);
      await invalidateCustomers(qc);
      toast.success(
        `Migrated ${res.migratedProducts} product(s) and ${res.migratedCustomers} customer(s) to cloud.`,
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setMigrating(false);
    }
  };

  const handleClearLocal = async () => {
    if (!shop?.id || clearingLocal) return;
    setClearingLocal(true);
    try {
      await localPosStore.clearLocalData(shop.id);
      await localBundleQ.refetch();
      setMigrationResult(null);
      toast.success("Local browser copy cleared. Your cloud records are safe.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setClearingLocal(false);
    }
  };

  const transitionWarning = (target: Plan) => {
    const targetTier =
      target.limits?.tier ?? (target.slug === "starter-free" ? "free" : target.slug);
    if (entitlements.tier === "business" && targetTier === "pro") {
      return "Moving from Business to Pro disables loyalty earning/redemption, segmentation, offers, and advanced profit analytics. Your loyalty history and past data stay safely preserved in the database.";
    }
    if (targetTier === "free") {
      return "Downgrading to Free keeps all existing cloud records safely stored on the server, while your POS switches back to local browser storage (10-product limit).";
    }
    if (entitlements.storageMode === "local" && targetTier !== "free") {
      return "Upgrading enables cloud backup, higher limits, and lets you safely migrate your local browser products and customers into cloud storage.";
    }
    return `Request switch from ${entitlements.planName} to ${target.name}.`;
  };

  return (
    <>
      <PageHeader
        title="Plan & Subscription"
        subtitle="Storage mode, limits, upgrades & cloud migration"
        action={
          <Button asChild variant="outline" size="sm">
            <Link to="/more">
              <ArrowLeft className="size-4" />
              Back
            </Link>
          </Button>
        }
      />

      <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-8">
        {/* Current Subscription Card */}
        <div className="rounded-3xl border border-border bg-surface p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Crown className="size-5 text-[#6302D1]" />
                <h2 className="text-xl font-bold">{entitlements.planName}</h2>
                <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-purple-900">
                  {entitlements.subscriptionStatus}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                {entitlements.storageMode === "local"
                  ? "Local-only browser storage (IndexedDB). No cloud backup or multi-device sync."
                  : "Cloud-backed database storage with automatic backup and sync."}
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-2xl bg-secondary px-4 py-2.5 text-sm">
              {entitlements.storageMode === "local" ? (
                <HardDrive className="size-4 text-amber-700" />
              ) : (
                <Cloud className="size-4 text-[#6302D1]" />
              )}
              <div>
                <p className="text-xs text-muted-foreground">Products used</p>
                <p className="font-semibold tabular">
                  {products.length} /{" "}
                  {entitlements.productLimit < 0 ? "Unlimited" : entitlements.productLimit}
                </p>
              </div>
            </div>
          </div>

          {entitlements.subscriptionStatus === "pending" && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              Your upgrade request is awaiting admin/payment verification. Paid cloud features
              remain locked until activated.
            </div>
          )}

          {entitlements.storageMode === "local" && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
              <strong>Local Storage Warning:</strong> Free plan operational data lives only in this
              browser. Clearing browser data or changing devices will erase local products,
              customers, and sales unless you upgrade to Pro or Business and migrate to cloud
              storage.
            </div>
          )}
        </div>

        {/* Free -> Pro / Business Local-to-Cloud Migration Card */}
        {hasLocalRecords && (
          <div className="rounded-3xl border border-purple-200 bg-purple-50/70 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#16022e] text-[#d8b4fe]">
                <CloudUpload className="size-5" />
              </div>
              <div className="flex-1 space-y-1">
                <h3 className="font-bold text-slate-900">Local Data Detected on This Device</h3>
                <p className="text-sm text-slate-700">
                  Found <strong>{localProducts.length} product(s)</strong> and{" "}
                  <strong>{localCustomers.length} customer(s)</strong> stored in browser IndexedDB
                  from Free plan usage.
                </p>
              </div>
            </div>

            {canMigrateToCloud ? (
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={handleMigrateToCloud} disabled={migrating}>
                  {migrating ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <CloudUpload className="size-4" />
                  )}
                  Migrate Local Data to Cloud
                </Button>
                {migrationResult && (
                  <Button variant="outline" onClick={handleClearLocal} disabled={clearingLocal}>
                    {clearingLocal ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Trash2 className="size-4" />
                    )}
                    Clear Local Browser Copy
                  </Button>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-600">
                Activate an active/trial Pro or Business plan below to safely copy these records to
                your cloud database without duplicates.
              </p>
            )}

            {migrationResult && (
              <p className="text-xs font-semibold text-purple-800">
                Verified cloud migration: {migrationResult.migratedProducts} product(s) and{" "}
                {migrationResult.migratedCustomers} customer(s) synced cleanly.
              </p>
            )}
          </div>
        )}

        {/* Confirmation Banner for Plan Switch */}
        {confirmPlan && (
          <div
            ref={confirmRef}
            className="rounded-3xl border-2 border-[#6302D1] bg-surface p-6 space-y-4 animate-rise"
          >
            <div className="flex items-start gap-3">
              <ShieldCheck className="size-5 text-[#6302D1] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h3 className="font-bold">
                  Confirm switch to {confirmPlan.name} ({formatPlanPrice(confirmPlan)})
                </h3>
                <p className="text-sm text-muted-foreground">{transitionWarning(confirmPlan)}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={handlePlanTransition} disabled={transitioning}>
                {transitioning && <Loader2 className="animate-spin" />}
                Confirm Switch
              </Button>
              <Button variant="ghost" onClick={() => setConfirmPlan(null)} disabled={transitioning}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {/* Available Plans */}
        <div className="grid md:grid-cols-3 gap-5">
          {plansLoading
            ? [1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-72 rounded-3xl border border-border bg-surface animate-pulse"
                />
              ))
            : plans.map((plan) => {
                const isCurrent = plan.slug === currentSlug;
                const featured = plan.slug === "pro";
                return (
                  <div
                    key={plan.id}
                    className={`rounded-3xl p-6 flex flex-col justify-between ${
                      featured
                        ? "bg-[#16022e] text-white border-2 border-[#d8b4fe]"
                        : "bg-surface text-foreground border border-border"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-bold">{plan.name}</h3>
                        {isCurrent && (
                          <span className="rounded-full bg-[#d8b4fe] px-2.5 py-0.5 text-[11px] font-bold text-[#16022e]">
                            Current
                          </span>
                        )}
                      </div>
                      <p
                        className={`mt-1 text-xs ${featured ? "text-purple-100/75" : "text-muted-foreground"}`}
                      >
                        {plan.description}
                      </p>
                      <div className="mt-4 flex items-baseline gap-1">
                        <span className="text-3xl font-extrabold tabular">
                          {formatPlanPrice(plan)}
                        </span>
                        {plan.billingCycle !== "free" && (
                          <span
                            className={`text-xs ${featured ? "text-purple-200/70" : "text-muted-foreground"}`}
                          >
                            / {plan.billingCycle}
                          </span>
                        )}
                      </div>
                      <ul className="mt-5 space-y-2 text-xs">
                        {(plan.features ?? []).map((f) => (
                          <li key={f} className="flex items-start gap-2">
                            <Check
                              className={`size-3.5 shrink-0 mt-0.5 ${featured ? "text-[#d8b4fe]" : "text-[#6302D1]"}`}
                            />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    {isPendingPreview ? (
                      <Button className="mt-6 w-full" variant="outline" disabled>
                        Available after admin approval
                      </Button>
                    ) : confirmPlan?.id === plan.id ? (
                      <div className="mt-6 flex gap-2">
                        <Button
                          className="flex-1"
                          variant={featured ? "secondary" : "default"}
                          disabled={transitioning}
                          onClick={handlePlanTransition}
                        >
                          {transitioning && <Loader2 className="animate-spin" />}
                          Confirm Switch
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={transitioning}
                          onClick={() => setConfirmPlan(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        className="mt-6 w-full"
                        variant={isCurrent ? "outline" : featured ? "secondary" : "default"}
                        disabled={isCurrent}
                        onClick={() => setConfirmPlan(plan)}
                      >
                        {isCurrent
                          ? "Current Plan"
                          : plan.priceAmount > (ctx?.subscription?.plan.priceAmount ?? 0)
                            ? `Upgrade to ${plan.name}`
                            : `Switch to ${plan.name}`}
                      </Button>
                    )}
                  </div>
                );
              })}
        </div>
      </div>
    </>
  );
}

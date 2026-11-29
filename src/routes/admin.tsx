import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  ClipboardList,
  CreditCard,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Store,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/sello/Logo";
import type { BillingCycle, Plan, SubscriptionStatus } from "@/lib/domain/types";
import { errorMessage } from "@/lib/errors";
import { qk, useAccountContext, useSession } from "@/lib/hooks/queries";
import { authService, platformService } from "@/lib/services";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [{ title: "Super Admin — PettiPOS" }, { name: "robots", content: "noindex" }],
  }),
  component: SuperAdminPortal,
});

function SuperAdminPortal() {
  const { status } = useSession();
  const { data: ctx, isLoading: ctxLoading } = useAccountContext(status !== "signedOut");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"registrations" | "plans" | "subscriptions" | "audit">(
    "registrations",
  );
  const [regSearch, setRegSearch] = useState("");

  useEffect(() => {
    if (status === "signedOut") navigate({ to: "/signin" });
    else if (ctx && !ctx.profile.isSuperAdmin) navigate({ to: "/" });
  }, [status, ctx, navigate]);

  const isAdmin = !!ctx?.profile.isSuperAdmin;

  const regsQ = useQuery({
    queryKey: ["admin", "registrations"],
    queryFn: platformService.adminListRegistrations,
    enabled: isAdmin,
  });
  const plansQ = useQuery({
    queryKey: ["admin", "plans"],
    queryFn: platformService.adminListPlans,
    enabled: isAdmin,
  });
  const subsQ = useQuery({
    queryKey: ["admin", "subscriptions"],
    queryFn: platformService.adminListSubscriptions,
    enabled: isAdmin,
  });
  const auditQ = useQuery({
    queryKey: ["admin", "audit"],
    queryFn: () => platformService.adminListAuditLogs(60),
    enabled: isAdmin && tab === "audit",
  });

  // Plan editor state
  const [editingPlan, setEditingPlan] = useState<Partial<Plan> | null>(null);
  const [featuresText, setFeaturesText] = useState("");
  const [maxProducts, setMaxProducts] = useState("100");
  const [maxSales, setMaxSales] = useState("-1");

  const openPlanEditor = (p?: Plan) => {
    if (p) {
      setEditingPlan(p);
      setFeaturesText((p.features ?? []).join("\n"));
      setMaxProducts(String(p.limits?.max_products ?? -1));
      setMaxSales(String(p.limits?.max_monthly_sales ?? -1));
    } else {
      setEditingPlan({
        slug: "",
        name: "",
        description: "",
        priceAmount: 0,
        currency: "INR",
        billingCycle: "monthly",
        trialDays: 14,
        isActive: true,
        isPublic: true,
        sortOrder: (plansQ.data?.length ?? 0) + 1,
      });
      setFeaturesText("Fast billing & checkout\nDigital receipts");
      setMaxProducts("500");
      setMaxSales("-1");
    }
  };

  const reviewUser = async (
    userId: string,
    decision: "approve" | "reject" | "suspend" | "reactivate",
  ) => {
    let reason: string | undefined;
    if (decision === "reject" || decision === "suspend") {
      reason = window.prompt(`Reason for ${decision} (optional):`) ?? undefined;
    }
    try {
      await platformService.adminReviewUser({ userId, decision, reason });
      toast.success(`User ${decision}d`);
      regsQ.refetch();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const deleteUser = async (userId: string, email: string) => {
    if (
      !window.confirm(
        `Permanently kick & delete ${email} from the database? Their account and shop data will be removed and they must register again from scratch.`,
      )
    ) {
      return;
    }
    try {
      await platformService.adminDeleteUser(userId);
      toast.success(`Deleted ${email}`);
      regsQ.refetch();
      subsQ.refetch();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan?.slug || !editingPlan.name) {
      toast.error("Slug and plan name are required");
      return;
    }
    try {
      await platformService.adminUpsertPlan({
        id: editingPlan.id,
        slug: editingPlan.slug,
        name: editingPlan.name,
        description: editingPlan.description ?? "",
        priceAmount: Number(editingPlan.priceAmount ?? 0),
        currency: editingPlan.currency ?? "INR",
        billingCycle: (editingPlan.billingCycle ?? "monthly") as BillingCycle,
        trialDays: Number(editingPlan.trialDays ?? 0),
        features: featuresText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        limits: {
          max_products: Number(maxProducts),
          max_monthly_sales: Number(maxSales),
        },
        isActive: editingPlan.isActive ?? true,
        isPublic: editingPlan.isPublic ?? true,
        sortOrder: Number(editingPlan.sortOrder ?? 0),
      });
      toast.success("Plan saved");
      setEditingPlan(null);
      plansQ.refetch();
      qc.invalidateQueries({ queryKey: qk.publicPlans });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const updateSubStatus = async (shopId: string, planId: string, newStatus: SubscriptionStatus) => {
    try {
      await platformService.adminUpdateSubscription({ shopId, planId, status: newStatus });
      toast.success("Subscription updated");
      subsQ.refetch();
      regsQ.refetch();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const setUserPlan = async (userId: string, planId: string) => {
    try {
      const res = await platformService.adminSetUserPlan({ userId, planId });
      toast.success(`Plan updated to ${res.planName}`);
      regsQ.refetch();
      subsQ.refetch();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const signOut = async () => {
    await authService.signOut();
    qc.clear();
    navigate({ to: "/signin" });
  };

  if (ctxLoading || !isAdmin) {
    return (
      <div className="min-h-screen bg-[#16022e] text-white grid place-items-center">
        <div className="flex items-center gap-2 text-sm text-purple-200">
          <ShieldCheck className="size-5 text-[#d8b4fe]" />
          <span>Verifying Super Admin access…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#16022e] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 sm:px-6 h-16">
          <div className="flex items-center gap-3">
            <Logo theme="dark" markSize={32} textSize="text-lg" />
            <span className="rounded-full bg-[#6302D1]/40 border border-[#d8b4fe]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#e9d5ff]">
              Super Admin
            </span>
          </div>
          <div className="flex items-center gap-2">
            {ctx.membership && (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="border-purple-700 bg-transparent text-white hover:bg-purple-900"
              >
                <Link to="/sell">
                  <Store className="size-4" />
                  Open POS
                </Link>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={signOut}
              className="text-purple-100 hover:text-white hover:bg-white/10"
            >
              <LogOut className="size-4" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "registrations", label: "Registrations", icon: Users },
              { id: "plans", label: "Plans & Pricing", icon: CreditCard },
              { id: "subscriptions", label: "Shop Subscriptions", icon: Store },
              { id: "audit", label: "Audit History", icon: ClipboardList },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as typeof tab)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                    tab === t.id
                      ? "bg-[#6302D1] text-white shadow-sm"
                      : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <Icon className="size-4" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              regsQ.refetch();
              plansQ.refetch();
              subsQ.refetch();
              auditQ.refetch();
            }}
          >
            <RefreshCw className="size-3.5" />
            Refresh
          </Button>
        </div>

        {/* TAB 1: REGISTRATIONS */}
        {tab === "registrations" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Input
                value={regSearch}
                onChange={(e) => setRegSearch(e.target.value)}
                placeholder="Search by name, email, phone, or status…"
                className="max-w-sm bg-white"
              />
              <span className="text-xs text-slate-500">
                {(regsQ.data ?? []).length} registered user(s)
              </span>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Selected Plan</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(regsQ.data ?? [])
                      .filter((r) => {
                        const q = regSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          r.fullName.toLowerCase().includes(q) ||
                          r.email.toLowerCase().includes(q) ||
                          (r.phone ?? "").toLowerCase().includes(q) ||
                          r.approvalStatus.toLowerCase().includes(q)
                        );
                      })
                      .map((r) => (
                        <tr key={r.userId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{r.fullName}</p>
                            <p className="text-xs text-slate-500">{r.email}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-700 tabular-nums">
                            {r.phone || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <select
                              aria-label={`Plan for ${r.email}`}
                              value={r.selectedPlanId ?? ""}
                              onChange={(e) => {
                                if (e.target.value) void setUserPlan(r.userId, e.target.value);
                              }}
                              className="rounded-lg border border-purple-200 bg-purple-50/70 px-2.5 py-1 text-xs font-semibold text-[#6302D1]"
                            >
                              {!r.selectedPlanId && <option value="">Starter Free</option>}
                              {(plansQ.data ?? [])
                                .filter((p) => p.isActive)
                                .map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                  r.approvalStatus === "approved"
                                    ? "bg-purple-100 text-purple-800"
                                    : r.approvalStatus === "pending"
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {r.approvalStatus}
                              </span>
                              {r.emailConfirmed === false && (
                                <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                  Email unverified
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right space-x-2">
                            {r.approvalStatus !== "approved" && (
                              <Button
                                size="sm"
                                className="bg-[#6302D1] hover:bg-[#5102ad] text-white"
                                onClick={() =>
                                  reviewUser(
                                    r.userId,
                                    r.approvalStatus === "suspended" ? "reactivate" : "approve",
                                  )
                                }
                              >
                                <CheckCircle2 className="size-3.5" />
                                {r.approvalStatus === "suspended" ? "Reactivate" : "Approve"}
                              </Button>
                            )}
                            {r.approvalStatus === "pending" && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-rose-700 border-rose-200 hover:bg-rose-50"
                                onClick={() => reviewUser(r.userId, "reject")}
                              >
                                <XCircle className="size-3.5" />
                                Reject
                              </Button>
                            )}
                            {r.approvalStatus === "approved" && !r.isSuperAdmin && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-amber-700 border-amber-200 hover:bg-amber-50"
                                onClick={() => reviewUser(r.userId, "suspend")}
                              >
                                Suspend
                              </Button>
                            )}
                            {!r.isSuperAdmin && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-rose-700 border-rose-200 hover:bg-rose-50"
                                onClick={() => deleteUser(r.userId, r.email)}
                              >
                                <Trash2 className="size-3.5" />
                                Delete
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    {!regsQ.data?.length && (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                          No registrations found yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PLANS & PRICING */}
        {tab === "plans" && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button
                onClick={() => openPlanEditor()}
                className="bg-[#6302D1] hover:bg-[#5102ad] text-white"
              >
                <Plus className="size-4" />
                New Plan
              </Button>
            </div>

            {editingPlan && (
              <form
                onSubmit={savePlan}
                className="rounded-2xl border border-purple-200 bg-white p-6 space-y-4 shadow-sm"
              >
                <h3 className="text-base font-bold text-slate-900">
                  {editingPlan.id ? `Edit Plan: ${editingPlan.name}` : "Create Plan"}
                </h3>
                <div className="grid sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Name</label>
                    <Input
                      value={editingPlan.name ?? ""}
                      onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      Slug (identifier)
                    </label>
                    <Input
                      value={editingPlan.slug ?? ""}
                      onChange={(e) => setEditingPlan({ ...editingPlan, slug: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Price Amount</label>
                    <Input
                      type="number"
                      value={editingPlan.priceAmount ?? 0}
                      onChange={(e) =>
                        setEditingPlan({ ...editingPlan, priceAmount: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Billing Cycle</label>
                    <select
                      className="w-full h-10 rounded-md border border-input px-3 text-sm"
                      value={editingPlan.billingCycle ?? "monthly"}
                      onChange={(e) =>
                        setEditingPlan({
                          ...editingPlan,
                          billingCycle: e.target.value as BillingCycle,
                        })
                      }
                    >
                      <option value="free">free</option>
                      <option value="monthly">monthly</option>
                      <option value="yearly">yearly</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">Trial Days</label>
                    <Input
                      type="number"
                      value={editingPlan.trialDays ?? 0}
                      onChange={(e) =>
                        setEditingPlan({ ...editingPlan, trialDays: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      Max Products (-1 unlimited)
                    </label>
                    <Input
                      type="number"
                      value={maxProducts}
                      onChange={(e) => setMaxProducts(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Description</label>
                  <Input
                    value={editingPlan.description ?? ""}
                    onChange={(e) =>
                      setEditingPlan({ ...editingPlan, description: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">
                    Features (one per line)
                  </label>
                  <textarea
                    rows={3}
                    className="w-full rounded-md border border-input p-3 text-sm"
                    value={featuresText}
                    onChange={(e) => setFeaturesText(e.target.value)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-6 text-sm">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editingPlan.isActive ?? true}
                      onChange={(e) =>
                        setEditingPlan({ ...editingPlan, isActive: e.target.checked })
                      }
                    />
                    Active
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editingPlan.isPublic ?? true}
                      onChange={(e) =>
                        setEditingPlan({ ...editingPlan, isPublic: e.target.checked })
                      }
                    />
                    Visible on Public Pricing
                  </label>
                </div>
                <div className="flex gap-2">
                  <Button type="submit" className="bg-[#6302D1] hover:bg-[#5102ad] text-white">
                    Save Plan
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setEditingPlan(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            <div className="grid md:grid-cols-3 gap-4">
              {(plansQ.data ?? []).map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono text-slate-400">{p.slug}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${p.isActive ? "bg-purple-100 text-purple-800" : "bg-slate-100 text-slate-500"}`}
                      >
                        {p.isActive ? (p.isPublic ? "Public" : "Hidden") : "Inactive"}
                      </span>
                    </div>
                    <h4 className="mt-2 text-lg font-bold text-slate-900">{p.name}</h4>
                    <p className="text-2xl font-extrabold text-[#6302D1] mt-1">
                      {p.currency} {p.priceAmount}{" "}
                      <span className="text-xs font-normal text-slate-500">/ {p.billingCycle}</span>
                    </p>
                    <p className="mt-2 text-xs text-slate-600">{p.description}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4 w-full"
                    onClick={() => openPlanEditor(p)}
                  >
                    Edit Plan
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: SHOP SUBSCRIPTIONS */}
        {tab === "subscriptions" && (
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Shop</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Change Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(subsQ.data ?? []).map((s) => (
                    <tr key={s.shopId}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{s.shopName}</p>
                        <p className="text-xs text-slate-500">{s.ownerEmail}</p>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Plan for ${s.shopName}`}
                          value={s.planId}
                          onChange={(e) => {
                            const nextPlan = (plansQ.data ?? []).find(
                              (p) => p.id === e.target.value,
                            );
                            const nextStatus: SubscriptionStatus =
                              nextPlan && nextPlan.priceAmount === 0
                                ? "free"
                                : s.status === "free" || s.status === "pending"
                                  ? "active"
                                  : s.status;
                            void updateSubStatus(s.shopId, e.target.value, nextStatus);
                          }}
                          className="rounded-lg border border-purple-200 bg-purple-50/70 px-2.5 py-1.5 text-xs font-semibold text-[#6302D1]"
                        >
                          {(plansQ.data ?? [])
                            .filter((p) => p.isActive)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 font-medium">{s.status}</td>
                      <td className="px-4 py-3 text-right">
                        <select
                          aria-label={`Status for ${s.shopName}`}
                          value={s.status}
                          onChange={(e) =>
                            updateSubStatus(
                              s.shopId,
                              s.planId,
                              e.target.value as SubscriptionStatus,
                            )
                          }
                          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium bg-white"
                        >
                          {[
                            "free",
                            "trial",
                            "pending",
                            "active",
                            "expired",
                            "cancelled",
                            "suspended",
                          ].map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {!subsQ.data?.length && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                        No shop subscriptions yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: AUDIT LOGS */}
        {tab === "audit" && (
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="divide-y divide-slate-100">
              {(auditQ.data ?? []).map((l) => (
                <div key={l.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <div>
                    <span className="font-mono text-xs font-semibold text-[#6302D1]">
                      {l.action}
                    </span>
                    <span className="ml-3 text-xs text-slate-500">
                      {JSON.stringify(l.metadata)}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">
                    {new Date(l.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
              {!auditQ.data?.length && (
                <p className="px-4 py-8 text-center text-sm text-slate-500">
                  No audit events recorded yet.
                </p>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  Gift,
  Lock,
  Plus,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/sello/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CustomerSegment, LoyaltyCustomer, OfferType } from "@/lib/domain/types";
import { errorMessage } from "@/lib/errors";
import { useAccountContext, useEntitlements, useMoney, useSession } from "@/lib/hooks/queries";
import { businessService } from "@/lib/services";

export const Route = createFileRoute("/business")({
  head: () => ({
    meta: [{ title: "Business & Loyalty — PettiPOS" }, { name: "robots", content: "noindex" }],
  }),
  component: () => (
    <AppShell>
      <BusinessHub />
    </AppShell>
  ),
});

function BusinessHub() {
  const { shop } = useSession();
  const { data: ctx } = useAccountContext(true);
  const entitlements = useEntitlements();
  const fmt = useMoney();
  const qc = useQueryClient();

  const [tab, setTab] = useState<"loyalty" | "segments" | "offers" | "analytics">("loyalty");
  const [days, setDays] = useState(30);
  const [customDays, setCustomDays] = useState("30");
  const [selectedCustomer, setSelectedCustomer] = useState<LoyaltyCustomer | null>(null);
  const [redeemPts, setRedeemPts] = useState("10");

  // Offer creation form
  const [offerName, setOfferName] = useState("");
  const [offerType, setOfferType] = useState<OfferType>("percentage");
  const [offerVal, setOfferVal] = useState("10");

  const isBusiness = entitlements.loyalty;

  const settingsQ = useQuery({
    queryKey: ["business", "settings", shop?.id],
    queryFn: businessService.loyaltySettings,
    enabled: isBusiness,
  });

  const customersQ = useQuery({
    queryKey: ["business", "customers", shop?.id],
    queryFn: businessService.loyaltyCustomers,
    enabled: isBusiness,
  });

  const detailQ = useQuery({
    queryKey: ["business", "customer-detail", selectedCustomer?.id],
    queryFn: () => businessService.customerDetail(selectedCustomer!.id),
    enabled: isBusiness && !!selectedCustomer,
  });

  const offersQ = useQuery({
    queryKey: ["business", "offers", shop?.id],
    queryFn: businessService.offers,
    enabled: isBusiness,
  });

  const analyticsQ = useQuery({
    queryKey: ["business", "analytics", shop?.id, days],
    queryFn: () => businessService.analytics(days),
    enabled: isBusiness && tab === "analytics",
  });

  const [loyaltyEnabled, setLoyaltyEnabled] = useState(true);
  const [earnAmount, setEarnAmount] = useState("");
  const [pointValue, setPointValue] = useState("");
  const [minRedeem, setMinRedeem] = useState("");
  const [savingRules, setSavingRules] = useState(false);

  if (!isBusiness) {
    return (
      <>
        <PageHeader title="Business & Loyalty" />
        <div className="mx-auto max-w-xl p-6 md:p-10">
          <div className="rounded-3xl border border-purple-200 bg-purple-50/60 p-8 text-center space-y-4">
            <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#16022e] text-[#d8b4fe]">
              <Lock className="size-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Business Plan Required (₹799/month)
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Upgrade from <strong>{ctx?.subscription?.plan.name ?? "your current plan"}</strong> to
              unlock Customer Loyalty & Reward Points, Segmentation, Promotional Offers, and Profit
              & Inventory Analytics.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Button asChild className="bg-[#16022e] hover:bg-[#6302D1] text-white">
                <Link to="/subscription">View & Upgrade Plan</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/sell">
                  <ArrowLeft className="size-4" />
                  Back to POS
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </>
    );
  }

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    const cur = settingsQ.data;
    if (!cur || savingRules) return;
    setSavingRules(true);
    try {
      await businessService.saveLoyaltySettings({
        enabled: loyaltyEnabled,
        earnAmountPerPoint: Number(earnAmount || cur.earnAmountPerPoint),
        pointValueAmount: Number(pointValue || cur.pointValueAmount),
        minRedeemPoints: Number(minRedeem || cur.minRedeemPoints),
        regularMinOrders: cur.regularMinOrders,
        highValueMinSpent: cur.highValueMinSpent,
        inactiveDays: cur.inactiveDays,
      });
      toast.success("Loyalty rules updated");
      void settingsQ.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingRules(false);
    }
  };

  const handleRedeem = async () => {
    if (!selectedCustomer) return;
    try {
      const res = await businessService.redeemPoints({
        customerId: selectedCustomer.id,
        points: Number(redeemPts),
      });
      toast.success(`Redeemed! Discount value: ${fmt(res.discountValue)}`);
      customersQ.refetch();
      detailQ.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerName.trim()) return;
    try {
      await businessService.saveOffer({
        name: offerName.trim(),
        offerType,
        discountValue: Number(offerVal || 0),
        isActive: true,
      });
      toast.success("Offer created");
      setOfferName("");
      offersQ.refetch();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const customers = customersQ.data ?? [];
  const segmentCounts: Record<CustomerSegment, number> = {
    Regulars: customers.filter((c) => c.segment === "Regulars").length,
    "High-value": customers.filter((c) => c.segment === "High-value").length,
    Inactive: customers.filter((c) => c.segment === "Inactive").length,
    New: customers.filter((c) => c.segment === "New").length,
  };

  return (
    <>
      <PageHeader title="Business & Loyalty" />
      <div className="mx-auto w-full max-w-5xl p-4 md:p-8 space-y-6">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "loyalty", label: "Loyalty & Rewards", icon: Award },
            { id: "segments", label: "Customer Segments", icon: Users },
            { id: "offers", label: "Promotional Offers", icon: Gift },
            { id: "analytics", label: "Sales & Inventory Analytics", icon: BarChart3 },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                  tab === t.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface border border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* TAB 1: LOYALTY & REWARDS */}
        {tab === "loyalty" && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <form
                onSubmit={handleSaveRules}
                className="rounded-2xl border border-border bg-surface p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold flex items-center gap-2">
                    <Sparkles className="size-4 text-primary" />
                    Loyalty Rules
                  </h3>
                  <button
                    type="button"
                    onClick={() => setLoyaltyEnabled((v) => !v)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${loyaltyEnabled ? "bg-purple-100 text-[#6302D1]" : "bg-secondary text-muted-foreground"}`}
                  >
                    {loyaltyEnabled ? "Active" : "Paused"}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Spend for 1 pt (₹)
                    </label>
                    <Input
                      type="number"
                      min={1}
                      step="0.01"
                      placeholder={String(settingsQ.data?.earnAmountPerPoint ?? 100)}
                      value={earnAmount}
                      onChange={(e) => setEarnAmount(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground">
                      1 pt value (₹)
                    </label>
                    <Input
                      type="number"
                      min={0.1}
                      step="0.01"
                      placeholder={String(settingsQ.data?.pointValueAmount ?? 1)}
                      value={pointValue}
                      onChange={(e) => setPointValue(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-muted-foreground">
                      Min redeem pts
                    </label>
                    <Input
                      type="number"
                      min={1}
                      placeholder={String(settingsQ.data?.minRedeemPoints ?? 10)}
                      value={minRedeem}
                      onChange={(e) => setMinRedeem(e.target.value)}
                    />
                  </div>
                </div>
                <Button type="submit" disabled={savingRules} className="w-full sm:w-auto">
                  {savingRules ? "Saving…" : "Save Loyalty Rules"}
                </Button>
              </form>

              <div className="rounded-2xl border border-border bg-surface overflow-hidden">
                <div className="px-4 py-3 border-b border-border font-semibold text-sm">
                  Customer Points Balances
                </div>
                <div className="divide-y divide-border">
                  {customers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCustomer(c)}
                      className={`w-full px-4 py-3 flex items-center justify-between text-left hover:bg-secondary/50 cursor-pointer ${
                        selectedCustomer?.id === c.id ? "bg-accent/50" : ""
                      }`}
                    >
                      <div>
                        <p className="font-medium text-sm">{c.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {c.purchasesCount} orders · {fmt(c.totalSpent)} · {c.segment}
                        </p>
                      </div>
                      <span className="rounded-full bg-purple-100 text-purple-800 px-3 py-1 text-xs font-bold tabular">
                        {c.pointsBalance} pts
                      </span>
                    </button>
                  ))}
                  {!customers.length && (
                    <p className="p-6 text-center text-sm text-muted-foreground">
                      Add customers and complete sales to earn loyalty points automatically.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              {selectedCustomer ? (
                <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
                  <div>
                    <h3 className="text-lg font-bold">{selectedCustomer.name}</h3>
                    <p className="text-sm text-muted-foreground">
                      Balance: <strong>{selectedCustomer.pointsBalance} pts</strong> · Lifetime
                      earned: {selectedCustomer.lifetimeEarned}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <Input
                      type="number"
                      value={redeemPts}
                      onChange={(e) => setRedeemPts(e.target.value)}
                      placeholder="Points"
                    />
                    <Button onClick={handleRedeem}>Redeem</Button>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2">
                      Frequently Purchased
                    </h4>
                    <div className="space-y-1 text-sm">
                      {(detailQ.data?.frequentProducts ?? []).map((p) => (
                        <div key={p.name} className="flex justify-between">
                          <span>{p.name}</span>
                          <span className="text-muted-foreground tabular">
                            {p.qty}x · {fmt(p.total)}
                          </span>
                        </div>
                      ))}
                      {!detailQ.data?.frequentProducts.length && (
                        <p className="text-xs text-muted-foreground">No purchases yet.</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2">
                      Points History
                    </h4>
                    <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
                      {(detailQ.data?.transactions ?? []).map((tx) => (
                        <div
                          key={tx.id}
                          className="flex justify-between border-b border-border/60 pb-1.5"
                        >
                          <span>{tx.description}</span>
                          <span
                            className={`font-semibold tabular ${tx.points >= 0 ? "text-[#6302D1]" : "text-rose-600"}`}
                          >
                            {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
                  Select a customer to view points history, frequent products, and redeem rewards.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: SEGMENTATION */}
        {tab === "segments" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {(["Regulars", "High-value", "Inactive", "New"] as CustomerSegment[]).map((seg) => (
                <div key={seg} className="rounded-2xl border border-border bg-surface p-4">
                  <p className="text-xs font-semibold text-muted-foreground">{seg}</p>
                  <p className="mt-1 text-2xl font-bold tabular">{segmentCounts[seg]}</p>
                </div>
              ))}
            </div>
            <div className="rounded-2xl border border-border bg-surface divide-y divide-border">
              {customers.map((c) => (
                <div key={c.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {c.purchasesCount} purchases · {fmt(c.totalSpent)}
                    </p>
                  </div>
                  <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold">
                    {c.segment}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: PROMOTIONAL OFFERS */}
        {tab === "offers" && (
          <div className="space-y-4">
            <form
              onSubmit={handleCreateOffer}
              className="rounded-2xl border border-border bg-surface p-5 grid sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="text-xs font-medium">Offer Name</label>
                <Input
                  value={offerName}
                  onChange={(e) => setOfferName(e.target.value)}
                  placeholder="Weekend 10% Off"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Type</label>
                <select
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-sm"
                  value={offerType}
                  onChange={(e) => setOfferType(e.target.value as OfferType)}
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed Amount</option>
                  <option value="min_purchase">Min Purchase</option>
                  <option value="loyalty_reward">Loyalty Reward</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium">Value</label>
                <Input
                  type="number"
                  value={offerVal}
                  onChange={(e) => setOfferVal(e.target.value)}
                />
              </div>
              <Button type="submit">
                <Plus className="size-4" />
                Add Offer
              </Button>
            </form>

            <div className="rounded-2xl border border-border bg-surface divide-y divide-border">
              {(offersQ.data ?? []).map((o) => (
                <div key={o.id} className="px-4 py-3 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold">{o.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {o.offerType} ·{" "}
                      {o.offerType === "percentage" ? `${o.discountValue}%` : fmt(o.discountValue)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={async () => {
                      await businessService.saveOffer({
                        id: o.id,
                        name: o.name,
                        offerType: o.offerType,
                        discountValue: o.discountValue,
                        isActive: !o.isActive,
                      });
                      qc.invalidateQueries({ queryKey: ["business", "offers"] });
                    }}
                  >
                    {o.isActive ? "Active" : "Paused"}
                  </Button>
                </div>
              ))}
              {!offersQ.data?.length && (
                <p className="p-6 text-center text-sm text-muted-foreground">
                  No promotional offers created yet.
                </p>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: SALES & INVENTORY ANALYTICS */}
        {tab === "analytics" && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              {[7, 30, 90].map((d) => (
                <Button
                  key={d}
                  size="sm"
                  variant={days === d ? "default" : "outline"}
                  onClick={() => {
                    setDays(d);
                    setCustomDays(String(d));
                  }}
                >
                  Last {d} days
                </Button>
              ))}
              <form
                className="flex items-center gap-1.5 ml-auto"
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Math.max(1, Math.min(365, Math.round(Number(customDays) || 30)));
                  setDays(parsed);
                  setCustomDays(String(parsed));
                }}
              >
                <Input
                  type="number"
                  min={1}
                  max={365}
                  value={customDays}
                  onChange={(e) => setCustomDays(e.target.value)}
                  className="h-9 w-20 text-sm"
                  aria-label="Custom days range"
                />
                <Button type="submit" size="sm" variant="outline">
                  Apply Days
                </Button>
              </form>
            </div>

            {analyticsQ.data && (
              <>
                {(analyticsQ.data.costCoveragePct ?? 0) < 100 && (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                    <AlertTriangle className="size-4 shrink-0 text-amber-700 mt-0.5" />
                    <span>
                      Cost price is configured on{" "}
                      <strong>
                        {analyticsQ.data.inventoryInsights.costedProductsCount ?? 0} of{" "}
                        {analyticsQ.data.inventoryInsights.totalProductsCount ?? 0}
                      </strong>{" "}
                      products ({analyticsQ.data.costCoveragePct ?? 0}% revenue costed). Profit &
                      margin reflect recorded product costs only (cost-based estimate, not full
                      accounting profit).
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-2xl border border-border bg-surface p-4">
                    <p className="text-xs text-muted-foreground">Period Revenue ({days}d)</p>
                    <p className="mt-1 text-2xl font-bold tabular">
                      {fmt(analyticsQ.data.currentRevenue)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Prev: {fmt(analyticsQ.data.previousRevenue)}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-surface p-4">
                    <p className="text-xs text-muted-foreground">Cost-Based Profit</p>
                    <p className="mt-1 text-2xl font-bold tabular text-[#6302D1]">
                      {fmt(analyticsQ.data.estimatedProfit)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Margin: {analyticsQ.data.estimatedMarginPct}% · Coverage:{" "}
                      {analyticsQ.data.costCoveragePct ?? 0}%
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-surface p-4">
                    <p className="text-xs text-muted-foreground">Avg Transaction</p>
                    <p className="mt-1 text-2xl font-bold tabular">
                      {fmt(analyticsQ.data.avgTransactionValue)}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {analyticsQ.data.currentOrders} orders
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border bg-surface p-4">
                    <p className="text-xs text-muted-foreground">Stock Value</p>
                    <p className="mt-1 text-2xl font-bold tabular">
                      {fmt(analyticsQ.data.inventoryInsights.totalStockValue)}
                    </p>
                    <p className="text-xs text-amber-700 mt-1">
                      {analyticsQ.data.inventoryInsights.lowStockCount} low stock items
                    </p>
                  </div>
                </div>

                <div className="grid md:grid-cols-3 gap-6">
                  <div className="rounded-2xl border border-border bg-surface p-5">
                    <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                      <TrendingUp className="size-4 text-[#6302D1]" />
                      Best-Selling Products
                    </h4>
                    <div className="space-y-2 text-sm">
                      {analyticsQ.data.bestSelling.map((b) => (
                        <div key={b.name} className="flex justify-between">
                          <span>{b.name}</span>
                          <span className="tabular font-medium">
                            {b.qty} sold · {fmt(b.revenue)}
                          </span>
                        </div>
                      ))}
                      {!analyticsQ.data.bestSelling.length && (
                        <p className="text-xs text-muted-foreground">No sales data in period.</p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-surface p-5">
                    <h4 className="font-semibold text-sm mb-3">Category Performance</h4>
                    <div className="space-y-2 text-sm">
                      {analyticsQ.data.categoryPerformance.map((c) => (
                        <div key={c.category} className="flex justify-between">
                          <span>{c.category}</span>
                          <span className="tabular font-medium">
                            {c.qty} qty · {fmt(c.revenue)}
                          </span>
                        </div>
                      ))}
                      {!analyticsQ.data.categoryPerformance.length && (
                        <p className="text-xs text-muted-foreground">
                          No category sales in period.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-border bg-surface p-5">
                    <h4 className="font-semibold text-sm mb-3">Slow-Moving Products</h4>
                    <div className="space-y-2 text-sm">
                      {analyticsQ.data.slowMoving.map((s) => (
                        <div key={s.id} className="flex justify-between">
                          <span>{s.name}</span>
                          <span className="tabular text-muted-foreground">
                            {s.soldQty} sold · stock {s.stock ?? "—"}
                          </span>
                        </div>
                      ))}
                      {!analyticsQ.data.slowMoving.length && (
                        <p className="text-xs text-muted-foreground">No products found.</p>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

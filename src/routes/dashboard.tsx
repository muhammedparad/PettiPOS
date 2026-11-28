import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Package,
  Receipt,
  ScanLine,
  TrendingUp,
  Users,
} from "lucide-react";
import { AppShell, EmptyState, PageHeader } from "@/components/sello/AppShell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { stockLeft } from "@/lib/domain/cart";
import { errorMessage } from "@/lib/errors";
import {
  useCatalog,
  useCustomers,
  useDailySummary,
  useEntitlements,
  useMoney,
  useSales,
  useSession,
} from "@/lib/hooks/queries";
import { formatQty } from "@/lib/money";
import { paymentLabel, statusLabel } from "@/lib/receipt/document";
import { businessService } from "@/lib/services";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — PettiPOS" },
      {
        name: "description",
        content: "Today's sales, transactions, low-stock alerts, and business insights.",
      },
      { property: "og:title", content: "Dashboard — PettiPOS" },
    ],
  }),
  component: () => (
    <AppShell>
      <Dashboard />
    </AppShell>
  ),
});

function Dashboard() {
  const { shop } = useSession();
  const entitlements = useEntitlements();
  const m = useMoney();

  // Independent parallel data loads (partial loading: each card renders as soon as its query arrives)
  const summaryQ = useDailySummary("today");
  const catalog = useCatalog();
  const recentSalesQ = useSales({ search: "", range: "all", payment: "all" });
  const customersQ = useCustomers("");
  const bizAnalyticsQ = useQuery({
    queryKey: ["business", "analytics", shop?.id, 30],
    queryFn: () => businessService.analytics(30),
    enabled: entitlements.profitAnalysis,
    staleTime: 60_000,
  });

  const summary = summaryQ.data;
  const recentSales = recentSalesQ.data?.pages[0]?.items.slice(0, 6) ?? [];
  const totalCustomers = customersQ.data?.pages[0]?.total ?? 0;

  const lowStockItems = catalog.products
    .map((p) => ({ p, left: stockLeft(p, !!shop?.trackStock) }))
    .filter((x): x is { p: typeof x.p; left: number } => x.left !== undefined && x.left <= 5)
    .sort((a, b) => a.left - b.left)
    .slice(0, 6);

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle={shop?.name ? `${shop.name} · Overview` : "Shop overview"}
        action={
          <Button asChild>
            <Link to="/sell">
              <ScanLine className="size-4" />
              Start selling
            </Link>
          </Button>
        }
      />

      <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-8">
        {/* TOP KPI STRIP */}
        <section aria-label="Today's summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {/* KPI 1: Today's Sales */}
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-soft">
            <p className="text-xs font-medium text-muted-foreground">Today&apos;s sales</p>
            {summaryQ.isLoading && !summary ? (
              <div className="mt-2 space-y-2">
                <Skeleton className="h-7 w-28" />
                <Skeleton className="h-3.5 w-36" />
              </div>
            ) : summaryQ.error && !summary ? (
              <p className="mt-2 text-xs text-destructive">{errorMessage(summaryQ.error)}</p>
            ) : (
              <>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular">
                  {m(summary?.totalSales ?? 0)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular">
                  Cash {m(summary?.cash ?? 0)} · UPI {m(summary?.upi ?? 0)}
                </p>
              </>
            )}
          </div>

          {/* KPI 2: Transactions */}
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-soft">
            <p className="text-xs font-medium text-muted-foreground">Transactions</p>
            {summaryQ.isLoading && !summary ? (
              <div className="mt-2 space-y-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ) : (
              <>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular">
                  {summary?.salesCount ?? 0}
                </p>
                <p className="mt-1 text-xs text-muted-foreground tabular">
                  {formatQty(summary?.itemsSold ?? 0)} items sold today
                </p>
              </>
            )}
          </div>

          {/* KPI 3: Low-stock alerts */}
          <Link
            to="/products"
            className="press rounded-2xl border border-border bg-surface p-4 shadow-soft hover:border-muted-foreground/30 transition-colors"
          >
            <p className="text-xs font-medium text-muted-foreground">Low-stock items</p>
            {catalog.isLoading ? (
              <div className="mt-2 space-y-2">
                <Skeleton className="h-7 w-14" />
                <Skeleton className="h-3.5 w-28" />
              </div>
            ) : (
              <>
                <p
                  className={cn(
                    "mt-1 text-2xl font-bold tracking-tight tabular",
                    lowStockItems.length > 0 && "text-amber-700",
                  )}
                >
                  {lowStockItems.length}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {catalog.total} total product{catalog.total === 1 ? "" : "s"}
                </p>
              </>
            )}
          </Link>

          {/* KPI 4: Customers & Receivables */}
          <Link
            to="/customers"
            className="press rounded-2xl border border-border bg-surface p-4 shadow-soft hover:border-muted-foreground/30 transition-colors"
          >
            <p className="text-xs font-medium text-muted-foreground">
              {entitlements.customerCredit ? "Outstanding credit" : "Customers"}
            </p>
            {(
              entitlements.customerCredit ? summaryQ.isLoading && !summary : customersQ.isLoading
            ) ? (
              <div className="mt-2 space-y-2">
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            ) : entitlements.customerCredit ? (
              <>
                <p
                  className={cn(
                    "mt-1 text-2xl font-bold tracking-tight tabular",
                    (summary?.outstandingTotal ?? 0) > 0 && "text-rose-700",
                  )}
                >
                  {m(summary?.outstandingTotal ?? 0)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {totalCustomers} saved customers
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-2xl font-bold tracking-tight tabular">{totalCustomers}</p>
                <p className="mt-1 text-xs text-muted-foreground">Saved customer accounts</p>
              </>
            )}
          </Link>
        </section>

        {/* PAYMENT BREAKDOWN STRIP (when today has sales) */}
        {summary && summary.totalSales > 0 && (
          <section className="rounded-2xl border border-border bg-surface p-4 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <p className="text-sm font-semibold">Today&apos;s collection split</p>
              {summary.refunds > 0 && (
                <span className="text-xs font-medium text-destructive tabular">
                  Refunds: −{m(summary.refunds)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm tabular">
              {(["cash", "upi", "card", "credit"] as const).map((method) => {
                const val = summary[method];
                const pct =
                  summary.totalSales > 0 ? Math.round((val / summary.totalSales) * 100) : 0;
                return (
                  <div key={method} className="rounded-xl bg-secondary/50 px-3 py-2.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{paymentLabel[method]}</span>
                      <span>{pct}%</span>
                    </div>
                    <p className="mt-1 font-semibold">{m(val)}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* MAIN 2-COLUMN SECTION: RECENT SALES + LOW-STOCK ALERTS */}
        <section className="grid gap-6 lg:grid-cols-12">
          {/* Recent Sales */}
          <div className="lg:col-span-7 rounded-2xl border border-border bg-surface overflow-hidden shadow-soft">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Receipt className="size-4 text-[#6302D1]" />
                <h2 className="text-sm font-semibold">Recent sales</h2>
              </div>
              <Link
                to="/sales"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#6302D1] hover:underline"
              >
                View all <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {recentSalesQ.isLoading && !recentSalesQ.data ? (
              <div
                className="divide-y divide-border p-4 space-y-3"
                aria-busy="true"
                aria-label="Loading recent sales"
              >
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="flex items-center justify-between pt-2 first:pt-0">
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-44" />
                    </div>
                    <Skeleton className="h-4 w-16" />
                  </div>
                ))}
              </div>
            ) : recentSalesQ.error && recentSales.length === 0 ? (
              <div className="p-6 text-center text-sm text-destructive">
                {errorMessage(recentSalesQ.error)}
              </div>
            ) : recentSales.length === 0 ? (
              <EmptyState
                icon={Receipt}
                title="No sales yet"
                text="Your sales activity will appear here."
                action={
                  <Button asChild size="sm">
                    <Link to="/sell">Start your first sale</Link>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-border">
                {recentSales.map((s) => (
                  <li key={s.id}>
                    <Link
                      to="/sales"
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          #{s.number}{" "}
                          <span className="font-normal text-muted-foreground">
                            · {s.customerName ?? "Walk-in"}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(s.date).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}{" "}
                          · {paymentLabel[s.payment]}
                          {s.status !== "completed"
                            ? ` · ${statusLabel(s.status)}`
                            : s.outstandingAmount > 0
                              ? ` · ${m(s.outstandingAmount)} due`
                              : ""}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 text-sm font-semibold tabular",
                          s.status !== "completed" && "text-muted-foreground line-through",
                        )}
                      >
                        {m(s.total)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Low-Stock Alerts */}
          <div className="lg:col-span-5 rounded-2xl border border-border bg-surface overflow-hidden shadow-soft">
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-amber-600" />
                <h2 className="text-sm font-semibold">Low-stock alerts</h2>
              </div>
              <Link
                to="/products"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#6302D1] hover:underline"
              >
                Products <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {catalog.isLoading ? (
              <div className="p-4 space-y-3" aria-busy="true" aria-label="Loading stock alerts">
                {Array.from({ length: 4 }, (_, i) => (
                  <div key={i} className="flex items-center justify-between">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-4 w-14" />
                  </div>
                ))}
              </div>
            ) : !shop?.trackStock ? (
              <EmptyState
                icon={Package}
                title="Stock tracking is off"
                text="Turn on stock tracking in More → Shop & settings to get low-stock alerts."
              />
            ) : lowStockItems.length === 0 ? (
              <EmptyState
                icon={Package}
                title="Stock levels look good"
                text="Products with 5 or fewer units left will appear here automatically."
              />
            ) : (
              <ul className="divide-y divide-border">
                {lowStockItems.map(({ p, left }) => (
                  <li key={p.id}>
                    <Link
                      to="/products"
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-secondary/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        <p className="text-xs text-muted-foreground tabular">{m(p.price)}</p>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular",
                          left <= 0 ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-900",
                        )}
                      >
                        {left <= 0 ? "Out of stock" : `${formatQty(left)} left`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* GRADUAL BUSINESS INSIGHTS (only rendered for Business plan subscribers — zero locked clutter for Free/Pro) */}
        {entitlements.profitAnalysis && (
          <section className="rounded-2xl border border-purple-200/80 bg-purple-50/40 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart3 className="size-4 text-[#6302D1]" />
                <h2 className="text-sm font-semibold text-purple-950">30-Day Business Insights</h2>
              </div>
              <Link
                to="/business"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#6302D1] hover:underline"
              >
                Full analytics <ArrowRight className="size-3.5" />
              </Link>
            </div>

            {bizAnalyticsQ.isLoading && !bizAnalyticsQ.data ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Array.from({ length: 4 }, (_, i) => (
                  <div
                    key={i}
                    className="rounded-xl bg-white border border-purple-100 p-3.5 space-y-2"
                  >
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-6 w-24" />
                  </div>
                ))}
              </div>
            ) : bizAnalyticsQ.data ? (
              <div className="grid gap-4 md:grid-cols-12">
                <div className="md:col-span-7 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-white border border-purple-100 p-3.5">
                    <p className="text-xs text-muted-foreground">30d Revenue</p>
                    <p className="mt-1 text-xl font-bold tabular">
                      {m(bizAnalyticsQ.data.currentRevenue)}
                    </p>
                    <p className="text-[11px] text-muted-foreground tabular">
                      Prev 30d: {m(bizAnalyticsQ.data.previousRevenue)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-purple-100 p-3.5">
                    <p className="text-xs text-muted-foreground">Est. Profit</p>
                    <p className="mt-1 text-xl font-bold text-[#6302D1] tabular">
                      {m(bizAnalyticsQ.data.estimatedProfit)}
                    </p>
                    <p className="text-[11px] text-muted-foreground tabular">
                      Margin {bizAnalyticsQ.data.estimatedMarginPct}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-purple-100 p-3.5">
                    <p className="text-xs text-muted-foreground">Avg Ticket</p>
                    <p className="mt-1 text-xl font-bold tabular">
                      {m(bizAnalyticsQ.data.avgTransactionValue)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white border border-purple-100 p-3.5">
                    <p className="text-xs text-muted-foreground">Stock Value</p>
                    <p className="mt-1 text-xl font-bold tabular">
                      {m(bizAnalyticsQ.data.inventoryInsights.totalStockValue)}
                    </p>
                  </div>
                </div>
                <div className="md:col-span-5 rounded-xl bg-white border border-purple-100 p-3.5">
                  <p className="mb-2 text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                    <TrendingUp className="size-3.5 text-[#6302D1]" />
                    Top selling (30d)
                  </p>
                  <div className="space-y-1.5 text-xs">
                    {bizAnalyticsQ.data.bestSelling.slice(0, 4).map((b) => (
                      <div key={b.name} className="flex justify-between gap-2">
                        <span className="truncate font-medium">{b.name}</span>
                        <span className="shrink-0 text-muted-foreground tabular">
                          {b.qty}× · {m(b.revenue)}
                        </span>
                      </div>
                    ))}
                    {bizAnalyticsQ.data.bestSelling.length === 0 && (
                      <p className="text-muted-foreground">Complete sales to see top products.</p>
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        )}

        {/* Quick Shortcuts */}
        <section className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/sell">
              <ScanLine className="size-3.5" />
              New sale
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/products" search={{ new: "" }}>
              <Package className="size-3.5" />
              Add product
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/customers">
              <Users className="size-3.5" />
              Customers
            </Link>
          </Button>
        </section>
      </div>
    </>
  );
}

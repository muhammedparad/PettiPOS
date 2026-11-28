import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  BarChart3,
  Gift,
  HandCoins,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/sello/AppShell";
import { Field } from "@/components/sello/AuthLayout";
import { RecordPayment } from "@/components/sello/RecordPayment";
import { HighlightText } from "@/components/sello/SmartSearch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { CollectMethod, CustomerSegment } from "@/lib/domain/types";
import { phoneSchema } from "@/lib/domain/validation";
import { errorMessage, fieldOf } from "@/lib/errors";
import {
  invalidateAfterSale,
  invalidateCustomers,
  useCustomer,
  useCustomers,
  useEntitlements,
  useMoney,
  useSession,
} from "@/lib/hooks/queries";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { amountChars, parseAmount } from "@/lib/money";
import { paymentLabel, recordedMethodLabel, statusLabel } from "@/lib/receipt/document";
import { businessService, customerService, paymentService } from "@/lib/services";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/customers")({
  head: () => ({
    meta: [
      { title: "Customers — PettiPOS" },
      {
        name: "description",
        content: "Your customers, two-way balances, purchase history, and loyalty management.",
      },
      { property: "og:title", content: "Customers — PettiPOS" },
      {
        property: "og:description",
        content: "Your customers, two-way balances, purchase history, and loyalty management.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AppShell>
      <Customers />
    </AppShell>
  ),
});

type Form = {
  id?: string | undefined;
  name: string;
  phone: string;
  customerCode: string;
  notes: string;
};

const SEGMENTS: CustomerSegment[] = ["Regulars", "High-value", "Inactive", "New"];

function Customers() {
  const { shop } = useSession();
  const entitlements = useEntitlements();
  const isBusiness = entitlements.loyalty;
  const isProOrAbove = entitlements.customerCredit;
  const m = useMoney();
  const qc = useQueryClient();

  const [view, setView] = useState<"directory" | "insights">("directory");
  const [segmentFilter, setSegmentFilter] = useState<CustomerSegment | "All">("All");
  const [q, setQ] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Form>({ name: "", phone: "", customerCode: "", notes: "" });
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const debouncedQ = useDebounced(q.trim(), 200);
  const all = useCustomers("");
  const filtered = useCustomers(debouncedQ);
  const totalCustomers = all.data?.pages[0]?.total ?? 0;
  const baseList = useMemo(
    () => filtered.data?.pages.flatMap((p) => p.items) ?? [],
    [filtered.data],
  );

  const detail = useCustomer(openId);
  const open = openId ? detail.data?.customer : undefined;
  const history = useMemo(() => detail.data?.sales ?? [], [detail.data]);
  const payments = useMemo(() => detail.data?.payments ?? [], [detail.data]);
  const obligations = useMemo(() => detail.data?.obligations ?? [], [detail.data]);

  // Business-only loyalty queries
  const settingsQ = useQuery({
    queryKey: ["business", "settings", shop?.id],
    queryFn: businessService.loyaltySettings,
    enabled: isBusiness,
  });
  const loyaltyCustomersQ = useQuery({
    queryKey: ["business", "customers", shop?.id],
    queryFn: businessService.loyaltyCustomers,
    enabled: isBusiness,
  });
  const offersQ = useQuery({
    queryKey: ["business", "offers", shop?.id],
    queryFn: businessService.offers,
    enabled: isBusiness,
  });
  const openLoyaltyDetailQ = useQuery({
    queryKey: ["business", "customer-detail", openId],
    queryFn: () => businessService.customerDetail(openId!),
    enabled: isBusiness && !!openId,
  });

  const loyaltyById = useMemo(
    () => new Map((loyaltyCustomersQ.data ?? []).map((lc) => [lc.id, lc])),
    [loyaltyCustomersQ.data],
  );

  const list = useMemo(() => {
    if (!isBusiness || segmentFilter === "All") return baseList;
    return baseList.filter((c) => loyaltyById.get(c.id)?.segment === segmentFilter);
  }, [baseList, isBusiness, segmentFilter, loyaltyById]);

  const startAdd = () => {
    setForm({ name: "", phone: "", customerCode: "", notes: "" });
    setErrors({});
    setAdding(true);
  };
  const startEdit = () => {
    if (!open) return;
    setForm({
      id: open.id,
      name: open.name,
      phone: open.phone ?? "",
      customerCode: open.customerCode ?? "",
      notes: open.notes ?? "",
    });
    setErrors({});
    setAdding(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || saving) return;
    if (!phoneSchema.safeParse(form.phone).success)
      return setErrors({ phone: "Enter a valid phone number" });
    setSaving(true);
    try {
      const input = {
        name: form.name.trim(),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.customerCode.trim() ? { customerCode: form.customerCode.trim() } : {}),
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      };
      if (form.id) await customerService.update(form.id, input);
      else await customerService.create(input);
      await invalidateCustomers(qc);
      toast.success(form.id ? "Customer updated" : "Customer added");
      setAdding(false);
    } catch (err) {
      const f = fieldOf(err);
      if (f === "phone" || f === "name") setErrors({ [f]: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // Account activity (unpaid sales + shop obligations combined cleanly)
  const accountActivity = useMemo(() => {
    const items: {
      id: string;
      date: string;
      label: string;
      amount: string;
      tone: "due" | "shop_owes" | "neutral";
    }[] = [];
    for (const s of history) {
      if (s.status === "completed" && s.outstandingAmount > 0) {
        items.push({
          id: `unpaid-${s.id}`,
          date: s.date,
          label: `Sale #${s.number} unpaid balance`,
          amount: `${m(s.outstandingAmount)} due`,
          tone: "due",
        });
      }
    }
    for (const o of obligations) {
      items.push({
        id: `ob-${o.id}`,
        date: o.date,
        label:
          o.kind === "change_owed"
            ? o.note || `Change not yet handed over${o.saleNumber ? ` (#${o.saleNumber})` : ""}`
            : o.kind === "settlement"
              ? `Handed over (${o.method ? recordedMethodLabel[o.method] : "Cash"})${o.note ? ` · ${o.note}` : ""}`
              : o.kind === "checkout_offset"
                ? `Applied on sale${o.saleNumber ? ` #${o.saleNumber}` : ""}`
                : o.note || "Refund credit",
        amount: o.amount > 0 ? `+${m(o.amount)} shop owes` : `−${m(Math.abs(o.amount))} settled`,
        tone: o.amount > 0 ? "shop_owes" : "neutral",
      });
    }
    for (const p of payments) {
      if (p.kind === "payment" && p.method !== "shop_credit") {
        items.push({
          id: `pay-${p.id}`,
          date: p.date,
          label: `Payment received (${recordedMethodLabel[p.method]}) · Sale #${p.saleNumber}`,
          amount: m(p.amount),
          tone: "neutral",
        });
      }
    }
    return items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [history, obligations, payments, m]);

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle={`${totalCustomers} customer${totalCustomers === 1 ? "" : "s"}`}
        action={
          <Button onClick={startAdd}>
            <Plus />
            <span className="hidden sm:inline">Add customer</span>
          </Button>
        }
      />
      <div className="mx-auto w-full max-w-5xl space-y-5 p-4 md:p-8">
        {/* Business Sub-Navigation */}
        {isBusiness && (
          <div className="flex flex-wrap gap-2">
            {[
              { id: "directory" as const, label: "Customers", icon: Users },
              { id: "insights" as const, label: "Loyalty Insights", icon: BarChart3 },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setView(t.id)}
                className={cn(
                  "press inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors",
                  view === t.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface border border-border text-muted-foreground hover:text-foreground",
                )}
              >
                <t.icon className="size-4" />
                {t.label}
              </button>
            ))}
          </div>
        )}

        {/* VIEW 1: CUSTOMERS DIRECTORY */}
        {view === "directory" && (
          <div className="space-y-4">
            <div className="relative flex items-center">
              <Search className="absolute left-3.5 size-4 text-muted-foreground pointer-events-none" />
              <Input
                className="pl-10 pr-9"
                placeholder="Search name, phone number, or code"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (list.length > 0 && e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIdx((i) => Math.min(list.length - 1, i + 1));
                  } else if (list.length > 0 && e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(0, i - 1));
                  } else if (e.key === "Enter" && q.trim() && list.length > 0) {
                    e.preventDefault();
                    const pick = list[Math.min(activeIdx, list.length - 1)];
                    if (pick) setOpenId(pick.id);
                  } else if (e.key === "Escape" && q) {
                    e.preventDefault();
                    setQ("");
                    setActiveIdx(0);
                  }
                }}
              />
              {q && (
                <button
                  type="button"
                  onClick={() => {
                    setQ("");
                    setActiveIdx(0);
                  }}
                  className="absolute right-3 text-muted-foreground hover:text-foreground"
                  aria-label="Clear customer search"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>

            {isBusiness && (
              <div className="flex flex-wrap gap-1.5">
                {(["All", ...SEGMENTS] as const).map((seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setSegmentFilter(seg)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      segmentFilter === seg
                        ? "border-primary bg-accent text-accent-foreground"
                        : "border-border bg-surface text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {seg}
                  </button>
                ))}
              </div>
            )}

            {all.isLoading || (filtered.isLoading && !filtered.data) ? (
              <ul
                className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface"
                aria-label="Loading customers"
              >
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <li key={i} className="flex items-center gap-3.5 px-4 py-3.5">
                    <Skeleton className="size-10 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-36" />
                      <Skeleton className="h-3 w-28" />
                    </div>
                    <Skeleton className="h-5 w-16 rounded-full" />
                  </li>
                ))}
              </ul>
            ) : filtered.error && !baseList.length ? (
              <EmptyState
                icon={Users}
                title="Couldn't load customers"
                text={errorMessage(filtered.error)}
                action={
                  <Button variant="outline" onClick={() => filtered.refetch()}>
                    Try again
                  </Button>
                }
              />
            ) : totalCustomers === 0 ? (
              <EmptyState
                icon={Users}
                title="No customers yet"
                text="Customers are optional. Add them to track purchases, two-way balances, and loyalty rewards."
                action={
                  <Button onClick={startAdd}>
                    <Plus />
                    Add customer
                  </Button>
                }
              />
            ) : list.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No results"
                text={
                  q
                    ? `No customer matches “${q}”.`
                    : `No customers in ${segmentFilter} segment yet.`
                }
              />
            ) : (
              <>
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                  {list.map((c, idx) => {
                    const due = c.outstanding;
                    const shopOwes = c.changeOwed ?? 0;
                    const lc = loyaltyById.get(c.id);
                    const pts = c.pointsBalance ?? lc?.pointsBalance ?? 0;
                    const highlighted =
                      q.trim().length > 0 && idx === Math.min(activeIdx, list.length - 1);
                    return (
                      <li key={c.id}>
                        <button
                          onClick={() => setOpenId(c.id)}
                          className={cn(
                            "flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-secondary/60",
                            highlighted && "bg-secondary/70 ring-1 ring-inset ring-primary/30",
                          )}
                        >
                          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">
                            {c.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="truncate font-medium">
                                <HighlightText text={c.name} query={q} />
                              </p>
                              {c.customerCode && (
                                <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                                  <HighlightText text={c.customerCode} query={q} />
                                </span>
                              )}
                              {isBusiness && lc?.segment && (
                                <span className="hidden sm:inline-block rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                  {lc.segment}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              <HighlightText text={c.phone ?? "No phone"} query={q} />
                              {c.salesCount > 0 &&
                                ` · ${c.salesCount} sale${c.salesCount > 1 ? "s" : ""}`}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                            {isBusiness && (
                              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-bold text-purple-900 tabular">
                                {pts} pts
                              </span>
                            )}
                            {due > 0 && (
                              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-800 tabular">
                                Owes {m(due)}
                              </span>
                            )}
                            {shopOwes > 0 && (
                              <span className="rounded-full bg-purple-50 border border-purple-200 px-2.5 py-0.5 text-xs font-semibold text-[#6302D1] tabular">
                                Shop owes {m(shopOwes)}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {filtered.hasNextPage && (
                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={filtered.isFetchingNextPage}
                    onClick={() => void filtered.fetchNextPage()}
                  >
                    {filtered.isFetchingNextPage && <Loader2 className="animate-spin" />}
                    Load more
                  </Button>
                )}
              </>
            )}
          </div>
        )}

        {/* VIEW 2: BUSINESS LOYALTY INSIGHTS */}
        {isBusiness && view === "insights" && (
          <LoyaltyInsights
            customers={loyaltyCustomersQ.data ?? []}
            pointValue={settingsQ.data?.pointValueAmount ?? 1}
            m={m}
            onSelectCustomer={(id) => setOpenId(id)}
          />
        )}
      </div>

      {/* ADD / EDIT CUSTOMER SHEET */}
      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{form.id ? "Edit customer" : "Add customer"}</SheetTitle>
          </SheetHeader>
          <form className="space-y-4 py-4" onSubmit={save}>
            <Field label="Name" error={errors.name}>
              <Input
                autoFocus
                value={form.name}
                maxLength={80}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Customer name"
              />
            </Field>
            <Field
              label="Phone"
              error={errors.phone}
              hint="Optional — used for checkout lookup & WhatsApp receipts"
            >
              <Input
                inputMode="tel"
                value={form.phone}
                maxLength={20}
                onChange={(e) => {
                  setForm({ ...form, phone: e.target.value });
                  setErrors({});
                }}
                placeholder="98470 12345"
              />
            </Field>
            <Field
              label="Customer code"
              hint="Optional short code for fast POS lookup (e.g. C-101)"
            >
              <Input
                value={form.customerCode}
                maxLength={24}
                onChange={(e) => setForm({ ...form, customerCode: e.target.value })}
                placeholder="C-101"
              />
            </Field>
            <Field label="Notes" hint="Optional">
              <Input
                value={form.notes}
                maxLength={500}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="e.g. Prefers UPI"
              />
            </Field>
            <Button
              type="submit"
              size="xl"
              className="w-full"
              disabled={!form.name.trim() || saving}
            >
              {saving && <Loader2 className="animate-spin" />}
              {form.id ? "Save changes" : "Add customer"}
            </Button>
          </form>
        </SheetContent>
      </Sheet>

      {/* CUSTOMER PROFILE SHEET (Two-Way Balances + Full Business Loyalty Ledger) */}
      <Sheet open={!!openId && !adding} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <span>{open?.name}</span>
              {isBusiness && openId && loyaltyById.get(openId)?.segment && (
                <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-semibold text-purple-900">
                  {loyaltyById.get(openId)!.segment}
                </span>
              )}
            </SheetTitle>
          </SheetHeader>

          {!open && detail.isLoading && (
            <div className="flex justify-center py-16">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {!open && detail.error && (
            <p className="py-4 text-sm text-destructive">{errorMessage(detail.error)}</p>
          )}

          {open && (
            <div className="space-y-5 py-4">
              <p className="text-sm text-muted-foreground">
                {open.phone ?? "No phone"}
                {open.customerCode && ` · Code: ${open.customerCode}`}
                {open.notes && ` · ${open.notes}`} ·{" "}
                <button
                  type="button"
                  onClick={startEdit}
                  className="font-medium text-foreground hover:underline"
                >
                  Edit
                </button>
              </p>

              {/* TWO-WAY BALANCES — NEVER MERGED */}
              <div className="grid grid-cols-2 gap-3">
                <div
                  className={cn(
                    "rounded-2xl border p-4",
                    open.outstanding > 0
                      ? "border-rose-200 bg-rose-50/70"
                      : "border-border bg-secondary/50",
                  )}
                >
                  <p className="text-xs font-medium text-muted-foreground">Customer owes shop</p>
                  <p
                    className={cn(
                      "mt-1 text-xl font-bold tabular",
                      open.outstanding > 0 ? "text-rose-700" : "text-foreground",
                    )}
                  >
                    {m(open.outstanding)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Unpaid sales / credit</p>
                </div>

                <div
                  className={cn(
                    "rounded-2xl border p-4",
                    (open.changeOwed ?? 0) > 0
                      ? "border-purple-200 bg-purple-50/70"
                      : "border-border bg-secondary/50",
                  )}
                >
                  <p className="text-xs font-medium text-muted-foreground">Shop owes customer</p>
                  <p
                    className={cn(
                      "mt-1 text-xl font-bold tabular",
                      (open.changeOwed ?? 0) > 0 ? "text-[#6302D1]" : "text-foreground",
                    )}
                  >
                    {m(open.changeOwed ?? 0)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Unhanded change / credit
                  </p>
                </div>
              </div>

              {/* SETTLEMENT ACTIONS FOR EITHER DIRECTION */}
              {isProOrAbove && open.outstanding > 0 && (
                <RecordPayment
                  due={open.outstanding}
                  defaultMethod={shop?.defaultPayment ?? "cash"}
                  onSubmit={async (amount, method) => {
                    await paymentService.recordForCustomer({ customerId: open.id, amount, method });
                    await invalidateAfterSale(qc);
                    toast.success(`${m(amount)} recorded from ${open.name}`);
                  }}
                />
              )}

              {isProOrAbove && (open.changeOwed ?? 0) > 0 && (
                <SettleShopObligation
                  owed={open.changeOwed ?? 0}
                  defaultMethod={shop?.defaultPayment ?? "cash"}
                  m={m}
                  onSubmit={async (amount, method, note) => {
                    await paymentService.settleObligation({
                      customerId: open.id,
                      amount,
                      method,
                      ...(note ? { note } : {}),
                    });
                    await invalidateAfterSale(qc);
                    toast.success(`Handed over ${m(amount)} to ${open.name}`);
                  }}
                />
              )}

              {/* ACCOUNT ACTIVITY FEED */}
              {accountActivity.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium">Account activity</p>
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {accountActivity.slice(0, 10).map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-foreground">{item.label}</p>
                          <p className="text-muted-foreground">
                            {new Date(item.date).toLocaleDateString("en-IN", {
                              dateStyle: "medium",
                            })}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 font-semibold tabular",
                            item.tone === "due"
                              ? "text-rose-700"
                              : item.tone === "shop_owes"
                                ? "text-[#6302D1]"
                                : "text-muted-foreground",
                          )}
                        >
                          {item.amount}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* BUSINESS LOYALTY DASHBOARD */}
              {isBusiness ? (
                <CustomerLoyaltyPanel
                  customerId={open.id}
                  pointsBalance={open.pointsBalance ?? 0}
                  totalSpent={open.totalSpent}
                  salesCount={open.salesCount}
                  pointValue={settingsQ.data?.pointValueAmount ?? 1}
                  minRedeem={settingsQ.data?.minRedeemPoints ?? 10}
                  offers={(offersQ.data ?? []).filter(
                    (o) => o.isActive && o.offerType === "loyalty_reward",
                  )}
                  transactions={openLoyaltyDetailQ.data?.transactions ?? []}
                  frequentProducts={openLoyaltyDetailQ.data?.frequentProducts ?? []}
                  m={m}
                  onUpdated={() => {
                    void invalidateCustomers(qc);
                    void openLoyaltyDetailQ.refetch();
                  }}
                />
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-secondary p-4">
                    <p className="text-xs text-muted-foreground">Lifetime purchases</p>
                    <p className="text-lg font-semibold tabular">{m(open.totalSpent)}</p>
                  </div>
                  <div className="rounded-xl bg-secondary p-4">
                    <p className="text-xs text-muted-foreground">Orders</p>
                    <p className="text-lg font-semibold tabular">{open.salesCount}</p>
                  </div>
                </div>
              )}

              {/* PURCHASE HISTORY */}
              <div>
                <p className="mb-2 text-sm font-medium">Purchase history</p>
                {history.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No purchases yet.</p>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {history.map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between px-4 py-3 text-sm"
                      >
                        <span>
                          <span className="font-medium">#{s.number}</span>
                          <span className="block text-xs text-muted-foreground">
                            {new Date(s.date).toLocaleDateString("en-IN", { dateStyle: "medium" })}{" "}
                            · {paymentLabel[s.payment]}
                            {s.status !== "completed"
                              ? ` · ${statusLabel(s.status)}`
                              : s.outstandingAmount > 0
                                ? ` · ${m(s.outstandingAmount)} due`
                                : ""}
                          </span>
                        </span>
                        <span className="font-semibold tabular">{m(s.total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {payments.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium">Payment history</p>
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {payments.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-center justify-between px-4 py-3 text-sm"
                      >
                        <span>
                          <span className="font-medium">
                            {p.kind === "refund" ? "Refund" : recordedMethodLabel[p.method]}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {new Date(p.date).toLocaleDateString("en-IN", { dateStyle: "medium" })}{" "}
                            · Sale #{p.saleNumber}
                          </span>
                        </span>
                        <span className="font-semibold tabular">
                          {p.kind === "refund" ? "−" : ""}
                          {m(p.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

// ---------------------------------------------------------------------------
// Settle "Shop owes customer" form
// ---------------------------------------------------------------------------
function SettleShopObligation({
  owed,
  defaultMethod,
  m,
  onSubmit,
}: {
  owed: number;
  defaultMethod: CollectMethod;
  m: (n: number) => string;
  onSubmit: (amount: number, method: CollectMethod, note?: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<CollectMethod>(defaultMethod);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const value = parseAmount(amount);
  const invalid = !value || value <= 0 || value > owed;

  if (!open) {
    return (
      <Button
        variant="outline"
        className="w-full border-purple-200 text-[#6302D1] hover:bg-purple-50"
        onClick={() => {
          setAmount(String(owed));
          setOpen(true);
        }}
      >
        <Wallet className="size-4" />
        Hand over owed change ({m(owed)})
      </Button>
    );
  }

  return (
    <form
      className="space-y-2.5 rounded-xl border border-purple-200 bg-purple-50/40 p-3.5 animate-rise"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid || busy) return;
        setBusy(true);
        try {
          await onSubmit(value!, method, note.trim() || undefined);
          setOpen(false);
          setNote("");
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm font-medium text-purple-950">
        Hand over to customer{" "}
        <span className="font-normal text-muted-foreground">· {m(owed)} owed</span>
      </p>
      <Input
        autoFocus
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(amountChars(e.target.value))}
        placeholder={String(owed)}
        className="bg-white"
      />
      <Input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Note (optional, e.g. Change returned)"
        maxLength={200}
        className="bg-white"
      />
      <div className="flex flex-wrap gap-2">
        {(["cash", "upi", "card"] as const).map((p) => (
          <button
            type="button"
            key={p}
            onClick={() => setMethod(p)}
            className={cn(
              "press h-8 rounded-full border px-3 text-xs font-medium",
              method === p
                ? "border-[#6302D1] bg-[#6302D1] text-white"
                : "border-border bg-white text-muted-foreground",
            )}
          >
            {paymentLabel[p]}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" className="flex-1" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" className="flex-1" disabled={invalid || busy}>
          {busy && <Loader2 className="animate-spin" />}
          Confirm handover
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Business Customer Loyalty Dashboard (Profile Sheet Section)
// ---------------------------------------------------------------------------
function CustomerLoyaltyPanel({
  customerId,
  pointsBalance,
  totalSpent,
  salesCount,
  pointValue,
  minRedeem,
  offers,
  transactions,
  frequentProducts,
  m,
  onUpdated,
}: {
  customerId: string;
  pointsBalance: number;
  totalSpent: number;
  salesCount: number;
  pointValue: number;
  minRedeem: number;
  offers: { id: string; name: string; pointsCost?: number | undefined; discountValue: number }[];
  transactions: {
    id: string;
    kind: string;
    points: number;
    description: string;
    createdAt: string;
  }[];
  frequentProducts: { name: string; qty: number; total: number }[];
  m: (n: number) => string;
  onUpdated: () => void;
}) {
  const [mode, setMode] = useState<null | "redeem" | "adjust">(null);
  const [redeemPts, setRedeemPts] = useState(String(minRedeem));
  const [redeemNote, setRedeemNote] = useState("");
  const [adjustDelta, setAdjustDelta] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [busy, setBusy] = useState(false);

  const handleRedeem = async (pts: number, note?: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await businessService.redeemPoints({ customerId, points: pts, note });
      toast.success(`Redeemed ${pts} pts (worth ${m(res.discountValue)})`);
      setMode(null);
      setRedeemNote("");
      onUpdated();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const delta = parseInt(adjustDelta, 10);
    if (!Number.isInteger(delta) || delta === 0 || !adjustReason.trim() || busy) return;
    setBusy(true);
    try {
      await businessService.adjustPoints({
        customerId,
        pointsDelta: delta,
        reason: adjustReason.trim(),
      });
      toast.success(`Points adjusted (${delta > 0 ? `+${delta}` : delta} pts)`);
      setAdjustDelta("");
      setAdjustReason("");
      setMode(null);
      onUpdated();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4 space-y-4">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#6302D1]">
          <Award className="size-4" />
          Loyalty Program
        </span>
        <span className="text-xs text-muted-foreground">1 pt = {m(pointValue)}</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-white border border-purple-100 p-3">
          <p className="text-xs text-muted-foreground">Points balance</p>
          <p className="text-xl font-bold text-[#6302D1] tabular">
            {pointsBalance.toLocaleString()} pts
          </p>
          <p className="text-[11px] text-muted-foreground">Worth {m(pointsBalance * pointValue)}</p>
        </div>
        <div className="rounded-xl bg-white border border-purple-100 p-3">
          <p className="text-xs text-muted-foreground">Lifetime purchases</p>
          <p className="text-xl font-bold tabular">{m(totalSpent)}</p>
          <p className="text-[11px] text-muted-foreground">{salesCount} completed orders</p>
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant={mode === "redeem" ? "default" : "outline"}
          className="flex-1 bg-white text-foreground hover:bg-purple-50"
          onClick={() => setMode(mode === "redeem" ? null : "redeem")}
        >
          <Gift className="size-3.5" />
          Redeem reward
        </Button>
        <Button
          type="button"
          size="sm"
          variant={mode === "adjust" ? "default" : "outline"}
          className="flex-1 bg-white text-foreground hover:bg-purple-50"
          onClick={() => setMode(mode === "adjust" ? null : "adjust")}
        >
          <SlidersHorizontal className="size-3.5" />
          Adjust points
        </Button>
      </div>

      {mode === "redeem" && (
        <div className="rounded-xl bg-white border border-purple-200 p-3 space-y-2.5 animate-rise">
          {offers.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">Eligible rewards</p>
              <div className="flex flex-wrap gap-1.5">
                {offers.map((o) => (
                  <Button
                    key={o.id}
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || pointsBalance < (o.pointsCost ?? 0)}
                    onClick={() =>
                      void handleRedeem(o.pointsCost ?? minRedeem, `Reward: ${o.name}`)
                    }
                    className="h-7 text-xs"
                  >
                    {o.name} ({o.pointsCost} pts)
                  </Button>
                ))}
              </div>
            </div>
          )}
          <div className="flex gap-2">
            <Input
              type="number"
              min={minRedeem}
              value={redeemPts}
              onChange={(e) => setRedeemPts(e.target.value)}
              placeholder={`Min ${minRedeem} pts`}
            />
            <Button
              type="button"
              disabled={busy || Number(redeemPts) < minRedeem || Number(redeemPts) > pointsBalance}
              onClick={() => void handleRedeem(Number(redeemPts), redeemNote.trim() || undefined)}
            >
              Redeem
            </Button>
          </div>
          <Input
            value={redeemNote}
            onChange={(e) => setRedeemNote(e.target.value)}
            placeholder="Reward note (optional)"
            maxLength={200}
          />
        </div>
      )}

      {mode === "adjust" && (
        <form
          onSubmit={handleAdjust}
          className="rounded-xl bg-white border border-purple-200 p-3 space-y-2.5 animate-rise"
        >
          <p className="text-xs font-semibold">Manual points adjustment (logged in audit ledger)</p>
          <Input
            type="number"
            value={adjustDelta}
            onChange={(e) => setAdjustDelta(e.target.value)}
            placeholder="Points change (e.g. +50 or -20)"
          />
          <Input
            value={adjustReason}
            onChange={(e) => setAdjustReason(e.target.value)}
            placeholder="Reason * (required, e.g. Birthday bonus)"
            maxLength={200}
          />
          <Button
            type="submit"
            size="sm"
            className="w-full"
            disabled={
              busy || !adjustDelta || Number(adjustDelta) === 0 || adjustReason.trim().length < 2
            }
          >
            Save points adjustment
          </Button>
        </form>
      )}

      {frequentProducts.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Frequently bought
          </p>
          <div className="space-y-1 text-xs">
            {frequentProducts.map((fp) => (
              <div key={fp.name} className="flex justify-between">
                <span className="truncate">{fp.name}</span>
                <span className="text-muted-foreground tabular">
                  {fp.qty}× · {m(fp.total)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Loyalty ledger
        </p>
        {transactions.length === 0 ? (
          <p className="text-xs text-muted-foreground">No loyalty activity yet.</p>
        ) : (
          <ul className="max-h-52 space-y-1.5 overflow-y-auto pr-1 text-xs">
            {transactions.map((tx) => (
              <li
                key={tx.id}
                className="flex items-start justify-between gap-2 rounded-lg bg-white px-2.5 py-2 border border-purple-100"
              >
                <div className="min-w-0">
                  <p className="font-medium text-foreground truncate">{tx.description}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(tx.createdAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 font-bold tabular",
                    tx.points >= 0 ? "text-[#6302D1]" : "text-rose-600",
                  )}
                >
                  {tx.points >= 0 ? `+${tx.points}` : tx.points} pts
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Business Loyalty Insights Tab inside Customers
// ---------------------------------------------------------------------------
function LoyaltyInsights({
  customers,
  pointValue,
  m,
  onSelectCustomer,
}: {
  customers: {
    id: string;
    name: string;
    phone?: string | undefined;
    pointsBalance: number;
    lifetimeEarned: number;
    lifetimeRedeemed: number;
    totalSpent: number;
    purchasesCount: number;
    segment: CustomerSegment;
  }[];
  pointValue: number;
  m: (n: number) => string;
  onSelectCustomer: (id: string) => void;
}) {
  const totalBalance = customers.reduce((a, c) => a + c.pointsBalance, 0);
  const totalEarned = customers.reduce((a, c) => a + c.lifetimeEarned, 0);
  const totalRedeemed = customers.reduce((a, c) => a + c.lifetimeRedeemed, 0);
  const topCustomers = [...customers].sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 8);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Active points</p>
          <p className="mt-1 text-2xl font-bold text-[#6302D1] tabular">
            {totalBalance.toLocaleString()}
          </p>
          <p className="text-[11px] text-muted-foreground">Worth {m(totalBalance * pointValue)}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Total issued</p>
          <p className="mt-1 text-2xl font-bold tabular">{totalEarned.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Total redeemed</p>
          <p className="mt-1 text-2xl font-bold tabular">{totalRedeemed.toLocaleString()}</p>
        </div>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">Members w/ points</p>
          <p className="mt-1 text-2xl font-bold tabular">
            {customers.filter((c) => c.pointsBalance > 0).length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {SEGMENTS.map((seg) => (
          <div key={seg} className="rounded-2xl border border-border bg-secondary/40 p-3.5">
            <p className="text-xs font-medium text-muted-foreground">{seg}</p>
            <p className="mt-0.5 text-xl font-bold tabular">
              {customers.filter((c) => c.segment === seg).length}
            </p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-border bg-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-border font-semibold text-sm flex items-center gap-2">
          <HandCoins className="size-4 text-[#6302D1]" />
          Top Customers
        </div>
        <div className="divide-y divide-border">
          {topCustomers.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onSelectCustomer(c.id)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm hover:bg-secondary/50"
            >
              <div>
                <p className="font-medium">
                  {c.name}{" "}
                  <span className="ml-1.5 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    {c.segment}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {c.purchasesCount} orders · {m(c.totalSpent)}
                </p>
              </div>
              <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-bold text-purple-900 tabular">
                {c.pointsBalance} pts
              </span>
            </button>
          ))}
          {topCustomers.length === 0 && (
            <p className="p-6 text-center text-xs text-muted-foreground">
              No customer purchases yet.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

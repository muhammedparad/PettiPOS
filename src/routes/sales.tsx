import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Receipt, RotateCcw, Search, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/sello/AppShell";
import { ReceiptActions, ReceiptCard } from "@/components/sello/Receipt";
import { RecordPayment } from "@/components/sello/RecordPayment";
import { HighlightText } from "@/components/sello/SmartSearch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { PaymentMethod } from "@/lib/domain/types";
import { errorMessage } from "@/lib/errors";
import {
  invalidateAfterSale,
  qk,
  useMoney,
  useSale,
  useSales,
  useSession,
} from "@/lib/hooks/queries";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { paymentLabel, statusLabel } from "@/lib/receipt/document";
import { paymentService, salesService } from "@/lib/services";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sales")({
  head: () => ({
    meta: [
      { title: "Sales — PettiPOS" },
      { name: "description", content: "Every sale, receipt and refund in one place." },
      { property: "og:title", content: "Sales — PettiPOS" },
      { property: "og:description", content: "Every sale, receipt and refund in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AppShell>
      <Sales />
    </AppShell>
  ),
});

function Sales() {
  const { shop } = useSession();
  const m = useMoney();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [range, setRange] = useState<"today" | "week" | "all">("all");
  const [pay, setPay] = useState<PaymentMethod | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [refund, setRefund] = useState<string | null>(null);
  const [refunding, setRefunding] = useState(false);
  const debouncedQ = useDebounced(q.trim(), 250);
  const allSales = useSales({ search: "", range: "all", payment: "all" });
  const filtered = useSales({ search: debouncedQ, range, payment: pay });
  const totalSales = allSales.data?.pages[0]?.total ?? 0;
  const list = filtered.data?.pages.flatMap((p) => p.items) ?? [];
  const saleQ = useSale(openId);
  const open = openId ? saleQ.data : undefined;

  const chip = (on: boolean) =>
    cn(
      "press h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium",
      on
        ? "border-foreground bg-foreground text-background"
        : "border-border bg-surface text-muted-foreground hover:text-foreground",
    );

  const confirmRefund = async () => {
    if (!open || !refund?.trim() || refunding) return;
    setRefunding(true);
    try {
      const updated = await salesService.refund({
        saleId: open.id,
        reason: refund.trim(),
        restock: !!shop?.trackStock,
      });
      qc.setQueryData(qk.sale(open.id), updated);
      await invalidateAfterSale(qc);
      setRefund(null);
      toast.success(`Sale #${open.number} ${updated.status === "voided" ? "voided" : "refunded"}`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setRefunding(false);
    }
  };

  return (
    <>
      <PageHeader title="Sales" subtitle={`${totalSales} sales`} />
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 md:p-8">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-10 pr-9"
            placeholder="Search by sale number or customer"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && q) setQ("");
            }}
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              className="absolute right-2.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-secondary"
              aria-label="Clear search"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {(["all", "today", "week"] as const).map((r) => (
            <button key={r} className={chip(range === r)} onClick={() => setRange(r)}>
              {r === "all" ? "All time" : r === "today" ? "Today" : "Last 7 days"}
            </button>
          ))}
          <span className="mx-1 w-px shrink-0 bg-border" />
          {(["all", "cash", "upi", "card", "credit"] as const).map((p) => (
            <button key={p} className={chip(pay === p)} onClick={() => setPay(p)}>
              {p === "all" ? "Any payment" : paymentLabel[p]}
            </button>
          ))}
        </div>
        {allSales.isLoading || (filtered.isLoading && !filtered.data) ? (
          <ul
            className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface"
            aria-busy="true"
            aria-label="Loading sales"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-4 w-16" />
              </li>
            ))}
          </ul>
        ) : filtered.error && !list.length ? (
          <EmptyState
            icon={Receipt}
            title="Couldn't load sales"
            text={errorMessage(filtered.error)}
            action={
              <Button variant="outline" onClick={() => filtered.refetch()}>
                Try again
              </Button>
            }
          />
        ) : totalSales === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No sales yet"
            text="Your sales activity will appear here."
            action={
              <Button asChild>
                <Link to="/sell">Start your first sale</Link>
              </Button>
            }
          />
        ) : list.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No matching sales"
            text="Try changing the search or filters."
          />
        ) : (
          <>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {list.map((s) => (
                <li key={s.id}>
                  <button
                    onClick={() => setOpenId(s.id)}
                    className="flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-secondary/60 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        #<HighlightText text={String(s.number)} query={q} />{" "}
                        <span className="font-normal text-muted-foreground">
                          · <HighlightText text={s.customerName ?? "Walk-in"} query={q} />
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(s.date).toLocaleString("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}{" "}
                        · {paymentLabel[s.payment]}
                        {s.status === "completed" && s.outstandingAmount > 0
                          ? ` · ${m(s.outstandingAmount)} due`
                          : ""}
                      </p>
                    </div>
                    {s.status !== "completed" && (
                      <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive">
                        {statusLabel(s.status)}
                      </span>
                    )}
                    <span
                      className={cn(
                        "w-24 text-right font-semibold tabular",
                        s.status !== "completed" && "text-muted-foreground line-through",
                      )}
                    >
                      {m(s.total)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {filtered.hasNextPage && (
              <Button
                variant="outline"
                className="w-full"
                disabled={filtered.isFetchingNextPage}
                onClick={() => void filtered.fetchNextPage()}
              >
                {filtered.isFetchingNextPage && <Loader2 className="animate-spin" />}Load more
              </Button>
            )}
          </>
        )}
      </div>
      <Sheet
        open={!!openId}
        onOpenChange={(o) => {
          if (!o) {
            setOpenId(null);
            setRefund(null);
          }
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Sale #{open?.number}</SheetTitle>
          </SheetHeader>
          {!open && saleQ.isLoading && (
            <div className="flex justify-center py-16">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          )}
          {!open && saleQ.error && (
            <p className="py-4 text-sm text-destructive">{errorMessage(saleQ.error)}</p>
          )}
          {open && (
            <div className="space-y-4 py-4">
              <ReceiptCard sale={open} />
              {open.note && (
                <p className="rounded-xl bg-secondary p-3 text-sm">
                  <span className="text-muted-foreground">Note · </span>
                  {open.note}
                </p>
              )}
              {open.status !== "completed" ? (
                <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                  {statusLabel(open.status)} · {open.refundReason}
                </p>
              ) : (
                <>
                  <ReceiptActions sale={open} />
                  {open.outstandingAmount > 0 && (
                    <RecordPayment
                      due={open.outstandingAmount}
                      defaultMethod={shop?.defaultPayment ?? "cash"}
                      onSubmit={async (amount, method) => {
                        const updated = await paymentService.recordForSale({
                          saleId: open.id,
                          amount,
                          method,
                        });
                        qc.setQueryData(qk.sale(open.id), updated);
                        await invalidateAfterSale(qc);
                        toast.success(`${m(amount)} recorded for sale #${open.number}`);
                      }}
                    />
                  )}
                  {refund === null ? (
                    <Button
                      variant="outline"
                      className="w-full text-destructive hover:text-destructive"
                      onClick={() => setRefund("")}
                    >
                      <RotateCcw />
                      Refund sale
                    </Button>
                  ) : (
                    <form
                      className="space-y-2 rounded-xl border border-destructive/30 p-3 animate-rise"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void confirmRefund();
                      }}
                    >
                      <p className="text-sm font-medium">Why is this sale being refunded?</p>
                      <div className="flex flex-wrap gap-2">
                        {["Customer returned items", "Wrong item billed", "Duplicate sale"].map(
                          (r) => (
                            <button
                              type="button"
                              key={r}
                              onClick={() => setRefund(r)}
                              className={chip(refund === r)}
                            >
                              {r}
                            </button>
                          ),
                        )}
                      </div>
                      <Input
                        placeholder="Or type a reason"
                        value={refund}
                        maxLength={200}
                        onChange={(e) => setRefund(e.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        The sale stays in your history, marked as{" "}
                        {open.paidAmount > 0 ? "refunded" : "voided"}.
                        {open.paidAmount > 0 &&
                          ` ${m(open.paidAmount - open.refundedAmount)} is recorded as returned.`}
                        {shop?.trackStock && " Items go back into stock."}
                      </p>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          className="flex-1"
                          onClick={() => setRefund(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          variant="destructive"
                          className="flex-1"
                          disabled={!refund.trim() || refunding}
                        >
                          {refunding && <Loader2 className="animate-spin" />}Confirm refund
                        </Button>
                      </div>
                    </form>
                  )}
                </>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

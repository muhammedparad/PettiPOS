import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Award, Banknote, CreditCard, HandCoins, Loader2, Minus, Phone, Plus, ShoppingBag, Smartphone, Sparkles, StickyNote, Trash2, UserPlus, UserRound, X } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PaymentMethod, Sale } from "@/lib/domain/types";
import { AppError, errorCode, errorMessage } from "@/lib/errors";
import { invalidateAfterSale, invalidateCatalog, invalidateCustomers, useCustomers, useEntitlements, useMoney, useSession } from "@/lib/hooks/queries";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { amountChars, formatQty, lineTotal, parseAmount } from "@/lib/money";
import { paymentLabel } from "@/lib/receipt/document";
import { businessService, checkoutService, customerService, type CheckoutInput } from "@/lib/services";
import { useCart } from "@/lib/state/cart";
import { useOffline } from "@/lib/state/offline";
import { cn } from "@/lib/utils";

const payIcons = { cash: Banknote, upi: Smartphone, card: CreditCard, credit: HandCoins } as const;

export function CartPanel({ onClose, onComplete }: { onClose?: () => void; onComplete: (s: Sale) => void }) {
  const { shop } = useSession();
  const entitlements = useEntitlements();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const offline = useOffline();
  const { lines: cart, discount, setQty, clearCart, setDiscount, customer, setCustomer: setCartCustomer, note, setNote, totals: t, transactionId } = useCart();
  const m = useMoney();
  const [step, setStep] = useState<"cart" | "loyalty" | "checkout">("cart");
  const [loyaltyPhone, setLoyaltyPhone] = useState("");
  const [loyaltyBusy, setLoyaltyBusy] = useState(false);
  const [loyaltyNotFound, setLoyaltyNotFound] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [section, setSection] = useState<null | "discount" | "customer" | "note">(null);
  const [newCust, setNewCust] = useState<null | { name: string; phone: string }>(null);
  const [custQuery, setCustQuery] = useState("");
  const [savingCust, setSavingCust] = useState(false);
  const [pay, setPay] = useState<PaymentMethod>(shop?.defaultPayment ?? "cash");
  const [received, setReceived] = useState("");
  const [processing, setProcessing] = useState(false);
  const inFlight = useRef(false);
  const debouncedCust = useDebounced(custQuery.trim(), 200);
  const customersQ = useCustomers(debouncedCust);
  const offersQ = useQuery({
    queryKey: ["business", "offers", "checkout"],
    queryFn: () => businessService.offers(),
    enabled: entitlements.promotions,
    staleTime: 60_000,
  });
  const activeOffers = (offersQ.data ?? []).filter((o) => o.isActive);
  const cartCustomerId = customer?.id;
  const unavailable = cart.filter((l) => l.unavailable);

  /** Sale shown on the success screen when it was saved offline (synced later). */
  const offlinePreview = (payload: CheckoutInput): Sale => ({
    id: payload.localTransactionId,
    date: new Date().toISOString(),
    lines: cart.filter((l) => !l.unavailable).map((l) => ({ id: l.key, productId: l.productId, variantId: l.variantId, name: l.name, variantLabel: l.variantLabel, price: l.price, qty: l.qty, rowTotal: lineTotal(l.price, l.qty) })),
    subtotal: t.subtotal,
    discount: t.discount,
    total: t.total,
    payment: pay,
    paidAmount: pay === "credit" ? 0 : t.total,
    refundedAmount: 0,
    outstandingAmount: pay === "credit" ? t.total : 0,
    paymentStatus: pay === "credit" && t.total > 0 ? "unpaid" : "paid",
    status: "completed",
    note: note || undefined,
    customerId: customer?.id,
    customer,
    payments: [],
    pendingSync: true,
  });

  const finish = (sale: Sale) => {
    clearCart();
    setReceived("");
    setLoyaltyPhone("");
    setLoyaltyNotFound(false);
    setStep("cart");
    void invalidateAfterSale(qc);
    onComplete(sale);
  };

  const lookupLoyaltyByPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = loyaltyPhone.trim();
    if (!raw || loyaltyBusy) return;
    setLoyaltyBusy(true);
    setLoyaltyNotFound(false);
    try {
      const res = await customerService.list({ search: raw, limit: 10 });
      const digits = raw.replace(/\D/g, "");
      const match = res.items.find((c) => {
        const cDigits = (c.phone ?? "").replace(/\D/g, "");
        return cDigits === digits || (digits.length >= 6 && cDigits.endsWith(digits));
      }) ?? res.items[0];
      if (match) {
        setCartCustomer({ id: match.id, name: match.name, phone: match.phone });
        toast.success(`Linked ${match.name}`);
        setLoyaltyPhone("");
        setStep("checkout");
      } else {
        setLoyaltyNotFound(true);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoyaltyBusy(false);
    }
  };

  const createQuickLoyaltyCustomer = async () => {
    const raw = loyaltyPhone.trim();
    if (!raw || loyaltyBusy) return;
    setLoyaltyBusy(true);
    try {
      const c = await customerService.create({ name: raw, phone: raw });
      setCartCustomer({ id: c.id, name: c.name, phone: c.phone });
      void invalidateCustomers(qc);
      toast.success(`Created & linked ${c.name}`);
      setLoyaltyPhone("");
      setLoyaltyNotFound(false);
      setStep("checkout");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoyaltyBusy(false);
    }
  };

  const complete = async () => {
    // Double-tap guard; the server also deduplicates by transaction id.
    if (inFlight.current) return;
    inFlight.current = true;
    setProcessing(true);
    const payload: CheckoutInput = {
      items: cart.filter((l) => !l.unavailable).map((l) => ({ productId: l.productId, ...(l.variantId ? { variantId: l.variantId } : {}), quantity: l.qty })),
      discount: t.discount,
      paymentMethod: pay,
      ...(customer ? { customerId: customer.id } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      localTransactionId: transactionId,
      expectedTotal: t.total,
    };
    try {
      if (!offline.online && entitlements.storageMode !== "local") throw new AppError("NETWORK");
      finish(await checkoutService.checkout(payload));
    } catch (e) {
      const code = errorCode(e);
      if (code === "NETWORK") {
        try {
          const preview = offlinePreview(payload);
          await offline.enqueue(payload, preview);
          toast("Saved offline. It will sync when you're back online.");
          finish(preview);
        } catch {
          toast.error("You're offline and this sale couldn't be saved on this device. Please try again.");
        }
      } else if (code === "PRICE_CHANGED" || code === "INSUFFICIENT_STOCK" || code === "PRODUCT_UNAVAILABLE" || code === "VARIANT_REQUIRED") {
        void invalidateCatalog(qc);
        setStep("cart");
        toast.error(errorMessage(e));
      } else if (code === "CUSTOMER_NOT_FOUND") {
        setCartCustomer(undefined);
        setStep("cart");
        toast.error(errorMessage(e));
      } else toast.error(errorMessage(e));
    } finally {
      inFlight.current = false;
      setProcessing(false);
    }
  };

  const addNewCustomer = async (form: { name: string; phone: string }) => {
    if (savingCust) return;
    setSavingCust(true);
    try {
      const c = await customerService.create({ name: form.name.trim(), ...(form.phone.trim() ? { phone: form.phone.trim() } : {}) });
      setCartCustomer({ id: c.id, name: c.name, phone: c.phone });
      void invalidateCustomers(qc);
      setNewCust(null);
      setSection(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingCust(false);
    }
  };

  const header = (title: string, back?: () => void) => (
    <div className="flex h-16 shrink-0 items-center gap-2 border-b border-border px-4">
      {back ? <Button variant="ghost" size="icon" onClick={back} aria-label="Back"><ArrowLeft /></Button>
        : onClose && <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close cart"><X /></Button>}
      <h2 className="flex-1 text-base font-semibold">{title}</h2>
      {!back && cart.length > 0 && (confirmClear ? (
        <div className="flex items-center gap-1 animate-rise">
          <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>Keep</Button>
          <Button size="sm" variant="destructive" onClick={() => { clearCart(); setConfirmClear(false); }}>Clear all</Button>
        </div>
      ) : <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setConfirmClear(true)}>Clear</Button>)}
    </div>
  );

  if (step === "loyalty") {
    return (
      <div className="flex h-full flex-col">
        {header("Points Account", () => { setLoyaltyNotFound(false); setStep("cart"); })}
        <div className="flex flex-1 flex-col justify-center space-y-5 p-6 animate-rise">
          <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-accent text-accent-foreground">
            <Award className="size-6" />
          </div>
          <div className="text-center space-y-1">
            <h3 className="text-base font-semibold">Does the customer have an active points account?</h3>
            <p className="text-xs text-muted-foreground">Enter their phone number to link points, or skip straight to payment.</p>
          </div>
          <form onSubmit={lookupLoyaltyByPhone} className="space-y-3">
            <div className="relative flex items-center">
              <Phone className="absolute left-3.5 size-4 text-muted-foreground pointer-events-none" />
              <Input
                autoFocus
                inputMode="tel"
                value={loyaltyPhone}
                onChange={(e) => { setLoyaltyPhone(e.target.value); setLoyaltyNotFound(false); }}
                placeholder="Enter customer phone number"
                className="pl-10 h-12"
              />
            </div>
            <Button type="submit" size="xl" className="w-full" disabled={!loyaltyPhone.trim() || loyaltyBusy}>
              {loyaltyBusy && <Loader2 className="animate-spin" />}
              Find & Continue
            </Button>
          </form>
          {loyaltyNotFound && (
            <div className="rounded-xl border border-border bg-secondary/60 p-3 text-center space-y-2 animate-rise">
              <p className="text-xs text-muted-foreground">No points account found for <strong>{loyaltyPhone}</strong>.</p>
              <Button type="button" variant="outline" size="sm" className="w-full" disabled={loyaltyBusy} onClick={() => void createQuickLoyaltyCustomer()}>
                <UserPlus className="size-4" />
                Create Account & Continue
              </Button>
            </div>
          )}
        </div>
        <div className="border-t border-border p-4">
          <Button type="button" variant="ghost" size="xl" className="w-full" onClick={() => { setLoyaltyNotFound(false); setStep("checkout"); }}>
            Skip
          </Button>
        </div>
      </div>
    );
  }

  if (step === "checkout") {
    const cash = parseAmount(received) ?? 0;
    const change = pay === "cash" && cash > t.total ? cash - t.total : 0;
    const creditBlocked = pay === "credit" && !customer;
    return (
      <div className="flex h-full flex-col">
        {header("Checkout", processing ? undefined : () => setStep("cart"))}
        <div className="flex-1 space-y-6 overflow-y-auto p-5">
          <div className="rounded-2xl bg-secondary p-5 text-center">
            <p className="text-sm text-muted-foreground">Total to collect</p>
            <p className="mt-1 text-4xl font-bold tracking-tight tabular">{m(t.total)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{t.count} item{t.count !== 1 && "s"}{t.discount > 0 && ` · ${m(t.discount)} off`}{customer && ` · ${customer.name}`}</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Payment method</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(payIcons) as PaymentMethod[]).map((p) => {
                const I = payIcons[p]; const on = pay === p;
                const locked = p === "credit" && !entitlements.customerCredit;
                return (
                  <button key={p} type="button" onClick={() => {
                    if (locked) {
                      toast.info("Customer credit tracking is available on Pro & Business plans.", {
                        action: { label: "Upgrade", onClick: () => void navigate({ to: "/subscription" }) },
                      });
                      return;
                    }
                    setPay(p);
                  }} aria-pressed={on} disabled={processing}
                    className={cn("press flex h-16 items-center gap-3 rounded-xl border bg-surface px-4 text-left font-medium", on ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary" : "border-border hover:border-muted-foreground/40", locked && "opacity-60")}>
                    <I className="size-5" />
                    <span className="truncate">{paymentLabel[p]}{locked ? " (Pro)" : ""}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {pay === "cash" && (
            <div className="space-y-2 animate-rise">
              <p className="text-sm font-medium">Cash received <span className="font-normal text-muted-foreground">(optional)</span></p>
              <Input inputMode="decimal" value={received} onChange={(e) => setReceived(amountChars(e.target.value))} placeholder={String(t.total)} />
              {change > 0 && <p className="text-sm">Give change: <span className="font-semibold tabular">{m(change)}</span></p>}
            </div>
          )}
          {pay === "upi" && <p className="text-sm text-muted-foreground animate-rise">Collect the UPI payment, then tap Complete sale to record it.</p>}
          {pay === "card" && <p className="text-sm text-muted-foreground animate-rise">Charge the card on your terminal, then tap Complete sale to record it.</p>}
          {pay === "credit" && (
            <p className={cn("text-sm animate-rise", creditBlocked ? "text-destructive" : "text-muted-foreground")}>
              {creditBlocked ? "Credit needs a customer. Go back and add one to the cart." : `${m(t.total)} will be added to ${customer?.name}'s balance.`}
            </p>
          )}
        </div>
        <div className="border-t border-border p-4">
          <Button size="xl" className="w-full" onClick={() => void complete()} disabled={processing || creditBlocked || t.count === 0}>
            {processing ? <><Loader2 className="animate-spin" />Completing…</> : <>Complete sale · {m(t.total)}</>}
          </Button>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {header("Cart")}
        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
          <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-secondary text-muted-foreground"><ShoppingBag className="size-6" /></div>
          <p className="font-semibold">Cart is empty</p>
          <p className="mt-1 text-sm text-muted-foreground">Tap a product to add it here.</p>
        </div>
      </div>
    );
  }

  const filteredCust = customersQ.data?.pages[0]?.items ?? [];

  return (
    <div className="flex h-full flex-col">
      {header(`Cart · ${t.count}`)}
      <ul className="flex-1 divide-y divide-border overflow-y-auto px-4">
        {cart.map((l) => {
          const p = { id: l.key, name: l.variantLabel ? `${l.name} · ${l.variantLabel}` : l.name, price: l.price };
          return (
            <li key={l.key} className="flex items-center gap-3 py-3 animate-rise">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p className={cn("text-xs tabular", l.unavailable ? "text-destructive" : "text-muted-foreground")}>{l.unavailable ? "No longer available — remove it" : m(p.price)}</p>
              </div>
              <div className="flex items-center rounded-lg border border-border bg-surface">
                <button type="button" onClick={() => setQty(p.id, l.qty - 1)} className="press grid size-9 place-items-center text-muted-foreground hover:text-foreground" aria-label={l.qty === 1 ? `Remove ${p.name}` : `Decrease ${p.name}`}>
                  {l.qty === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
                </button>
                <span className="w-7 text-center text-sm font-semibold tabular">{formatQty(l.qty)}</span>
                <button type="button" onClick={() => setQty(p.id, l.qty + 1)} className="press grid size-9 place-items-center text-muted-foreground hover:text-foreground" aria-label={`Increase ${p.name}`}><Plus className="size-4" /></button>
              </div>
              <p className="w-20 text-right text-sm font-semibold tabular">{m(lineTotal(p.price, l.qty))}</p>
            </li>
          );
        })}
      </ul>

      <div className="space-y-3 border-t border-border p-4">
        <div className="flex flex-wrap gap-2">
          <Chip active={section === "customer" || !!customer} onClick={() => setSection(section === "customer" ? null : "customer")} icon={UserRound}>{customer ? customer.name : "Customer"}</Chip>
          <Chip active={section === "discount" || discount > 0} onClick={() => setSection(section === "discount" ? null : "discount")} icon={HandCoins}>{discount > 0 ? `−${m(t.discount)}` : "Discount"}</Chip>
          <Chip active={section === "note" || !!note} onClick={() => setSection(section === "note" ? null : "note")} icon={StickyNote}>Note</Chip>
        </div>

        {section === "discount" && (
          <div className="space-y-2 animate-rise">
            <div className="flex gap-2">
              <Input autoFocus inputMode="decimal" placeholder="Discount amount" value={discount || ""} onChange={(e) => setDiscount(parseAmount(amountChars(e.target.value)) ?? 0)} />
              {[5, 10].map((pc) => <Button key={pc} variant="outline" className="h-11" onClick={() => setDiscount(Math.round((t.subtotal * pc) / 100))}>{pc}%</Button>)}
            </div>
            {entitlements.promotions && activeOffers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {activeOffers.map((o) => {
                  const minOk = !o.minPurchaseAmount || t.subtotal >= o.minPurchaseAmount;
                  const amt = o.offerType === "percentage" ? Math.round((t.subtotal * o.discountValue) / 100) : o.discountValue;
                  return (
                    <Button
                      key={o.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!minOk}
                      className="h-7 gap-1 text-xs"
                      onClick={() => {
                        setDiscount(amt);
                        toast.success(`Applied ${o.name}`);
                      }}
                    >
                      <Sparkles className="size-3 text-emerald-700" />
                      {o.name} ({o.offerType === "percentage" ? `${o.discountValue}%` : m(o.discountValue)})
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {section === "note" && <Input autoFocus className="animate-rise" placeholder="Add a note for this sale" value={note} onChange={(e) => setNote(e.target.value)} />}
        {section === "customer" && (
          <div className="space-y-2 animate-rise">
            {newCust ? (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (!newCust.name.trim()) return; void addNewCustomer(newCust); }}>
                <Input autoFocus placeholder="Customer name" value={newCust.name} onChange={(e) => setNewCust({ ...newCust, name: e.target.value })} />
                <Input inputMode="tel" placeholder="Phone (optional)" value={newCust.phone} onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })} />
                <div className="flex gap-2"><Button type="button" variant="ghost" className="flex-1" onClick={() => setNewCust(null)}>Cancel</Button><Button type="submit" className="flex-1" disabled={!newCust.name.trim() || savingCust}>{savingCust && <Loader2 className="animate-spin" />}Add customer</Button></div>
              </form>
            ) : (
              <>
                <Input autoFocus placeholder="Search name or phone" value={custQuery} onChange={(e) => setCustQuery(e.target.value)} />
                <div className="max-h-36 space-y-1 overflow-y-auto">
                  {customer && <button type="button" className="press flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm text-destructive hover:bg-secondary" onClick={() => setCartCustomer(undefined)}>Remove {customer.name}<X className="size-4" /></button>}
                  {filteredCust.map((c) => (
                    <button key={c.id} type="button" onClick={() => { setCartCustomer({ id: c.id, name: c.name, phone: c.phone }); setSection(null); }} className={cn("press flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary", c.id === cartCustomerId && "bg-accent text-accent-foreground")}>
                      <span>{c.name}</span><span className="text-xs text-muted-foreground">{c.phone}</span>
                    </button>
                  ))}
                </div>
                <Button variant="outline" className="w-full" onClick={() => setNewCust({ name: custQuery, phone: "" })}><UserPlus />New customer</Button>
              </>
            )}
          </div>
        )}

        <div className="space-y-1 pt-1 text-sm tabular">
          <div className="flex justify-between text-muted-foreground"><span>Subtotal</span><span>{m(t.subtotal)}</span></div>
          {t.discount > 0 && <div className="flex justify-between text-muted-foreground"><span>Discount</span><span>−{m(t.discount)}</span></div>}
          <div className="flex items-baseline justify-between pt-1"><span className="font-medium">Total</span><span className="text-2xl font-bold tracking-tight">{m(t.total)}</span></div>
        </div>
        <Button size="xl" className="w-full" onClick={() => { if (unavailable.length) { toast.error("Remove items that are no longer available first."); return; } setSection(null); setLoyaltyNotFound(false); setStep(customer || !entitlements.loyalty ? "checkout" : "loyalty"); }}>Checkout</Button>
      </div>
    </div>
  );
}

function Chip({ active, onClick, icon: I, children }: { active: boolean; onClick: () => void; icon: React.ComponentType<{ className?: string | undefined }>; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("press inline-flex h-9 max-w-[11rem] items-center gap-1.5 rounded-full border px-3 text-sm font-medium", active ? "border-primary/40 bg-accent text-accent-foreground" : "border-border bg-surface text-muted-foreground hover:text-foreground")}>
      <I className="size-4 shrink-0" /><span className="truncate">{children}</span>
    </button>
  );
}


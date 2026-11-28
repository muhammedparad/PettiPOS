import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Award,
  Banknote,
  Check,
  CreditCard,
  HandCoins,
  Loader2,
  Minus,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  StickyNote,
  Trash2,
  UserPlus,
  UserRound,
  Wallet,
  X,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { HighlightText } from "@/components/sello/SmartSearch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { Customer, PaymentMethod, Sale } from "@/lib/domain/types";
import { AppError, errorCode, errorMessage } from "@/lib/errors";
import {
  invalidateAfterSale,
  invalidateCatalog,
  invalidateCustomers,
  useCustomer,
  useCustomers,
  useEntitlements,
  useMoney,
  useSession,
} from "@/lib/hooks/queries";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { amountChars, formatQty, lineTotal, parseAmount } from "@/lib/money";
import { paymentLabel } from "@/lib/receipt/document";
import {
  businessService,
  checkoutService,
  customerService,
  type CheckoutInput,
} from "@/lib/services";
import { useCart } from "@/lib/state/cart";
import { useOffline } from "@/lib/state/offline";
import { cn } from "@/lib/utils";

const payIcons = { cash: Banknote, upi: Smartphone, card: CreditCard, credit: HandCoins } as const;

export function CartPanel({
  onClose,
  onComplete,
  checkoutRequestId = 0,
}: {
  onClose?: () => void;
  onComplete: (s: Sale) => void;
  checkoutRequestId?: number;
}) {
  const { shop } = useSession();
  const entitlements = useEntitlements();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const offline = useOffline();
  const {
    lines: cart,
    discount,
    setQty,
    restoreLine,
    clearCart,
    restoreSnapshot,
    setDiscount,
    customer,
    setCustomer: setCartCustomer,
    note,
    setNote,
    totals: t,
    transactionId,
  } = useCart();
  const m = useMoney();

  const [step, setStep] = useState<"cart" | "loyalty" | "checkout">("cart");
  const [loyaltySearch, setLoyaltySearch] = useState("");
  const [loyaltyIdx, setLoyaltyIdx] = useState(0);
  const [loyaltyQuickAdd, setLoyaltyQuickAdd] = useState<{ name: string; phone: string } | null>(
    null,
  );
  const [loyaltyBusy, setLoyaltyBusy] = useState(false);

  const [section, setSection] = useState<null | "discount" | "customer" | "note">(null);
  const [newCust, setNewCust] = useState<null | {
    name: string;
    phone: string;
    customerCode: string;
  }>(null);
  const [custQuery, setCustQuery] = useState("");
  const [custIdx, setCustIdx] = useState(0);
  const [savingCust, setSavingCust] = useState(false);

  const [pay, setPay] = useState<PaymentMethod>(shop?.defaultPayment ?? "cash");
  const [received, setReceived] = useState("");
  const [changeGiven, setChangeGiven] = useState("");
  const [changeConfirmed, setChangeConfirmed] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [paymentRef, setPaymentRef] = useState("");
  const [redeemPoints, setRedeemPoints] = useState(0);
  const [applyShopCredit, setApplyShopCredit] = useState(false);
  const [checkoutQuickCust, setCheckoutQuickCust] = useState<{
    name: string;
    phone: string;
  } | null>(null);
  const [processing, setProcessing] = useState(false);
  const inFlight = useRef(false);

  const debouncedCust = useDebounced(custQuery.trim(), 150);
  const customersQ = useCustomers(debouncedCust);
  const debouncedLoyalty = useDebounced(loyaltySearch.trim(), 150);
  const loyaltyCustomersQ = useCustomers(debouncedLoyalty);

  const customerDetailQ = useCustomer(customer?.id ?? null);
  const liveCustomer = customerDetailQ.data?.customer;
  const customerOwes = liveCustomer?.outstanding ?? 0;
  const shopOwes = liveCustomer?.changeOwed ?? 0;
  const customerPoints = liveCustomer?.pointsBalance ?? 0;

  const loyaltySettingsQ = useQuery({
    queryKey: ["business", "settings", shop?.id],
    queryFn: businessService.loyaltySettings,
    enabled: entitlements.loyalty,
    staleTime: 60_000,
  });

  const offersQ = useQuery({
    queryKey: ["business", "offers", "checkout"],
    queryFn: () => businessService.offers(),
    enabled: entitlements.promotions,
    staleTime: 60_000,
  });
  const activeOffers = (offersQ.data ?? []).filter((o) => o.isActive);
  const loyaltyOffers = activeOffers.filter(
    (o) => o.offerType === "loyalty_reward" && (o.pointsCost ?? 0) > 0,
  );
  const cartCustomerId = customer?.id;
  const unavailable = cart.filter((l) => l.unavailable);
  const handledCheckoutReq = useRef(0);

  const openCheckoutFlow = () => {
    if (cart.length === 0) return;
    if (unavailable.length) {
      toast.error("Remove items that are no longer available first.");
      return;
    }
    setSection(null);
    setLoyaltyQuickAdd(null);
    setStep(customer || !entitlements.loyalty ? "checkout" : "loyalty");
  };

  useEffect(() => {
    if (!checkoutRequestId || checkoutRequestId === handledCheckoutReq.current) return;
    handledCheckoutReq.current = checkoutRequestId;
    if (cart.length > 0) openCheckoutFlow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkoutRequestId]);

  const loyaltyEnabled = entitlements.loyalty && (loyaltySettingsQ.data?.enabled ?? true);
  const pointValue = loyaltySettingsQ.data?.pointValueAmount ?? 1;
  const minRedeem = loyaltySettingsQ.data?.minRedeemPoints ?? 10;
  const pointsDiscount =
    redeemPoints > 0 ? Math.min(t.total, Math.round(redeemPoints * pointValue * 100) / 100) : 0;
  const totalAfterPoints = Math.max(0, Math.round((t.total - pointsDiscount) * 100) / 100);
  const creditApplied = applyShopCredit && shopOwes > 0 ? Math.min(shopOwes, totalAfterPoints) : 0;
  const netPayable = Math.max(0, Math.round((totalAfterPoints - creditApplied) * 100) / 100);

  // Sync default received amount when netPayable changes or entering checkout
  useEffect(() => {
    if (step === "checkout") {
      setReceived(String(netPayable));
      setChangeGiven("");
      setChangeConfirmed(false);
      setPaymentConfirmed(false);
    }
  }, [step, netPayable]);

  // Reset loyalty/credit toggles if customer changes
  useEffect(() => {
    setRedeemPoints(0);
    setApplyShopCredit(false);
    setCheckoutQuickCust(null);
  }, [customer?.id]);

  /** Sale shown on the success screen when it was saved offline (synced later). */
  const offlinePreview = (
    payload: CheckoutInput,
    meta: {
      paid: number;
      outstanding: number;
      tendered: number;
      changeDue: number;
      changeReturned: number;
      changeOwed: number;
    },
  ): Sale => ({
    id: payload.localTransactionId,
    date: new Date().toISOString(),
    lines: cart
      .filter((l) => !l.unavailable)
      .map((l) => ({
        id: l.key,
        productId: l.productId,
        variantId: l.variantId,
        name: l.name,
        variantLabel: l.variantLabel,
        price: l.price,
        qty: l.qty,
        rowTotal: lineTotal(l.price, l.qty),
      })),
    subtotal: t.subtotal,
    discount: Math.round((t.discount + pointsDiscount) * 100) / 100,
    total: totalAfterPoints,
    payment: pay,
    paidAmount: meta.paid,
    refundedAmount: 0,
    outstandingAmount: meta.outstanding,
    amountTendered: meta.tendered,
    changeDue: meta.changeDue,
    changeReturned: meta.changeReturned,
    changeOwed: meta.changeOwed,
    paymentConfirmed: pay === "upi" || pay === "card" ? paymentConfirmed : true,
    pointsRedeemed: redeemPoints,
    pointsDiscount,
    paymentStatus: meta.paid >= totalAfterPoints ? "paid" : meta.paid > 0 ? "partial" : "unpaid",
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
    setChangeGiven("");
    setChangeConfirmed(false);
    setPaymentConfirmed(false);
    setPaymentRef("");
    setRedeemPoints(0);
    setApplyShopCredit(false);
    setLoyaltySearch("");
    setLoyaltyQuickAdd(null);
    setStep("cart");
    void invalidateAfterSale(qc);
    onComplete(sale);
  };

  const linkCustomer = (c: Customer, advanceCheckout = false) => {
    setCartCustomer({ id: c.id, name: c.name, phone: c.phone });
    setSection(null);
    setCustQuery("");
    setLoyaltySearch("");
    setLoyaltyQuickAdd(null);
    if (advanceCheckout) setStep("checkout");
  };

  const prefillQuickCustomer = (raw: string) => {
    const trimmed = raw.trim();
    const digits = trimmed.replace(/\D/g, "");
    const looksLikePhone =
      digits.length >= 4 && digits.length >= trimmed.replace(/\s+/g, "").length * 0.6;
    return looksLikePhone
      ? { name: "", phone: trimmed, customerCode: "" }
      : { name: trimmed, phone: "", customerCode: "" };
  };

  const createQuickLoyaltyCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loyaltyQuickAdd || !loyaltyQuickAdd.name.trim() || loyaltyBusy) return;
    setLoyaltyBusy(true);
    try {
      const c = await customerService.create({
        name: loyaltyQuickAdd.name.trim(),
        ...(loyaltyQuickAdd.phone.trim() ? { phone: loyaltyQuickAdd.phone.trim() } : {}),
      });
      void invalidateCustomers(qc);
      toast.success(`Created & linked ${c.name}`);
      linkCustomer(c, true);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoyaltyBusy(false);
    }
  };

  const createInlineCheckoutCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutQuickCust || !checkoutQuickCust.name.trim() || savingCust) return;
    setSavingCust(true);
    try {
      const c = await customerService.create({
        name: checkoutQuickCust.name.trim(),
        ...(checkoutQuickCust.phone.trim() ? { phone: checkoutQuickCust.phone.trim() } : {}),
      });
      setCartCustomer({ id: c.id, name: c.name, phone: c.phone });
      setCheckoutQuickCust(null);
      void invalidateCustomers(qc);
      toast.success(`Added ${c.name}`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSavingCust(false);
    }
  };

  const tenderedInput = pay === "credit" ? 0 : (parseAmount(received) ?? 0);
  const changeDue =
    pay === "cash" && tenderedInput > netPayable
      ? Math.round((tenderedInput - netPayable) * 100) / 100
      : 0;
  const effectiveChangeGiven =
    changeDue > 0
      ? changeGiven.trim() === ""
        ? changeDue
        : Math.min(changeDue, Math.max(0, parseAmount(changeGiven) ?? 0))
      : 0;
  const changeOwedFromSale = Math.max(
    0,
    Math.round((changeDue - effectiveChangeGiven) * 100) / 100,
  );
  const paidAppliedNew = pay === "credit" ? 0 : Math.min(netPayable, Math.max(0, tenderedInput));
  const outstandingFromSale = Math.max(0, Math.round((netPayable - paidAppliedNew) * 100) / 100);

  const complete = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setProcessing(true);

    const payload: CheckoutInput = {
      items: cart
        .filter((l) => !l.unavailable)
        .map((l) => ({
          productId: l.productId,
          ...(l.variantId ? { variantId: l.variantId } : {}),
          quantity: l.qty,
        })),
      discount: t.discount,
      paymentMethod: pay,
      ...(customer ? { customerId: customer.id } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      localTransactionId: transactionId,
      expectedTotal: totalAfterPoints,
      amountPaid: paidAppliedNew,
      amountTendered: tenderedInput,
      ...(changeDue > 0 ? { changeReturned: effectiveChangeGiven } : {}),
      paymentConfirmed: pay === "upi" || pay === "card" ? paymentConfirmed : true,
      ...(redeemPoints > 0 ? { redeemPoints } : {}),
      ...(applyShopCredit && creditApplied > 0 ? { applyShopCredit: true } : {}),
      ...(paymentRef.trim() ? { reference: paymentRef.trim() } : {}),
    };

    try {
      if (!offline.online && entitlements.storageMode !== "local") throw new AppError("NETWORK");
      finish(await checkoutService.checkout(payload));
    } catch (e) {
      const code = errorCode(e);
      if (code === "NETWORK") {
        try {
          const preview = offlinePreview(payload, {
            paid: Math.round((creditApplied + paidAppliedNew) * 100) / 100,
            outstanding: outstandingFromSale,
            tendered: tenderedInput,
            changeDue,
            changeReturned: effectiveChangeGiven,
            changeOwed: changeOwedFromSale,
          });
          await offline.enqueue(payload, preview);
          toast("Saved offline. It will sync when you're back online.");
          finish(preview);
        } catch {
          toast.error(
            "You're offline and this sale couldn't be saved on this device. Please try again.",
          );
        }
      } else if (
        code === "PRICE_CHANGED" ||
        code === "INSUFFICIENT_STOCK" ||
        code === "PRODUCT_UNAVAILABLE" ||
        code === "VARIANT_REQUIRED"
      ) {
        void invalidateCatalog(qc);
        setStep("cart");
        toast.error(errorMessage(e));
      } else if (code === "CUSTOMER_NOT_FOUND") {
        setCartCustomer(undefined);
        setStep("cart");
        toast.error(errorMessage(e));
      } else {
        toast.error(errorMessage(e));
      }
    } finally {
      inFlight.current = false;
      setProcessing(false);
    }
  };

  const addNewCustomer = async (form: { name: string; phone: string; customerCode?: string }) => {
    if (savingCust) return;
    setSavingCust(true);
    try {
      const c = await customerService.create({
        name: form.name.trim(),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        ...(form.customerCode?.trim() ? { customerCode: form.customerCode.trim() } : {}),
      });
      setCartCustomer({ id: c.id, name: c.name, phone: c.phone });
      void invalidateCustomers(qc);
      setNewCust(null);
      setSection(null);
      setCustQuery("");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingCust(false);
    }
  };

  const header = (title: string, back?: () => void) => (
    <div className="flex h-16 shrink-0 items-center gap-2 border-b border-border px-4">
      {back ? (
        <Button variant="ghost" size="icon" onClick={back} aria-label="Back">
          <ArrowLeft />
        </Button>
      ) : (
        onClose && (
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close cart">
            <X />
          </Button>
        )
      )}
      <h2 className="flex-1 text-base font-semibold">{title}</h2>
      {!back && cart.length > 0 && (
        <Button
          size="sm"
          variant="ghost"
          className="text-muted-foreground"
          onClick={() => {
            const snapshot = {
              lines: cart.map(({ unavailable: _u, ...rest }) => rest),
              discount,
              note,
              customer,
            };
            clearCart();
            toast("Cart cleared", {
              action: {
                label: "Undo",
                onClick: () => restoreSnapshot(snapshot),
              },
            });
          }}
        >
          Clear
        </Button>
      )}
    </div>
  );

  // -------------------------------------------------------------------------
  // Step: Customer / Loyalty lookup with instant live suggestions
  // -------------------------------------------------------------------------
  if (step === "loyalty") {
    const suggestions = loyaltyCustomersQ.data?.pages[0]?.items ?? [];
    const showQuickAddPrompt =
      loyaltySearch.trim().length >= 2 && !loyaltyCustomersQ.isFetching && suggestions.length === 0;

    return (
      <div className="flex h-full flex-col">
        {header("Points Account", () => {
          setLoyaltyQuickAdd(null);
          setStep("cart");
        })}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 animate-rise">
          <div className="text-center space-y-1.5 pt-2">
            <div className="mx-auto grid size-11 place-items-center rounded-2xl bg-accent text-accent-foreground">
              <Award className="size-5" />
            </div>
            <h3 className="text-base font-semibold">Link customer for points & balances</h3>
            <p className="text-xs text-muted-foreground">
              Type a phone number, name, or code to pick a match — or skip straight to payment.
            </p>
          </div>

          <div className="relative flex items-center">
            <Search className="absolute left-3.5 size-4 text-muted-foreground pointer-events-none" />
            <Input
              autoFocus
              value={loyaltySearch}
              onChange={(e) => {
                setLoyaltySearch(e.target.value);
                setLoyaltyIdx(0);
                setLoyaltyQuickAdd(null);
              }}
              onKeyDown={(e) => {
                if (suggestions.length > 0 && e.key === "ArrowDown") {
                  e.preventDefault();
                  setLoyaltyIdx((i) => Math.min(suggestions.length - 1, i + 1));
                } else if (suggestions.length > 0 && e.key === "ArrowUp") {
                  e.preventDefault();
                  setLoyaltyIdx((i) => Math.max(0, i - 1));
                } else if (e.key === "Enter" && !loyaltyQuickAdd && suggestions.length > 0) {
                  e.preventDefault();
                  const pick = suggestions[Math.min(loyaltyIdx, suggestions.length - 1)];
                  if (pick) {
                    toast.success(`Linked ${pick.name}`);
                    linkCustomer(pick, true);
                  }
                } else if (e.key === "Escape" && loyaltySearch) {
                  e.preventDefault();
                  setLoyaltySearch("");
                  setLoyaltyQuickAdd(null);
                }
              }}
              placeholder="Search name, phone number, or code..."
              className="pl-10 pr-9 h-12"
            />
            {loyaltySearch && (
              <button
                type="button"
                onClick={() => {
                  setLoyaltySearch("");
                  setLoyaltyIdx(0);
                  setLoyaltyQuickAdd(null);
                }}
                className="absolute right-3 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </div>

          {!loyaltyQuickAdd && (
            <CustomerSuggestionList
              items={suggestions}
              loading={loyaltyCustomersQ.isFetching}
              showPoints={entitlements.loyalty}
              selectedId={cartCustomerId}
              highlightedIndex={
                loyaltySearch.trim()
                  ? Math.min(loyaltyIdx, Math.max(0, suggestions.length - 1))
                  : -1
              }
              query={loyaltySearch}
              m={m}
              onSelect={(c) => {
                toast.success(`Linked ${c.name}`);
                linkCustomer(c, true);
              }}
            />
          )}

          {showQuickAddPrompt && !loyaltyQuickAdd && (
            <div className="rounded-xl border border-dashed border-border bg-secondary/40 p-4 text-center space-y-2.5 animate-rise">
              <p className="text-xs text-muted-foreground">
                No customer matches <strong>“{loyaltySearch.trim()}”</strong>.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setLoyaltyQuickAdd(prefillQuickCustomer(loyaltySearch))}
              >
                <UserPlus className="size-4" />
                Quick-add new customer
              </Button>
            </div>
          )}

          {loyaltyQuickAdd && (
            <form
              onSubmit={createQuickLoyaltyCustomer}
              className="rounded-xl border border-border bg-secondary/40 p-4 space-y-3 animate-rise"
            >
              <p className="text-xs font-semibold">Quick-add customer</p>
              <Input
                autoFocus
                placeholder="Customer name *"
                value={loyaltyQuickAdd.name}
                onChange={(e) => setLoyaltyQuickAdd({ ...loyaltyQuickAdd, name: e.target.value })}
              />
              <div className="relative flex items-center">
                <Phone className="absolute left-3 size-4 text-muted-foreground pointer-events-none" />
                <Input
                  inputMode="tel"
                  placeholder="Phone number (optional)"
                  value={loyaltyQuickAdd.phone}
                  onChange={(e) =>
                    setLoyaltyQuickAdd({ ...loyaltyQuickAdd, phone: e.target.value })
                  }
                  className="pl-9"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="flex-1"
                  onClick={() => setLoyaltyQuickAdd(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="flex-1"
                  disabled={!loyaltyQuickAdd.name.trim() || loyaltyBusy}
                >
                  {loyaltyBusy && <Loader2 className="animate-spin" />}
                  Save & Continue
                </Button>
              </div>
            </form>
          )}
        </div>

        <div className="border-t border-border p-4 flex gap-2">
          <Button
            type="button"
            variant="ghost"
            size="xl"
            className="w-full"
            onClick={() => {
              setLoyaltyQuickAdd(null);
              setStep("checkout");
            }}
          >
            Skip
          </Button>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Step: Checkout — customer account summary, loyalty redeem, paid & change
  // -------------------------------------------------------------------------
  if (step === "checkout") {
    const needsCustomerForBalance =
      outstandingFromSale > 0 || changeOwedFromSale > 0 || pay === "credit";
    const missingCustomerForBalance = needsCustomerForBalance && !customer;
    const freeBlockedCreditOrChange =
      entitlements.storageMode === "local" &&
      (outstandingFromSale > 0 || changeOwedFromSale > 0 || pay === "credit");
    const needsCashChangeConfirm = pay === "cash" && changeDue > 0 && !changeConfirmed;
    const needsDigitalConfirm =
      (pay === "upi" || pay === "card") && paidAppliedNew > 0 && !paymentConfirmed;
    const exceedsPayableDigital = (pay === "upi" || pay === "card") && tenderedInput > netPayable;

    const checkoutDisabled =
      processing ||
      t.count === 0 ||
      missingCustomerForBalance ||
      freeBlockedCreditOrChange ||
      needsCashChangeConfirm ||
      needsDigitalConfirm ||
      exceedsPayableDigital;

    const cashQuickChips = Array.from(
      new Set([
        netPayable,
        Math.ceil(netPayable / 50) * 50,
        Math.ceil(netPayable / 100) * 100,
        Math.ceil(netPayable / 500) * 500,
        1000,
        2000,
      ]),
    )
      .filter((n) => n >= netPayable && n > 0)
      .slice(0, 4);

    return (
      <div className="flex h-full flex-col">
        {header("Checkout", processing ? undefined : () => setStep("cart"))}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Total Summary */}
          <div className="rounded-2xl bg-secondary p-4 text-center">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total to pay
            </p>
            <p className="mt-1 text-4xl font-bold tracking-tight tabular">{m(netPayable)}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t.count} item{t.count !== 1 && "s"}
              {t.discount > 0 && ` · ${m(t.discount)} off`}
              {pointsDiscount > 0 && ` · −${m(pointsDiscount)} pts`}
              {creditApplied > 0 && ` · −${m(creditApplied)} shop credit`}
            </p>
          </div>

          {/* Linked Customer Account Summary (never merged!) */}
          {customer && (
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {customer.name}
                    {customer.phone && (
                      <span className="ml-1.5 font-normal text-xs text-muted-foreground">
                        · {customer.phone}
                      </span>
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCartCustomer(undefined)}
                  className="text-xs text-muted-foreground hover:text-destructive shrink-0"
                >
                  Remove
                </button>
              </div>

              {(customerOwes > 0 || shopOwes > 0) && (
                <div className="grid grid-cols-2 gap-2">
                  <div
                    className={cn(
                      "rounded-lg px-2.5 py-2 text-xs",
                      customerOwes > 0
                        ? "bg-rose-50 text-rose-900 border border-rose-200"
                        : "bg-secondary/70 text-muted-foreground",
                    )}
                  >
                    <p className="font-medium">Customer owes</p>
                    <p className="text-sm font-bold tabular">{m(customerOwes)}</p>
                  </div>
                  <div
                    className={cn(
                      "rounded-lg px-2.5 py-2 text-xs",
                      shopOwes > 0
                        ? "bg-purple-50 text-purple-950 border border-purple-200"
                        : "bg-secondary/70 text-muted-foreground",
                    )}
                  >
                    <p className="font-medium">Shop owes</p>
                    <p className="text-sm font-bold tabular">{m(shopOwes)}</p>
                  </div>
                </div>
              )}

              {shopOwes > 0 && totalAfterPoints > 0 && (
                <button
                  type="button"
                  onClick={() => setApplyShopCredit((v) => !v)}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                    applyShopCredit
                      ? "border-[#6302D1] bg-purple-50 text-[#6302D1]"
                      : "border-border bg-secondary/40 text-foreground hover:bg-secondary",
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <Wallet className="size-3.5" />
                    Use {m(Math.min(shopOwes, totalAfterPoints))} owed by shop toward this bill
                  </span>
                  <span className="font-semibold">{applyShopCredit ? "Applied ✓" : "Apply"}</span>
                </button>
              )}

              {/* Business Loyalty Redeem in Checkout */}
              {loyaltyEnabled && customerPoints >= minRedeem && t.total > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex items-center justify-between rounded-lg border border-purple-200/80 bg-purple-50/50 px-3 py-2 text-xs">
                    <span className="font-medium text-purple-950">
                      <Sparkles className="inline size-3.5 mr-1 text-[#6302D1]" />
                      Loyalty: <strong>{customerPoints} pts</strong>
                    </span>
                    {redeemPoints > 0 ? (
                      <button
                        type="button"
                        onClick={() => setRedeemPoints(0)}
                        className="font-semibold text-destructive hover:underline"
                      >
                        Remove (−{m(pointsDiscount)})
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          const maxUsefulPts = Math.min(
                            customerPoints,
                            Math.max(minRedeem, Math.floor(t.total / pointValue)),
                          );
                          setRedeemPoints(maxUsefulPts);
                        }}
                        className="font-semibold text-[#6302D1] hover:underline"
                      >
                        Redeem points
                      </button>
                    )}
                  </div>
                  {loyaltyOffers.length > 0 && redeemPoints === 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {loyaltyOffers.map((o) => {
                        const cost = o.pointsCost ?? 0;
                        const canAfford = customerPoints >= cost;
                        return (
                          <button
                            key={o.id}
                            type="button"
                            disabled={!canAfford}
                            onClick={() => setRedeemPoints(cost)}
                            className="rounded-full border border-purple-200 bg-white px-2.5 py-1 text-[11px] font-medium text-purple-900 hover:bg-purple-50 disabled:opacity-50"
                          >
                            {o.name} ({cost} pts)
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Payment Method Picker */}
          <div className="space-y-2">
            <p className="text-sm font-medium">Payment method</p>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(payIcons) as PaymentMethod[]).map((p) => {
                const I = payIcons[p];
                const on = pay === p;
                const locked = p === "credit" && !entitlements.customerCredit;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      if (locked) {
                        toast.info(
                          "Customer credit tracking is available on Pro & Business plans.",
                          {
                            action: {
                              label: "Upgrade",
                              onClick: () => void navigate({ to: "/subscription" }),
                            },
                          },
                        );
                        return;
                      }
                      setPay(p);
                      setPaymentConfirmed(false);
                      setChangeConfirmed(false);
                      setChangeGiven("");
                    }}
                    aria-pressed={on}
                    disabled={processing}
                    className={cn(
                      "press flex h-14 items-center gap-2.5 rounded-xl border bg-surface px-3.5 text-left text-sm font-medium",
                      on
                        ? "border-primary bg-accent text-accent-foreground ring-1 ring-primary"
                        : "border-border hover:border-muted-foreground/40",
                      locked && "opacity-60",
                    )}
                  >
                    <I className="size-4 shrink-0" />
                    <span className="truncate">
                      {paymentLabel[p]}
                      {locked ? " (Pro)" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CASH PAYMENT & CHANGE FLOW */}
          {pay === "cash" && (
            <div className="space-y-3 animate-rise">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">Customer paid</p>
                  {cashQuickChips.length > 0 && (
                    <div className="flex gap-1">
                      {cashQuickChips.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => {
                            setReceived(String(amt));
                            setChangeGiven("");
                            setChangeConfirmed(false);
                          }}
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-medium tabular transition-colors",
                            tenderedInput === amt
                              ? "border-primary bg-accent text-accent-foreground"
                              : "border-border bg-surface text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {amt === netPayable ? "Exact" : m(amt)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <Input
                  inputMode="decimal"
                  value={received}
                  onChange={(e) => {
                    setReceived(amountChars(e.target.value));
                    setChangeGiven("");
                    setChangeConfirmed(false);
                  }}
                  placeholder={String(netPayable)}
                  className="h-12 text-lg font-semibold tabular"
                />
              </div>

              {/* Change due card */}
              {changeDue > 0 && (
                <div className="rounded-2xl border-2 border-[#6302D1]/30 bg-purple-50/70 p-4 space-y-3 animate-rise">
                  <div className="flex items-baseline justify-between">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#6302D1]">
                        Return to customer
                      </p>
                      <p className="text-[11px] text-muted-foreground">Change to hand over</p>
                    </div>
                    <p className="text-2xl font-extrabold text-[#6302D1] tabular">{m(changeDue)}</p>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-medium text-muted-foreground">
                      Change handed over now (edit if partial cash returned)
                    </label>
                    <Input
                      inputMode="decimal"
                      value={changeGiven}
                      onChange={(e) => {
                        setChangeGiven(amountChars(e.target.value));
                        setChangeConfirmed(false);
                      }}
                      placeholder={String(changeDue)}
                      className="bg-white h-10 tabular"
                    />
                  </div>

                  {changeOwedFromSale > 0 && (
                    <p className="rounded-lg bg-white border border-purple-200 px-3 py-2 text-xs text-purple-950">
                      Remaining <strong>{m(changeOwedFromSale)}</strong> will be saved as{" "}
                      <strong>Shop owes customer</strong>.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => setChangeConfirmed((v) => !v)}
                    className={cn(
                      "press flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold transition-all",
                      changeConfirmed
                        ? "bg-[#6302D1] text-white shadow-sm"
                        : "bg-white border border-purple-300 text-purple-950 hover:bg-purple-100/70",
                    )}
                  >
                    <span className="text-left">
                      <span className="block">
                        {changeOwedFromSale > 0
                          ? `Handed over ${m(effectiveChangeGiven)} · save ${m(changeOwedFromSale)} owed`
                          : "Change handed over"}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-normal",
                          changeConfirmed ? "text-purple-100" : "text-muted-foreground",
                        )}
                      >
                        {changeConfirmed
                          ? "Confirmed ✓"
                          : "Cash returned? Confirm after handing over the change."}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full border",
                        changeConfirmed
                          ? "bg-white text-[#6302D1] border-white"
                          : "border-purple-300",
                      )}
                    >
                      {changeConfirmed && <Check className="size-4" strokeWidth={3} />}
                    </span>
                  </button>
                </div>
              )}

              {/* Partial payment -> customer owes remainder */}
              {outstandingFromSale > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950 space-y-1 animate-rise">
                  <p className="font-semibold">
                    Partial payment · Customer will owe {m(outstandingFromSale)}
                  </p>
                  <p>
                    {m(paidAppliedNew)} paid now; {m(outstandingFromSale)} added to{" "}
                    {customer ? `${customer.name}'s account` : "customer account"}.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* UPI / CARD EXPLICIT CONFIRMATION FLOW */}
          {(pay === "upi" || pay === "card") && (
            <div className="space-y-3 animate-rise">
              <div className="space-y-1.5">
                <p className="text-sm font-medium">Amount paid via {paymentLabel[pay]}</p>
                <Input
                  inputMode="decimal"
                  value={received}
                  onChange={(e) => {
                    setReceived(amountChars(e.target.value));
                    setPaymentConfirmed(false);
                  }}
                  placeholder={String(netPayable)}
                  className="h-11 font-semibold tabular"
                />
                {exceedsPayableDigital && (
                  <p className="text-xs text-destructive">
                    {paymentLabel[pay]} amount cannot exceed {m(netPayable)}.
                  </p>
                )}
              </div>

              <Input
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder={
                  pay === "upi"
                    ? "UPI Ref / UTR (optional)"
                    : "Approval code / Last 4 digits (optional)"
                }
                maxLength={100}
                className="h-10 text-sm"
              />

              {outstandingFromSale > 0 && (
                <p className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
                  Remaining <strong>{m(outstandingFromSale)}</strong> will be recorded as{" "}
                  <strong>Customer owes shop</strong>.
                </p>
              )}

              {paidAppliedNew > 0 && (
                <button
                  type="button"
                  onClick={() => setPaymentConfirmed((v) => !v)}
                  className={cn(
                    "press flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm font-semibold transition-all",
                    paymentConfirmed
                      ? "bg-[#6302D1] text-white shadow-sm"
                      : "bg-surface border border-border text-foreground hover:bg-secondary/60",
                  )}
                >
                  <span className="flex items-center gap-2.5 text-left">
                    <ShieldCheck
                      className={cn(
                        "size-5 shrink-0",
                        paymentConfirmed ? "text-purple-200" : "text-[#6302D1]",
                      )}
                    />
                    <span>
                      <span className="block">
                        {pay === "upi"
                          ? "Confirm UPI payment received"
                          : "Confirm card payment approved"}
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-normal",
                          paymentConfirmed ? "text-purple-100" : "text-muted-foreground",
                        )}
                      >
                        {paymentConfirmed
                          ? `${m(paidAppliedNew)} verified ✓`
                          : `Verify ${m(paidAppliedNew)} arrived before completing`}
                      </span>
                    </span>
                  </span>
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border",
                      paymentConfirmed
                        ? "bg-white text-[#6302D1] border-white"
                        : "border-muted-foreground/40",
                    )}
                  >
                    {paymentConfirmed && <Check className="size-4" strokeWidth={3} />}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* CREDIT METHOD */}
          {pay === "credit" && (
            <p
              className={cn(
                "text-sm animate-rise",
                !customer ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {!customer
                ? "Credit needs a customer. Link or quick-add one below."
                : `${m(netPayable)} will be added to ${customer.name}'s “Customer owes” balance.`}
            </p>
          )}

          {/* Missing customer quick-link/add inside checkout when balance needs a customer */}
          {missingCustomerForBalance && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-2.5 animate-rise">
              <p className="text-xs font-medium text-rose-900">
                Link a customer account to track the remaining balance (
                {m(outstandingFromSale || changeOwedFromSale)}).
              </p>
              {checkoutQuickCust ? (
                <form onSubmit={createInlineCheckoutCustomer} className="space-y-2">
                  <Input
                    autoFocus
                    placeholder="Customer name *"
                    value={checkoutQuickCust.name}
                    onChange={(e) =>
                      setCheckoutQuickCust({ ...checkoutQuickCust, name: e.target.value })
                    }
                    className="bg-white h-9"
                  />
                  <Input
                    inputMode="tel"
                    placeholder="Phone (optional)"
                    value={checkoutQuickCust.phone}
                    onChange={(e) =>
                      setCheckoutQuickCust({ ...checkoutQuickCust, phone: e.target.value })
                    }
                    className="bg-white h-9"
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="flex-1"
                      onClick={() => setCheckoutQuickCust(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      className="flex-1"
                      disabled={!checkoutQuickCust.name.trim() || savingCust}
                    >
                      {savingCust && <Loader2 className="animate-spin" />}
                      Save customer
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 bg-white"
                    onClick={() => setStep("loyalty")}
                  >
                    <Search className="size-3.5" />
                    Pick customer
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="flex-1 bg-white"
                    onClick={() => setCheckoutQuickCust({ name: "", phone: "" })}
                  >
                    <UserPlus className="size-3.5" />
                    Quick-add
                  </Button>
                </div>
              )}
            </div>
          )}

          {freeBlockedCreditOrChange && (
            <p className="text-xs text-destructive">
              Customer credit & balance ledgers require Pro (₹499/mo) or Business. Collect full
              amount on Starter Free.
            </p>
          )}
        </div>

        <div className="border-t border-border p-4">
          <Button
            size="xl"
            className="w-full"
            onClick={() => void complete()}
            disabled={checkoutDisabled}
          >
            {processing ? (
              <>
                <Loader2 className="animate-spin" />
                Completing…
              </>
            ) : needsCashChangeConfirm ? (
              "Confirm change handed over"
            ) : needsDigitalConfirm ? (
              `Confirm ${paymentLabel[pay]} payment first`
            ) : (
              <>Complete sale · {m(netPayable)}</>
            )}
          </Button>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Empty Cart
  // -------------------------------------------------------------------------
  if (cart.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {header("Cart")}
        <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
          <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <ShoppingBag className="size-6" />
          </div>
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
          const p = {
            id: l.key,
            name: l.variantLabel ? `${l.name} · ${l.variantLabel}` : l.name,
            price: l.price,
          };
          return (
            <li key={l.key} className="flex items-center gap-3 py-3 animate-rise">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p
                  className={cn(
                    "text-xs tabular",
                    l.unavailable ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {l.unavailable ? "No longer available — remove it" : m(p.price)}
                </p>
              </div>
              <div className="flex items-center rounded-lg border border-border bg-surface">
                <button
                  type="button"
                  onClick={() => {
                    if (l.qty <= 1) {
                      const { unavailable: _u, ...removed } = l;
                      setQty(p.id, 0);
                      toast(`Removed ${p.name}`, {
                        action: {
                          label: "Undo",
                          onClick: () => restoreLine(removed),
                        },
                      });
                    } else {
                      setQty(p.id, l.qty - 1);
                    }
                  }}
                  className="press grid size-9 place-items-center text-muted-foreground hover:text-foreground"
                  aria-label={l.qty === 1 ? `Remove ${p.name}` : `Decrease ${p.name}`}
                >
                  {l.qty === 1 ? <Trash2 className="size-4" /> : <Minus className="size-4" />}
                </button>
                <span className="w-7 text-center text-sm font-semibold tabular">
                  {formatQty(l.qty)}
                </span>
                <button
                  type="button"
                  onClick={() => setQty(p.id, l.qty + 1)}
                  className="press grid size-9 place-items-center text-muted-foreground hover:text-foreground"
                  aria-label={`Increase ${p.name}`}
                >
                  <Plus className="size-4" />
                </button>
              </div>
              <p className="w-20 text-right text-sm font-semibold tabular">
                {m(lineTotal(p.price, l.qty))}
              </p>
            </li>
          );
        })}
      </ul>

      <div className="space-y-3 border-t border-border p-4">
        <div className="flex flex-wrap gap-2">
          <Chip
            active={section === "customer" || !!customer}
            onClick={() => setSection(section === "customer" ? null : "customer")}
            icon={UserRound}
          >
            {customer ? customer.name : "Customer"}
          </Chip>
          <Chip
            active={section === "discount" || discount > 0}
            onClick={() => setSection(section === "discount" ? null : "discount")}
            icon={HandCoins}
          >
            {discount > 0 ? `−${m(t.discount)}` : "Discount"}
          </Chip>
          <Chip
            active={section === "note" || !!note}
            onClick={() => setSection(section === "note" ? null : "note")}
            icon={StickyNote}
          >
            Note
          </Chip>
        </div>

        {section === "discount" && (
          <div className="space-y-2 animate-rise">
            <div className="flex gap-2">
              <Input
                autoFocus
                inputMode="decimal"
                placeholder="Discount amount"
                value={discount || ""}
                onChange={(e) => setDiscount(parseAmount(amountChars(e.target.value)) ?? 0)}
              />
              {[5, 10].map((pc) => (
                <Button
                  key={pc}
                  variant="outline"
                  className="h-11"
                  onClick={() => setDiscount(Math.round((t.subtotal * pc) / 100))}
                >
                  {pc}%
                </Button>
              ))}
            </div>
            {entitlements.promotions &&
              activeOffers.filter((o) => o.offerType !== "loyalty_reward").length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeOffers
                    .filter((o) => o.offerType !== "loyalty_reward")
                    .map((o) => {
                      const minOk = !o.minPurchaseAmount || t.subtotal >= o.minPurchaseAmount;
                      const amt =
                        o.offerType === "percentage"
                          ? Math.round((t.subtotal * o.discountValue) / 100)
                          : o.discountValue;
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
                          <Sparkles className="size-3 text-[#6302D1]" />
                          {o.name} (
                          {o.offerType === "percentage"
                            ? `${o.discountValue}%`
                            : m(o.discountValue)}
                          )
                        </Button>
                      );
                    })}
                </div>
              )}
          </div>
        )}

        {section === "note" && (
          <Input
            autoFocus
            className="animate-rise"
            placeholder="Add a note for this sale"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        )}

        {section === "customer" && (
          <div className="space-y-2 animate-rise">
            {newCust ? (
              <form
                className="space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newCust.name.trim()) return;
                  void addNewCustomer(newCust);
                }}
              >
                <Input
                  autoFocus
                  placeholder="Customer name"
                  value={newCust.name}
                  onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                />
                <Input
                  inputMode="tel"
                  placeholder="Phone (optional)"
                  value={newCust.phone}
                  onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    className="flex-1"
                    onClick={() => setNewCust(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="flex-1"
                    disabled={!newCust.name.trim() || savingCust}
                  >
                    {savingCust && <Loader2 className="animate-spin" />}
                    Add customer
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <div className="relative flex items-center">
                  <Search className="absolute left-3 size-4 text-muted-foreground pointer-events-none" />
                  <Input
                    autoFocus
                    className="pl-9 pr-8"
                    placeholder="Search name, phone number, or code..."
                    value={custQuery}
                    onChange={(e) => {
                      setCustQuery(e.target.value);
                      setCustIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (filteredCust.length > 0 && e.key === "ArrowDown") {
                        e.preventDefault();
                        setCustIdx((i) => Math.min(filteredCust.length - 1, i + 1));
                      } else if (filteredCust.length > 0 && e.key === "ArrowUp") {
                        e.preventDefault();
                        setCustIdx((i) => Math.max(0, i - 1));
                      } else if (e.key === "Enter" && filteredCust.length > 0) {
                        e.preventDefault();
                        const pick = filteredCust[Math.min(custIdx, filteredCust.length - 1)];
                        if (pick) linkCustomer(pick, false);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        if (custQuery) {
                          setCustQuery("");
                          setCustIdx(0);
                        } else {
                          setSection(null);
                        }
                      }
                    }}
                  />
                  {custQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustQuery("");
                        setCustIdx(0);
                      }}
                      className="absolute right-2.5 text-muted-foreground hover:text-foreground"
                      aria-label="Clear customer search"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                {customer && (
                  <button
                    type="button"
                    className="press flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs text-destructive hover:bg-secondary"
                    onClick={() => setCartCustomer(undefined)}
                  >
                    Remove {customer.name}
                    <X className="size-3.5" />
                  </button>
                )}
                <div className="max-h-48 overflow-y-auto">
                  <CustomerSuggestionList
                    items={filteredCust}
                    loading={customersQ.isFetching}
                    showPoints={entitlements.loyalty}
                    selectedId={cartCustomerId}
                    highlightedIndex={
                      custQuery.trim()
                        ? Math.min(custIdx, Math.max(0, filteredCust.length - 1))
                        : -1
                    }
                    query={custQuery}
                    m={m}
                    onSelect={(c) => linkCustomer(c, false)}
                    compact
                  />
                </div>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => setNewCust(prefillQuickCustomer(custQuery))}
                >
                  <UserPlus />
                  New customer
                </Button>
              </>
            )}
          </div>
        )}

        <div className="space-y-1 pt-1 text-sm tabular">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span>{m(t.subtotal)}</span>
          </div>
          {t.discount > 0 && (
            <div className="flex justify-between text-muted-foreground">
              <span>Discount</span>
              <span>−{m(t.discount)}</span>
            </div>
          )}
          <div className="flex items-baseline justify-between pt-1">
            <span className="font-medium">Total</span>
            <span className="text-2xl font-bold tracking-tight">{m(t.total)}</span>
          </div>
        </div>
        <Button size="xl" className="w-full" onClick={openCheckoutFlow}>
          Checkout
        </Button>
      </div>
    </div>
  );
}

function CustomerSuggestionList({
  items,
  loading,
  showPoints,
  selectedId,
  highlightedIndex = -1,
  query = "",
  m,
  onSelect,
  compact = false,
}: {
  items: Customer[];
  loading: boolean;
  showPoints: boolean;
  selectedId?: string | undefined;
  highlightedIndex?: number;
  query?: string;
  m: (n: number) => string;
  onSelect: (c: Customer) => void;
  compact?: boolean;
}) {
  if (loading && items.length === 0) {
    return (
      <div className="space-y-1.5" aria-label="Searching customers">
        {[0, 1].map((i) => (
          <div
            key={i}
            className={cn(
              "flex items-center justify-between gap-2 rounded-xl border border-border bg-surface",
              compact ? "px-3 py-2" : "px-3.5 py-2.5",
            )}
          >
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3 w-40" />
            </div>
            <Skeleton className="h-5 w-14 rounded-full" />
          </div>
        ))}
      </div>
    );
  }
  if (items.length === 0) return null;

  return (
    <div className="space-y-1.5">
      {items.map((c, idx) => {
        const owes = c.outstanding ?? 0;
        const shopOwes = c.changeOwed ?? 0;
        const pts = c.pointsBalance ?? 0;
        const active = idx === highlightedIndex && c.id !== selectedId;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelect(c)}
            className={cn(
              "press flex w-full items-start justify-between gap-2 rounded-xl border text-left transition-colors",
              compact ? "px-3 py-2" : "px-3.5 py-2.5",
              c.id === selectedId
                ? "border-primary bg-accent text-accent-foreground"
                : active
                  ? "border-primary/40 bg-secondary/70"
                  : "border-border bg-surface hover:bg-secondary/60",
            )}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold">
                  <HighlightText text={c.name} query={query} />
                </span>
                {c.customerCode && (
                  <span className="rounded bg-secondary px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
                    <HighlightText text={c.customerCode} query={query} />
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground truncate">
                <HighlightText text={c.phone ?? "No phone"} query={query} />
                {owes === 0 && shopOwes === 0 && " · No outstanding balance"}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              {showPoints && (
                <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[11px] font-semibold text-purple-900 tabular">
                  +{pts} pts
                </span>
              )}
              {owes > 0 && (
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800 tabular">
                  {m(owes)} due
                </span>
              )}
              {shopOwes > 0 && (
                <span className="rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-semibold text-[#6302D1] tabular">
                  Shop owes {m(shopOwes)}
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function Chip({
  active,
  onClick,
  icon: I,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string | undefined }>;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "press inline-flex h-9 max-w-[11rem] items-center gap-1.5 rounded-full border px-3 text-sm font-medium",
        active
          ? "border-primary/40 bg-accent text-accent-foreground"
          : "border-border bg-surface text-muted-foreground hover:text-foreground",
      )}
    >
      <I className="size-4 shrink-0" />
      <span className="truncate">{children}</span>
    </button>
  );
}

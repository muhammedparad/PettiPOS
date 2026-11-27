import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronUp,
  CloudOff,
  Minus,
  PackagePlus,
  Plus,
  ScanLine,
  Search,
  SearchX,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState } from "@/components/sello/AppShell";
import { CartPanel } from "@/components/sello/Cart";
import { SaleSuccess } from "@/components/sello/Receipt";
import { Scanner, useBarcodeWedge, useBarcodeLookup } from "@/components/sello/Scanner";
import {
  HighlightText,
  pushRecentSearch,
  readRecentSearches,
} from "@/components/sello/SmartSearch";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { availableStock, lineKey, stockLeft, unitPrice } from "@/lib/domain/cart";
import type { Product, Sale, Variant } from "@/lib/domain/types";
import { errorMessage } from "@/lib/errors";
import { useFilteredProducts, useMoney, useSession } from "@/lib/hooks/queries";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { formatQty, lineTotal } from "@/lib/money";
import { useCart } from "@/lib/state/cart";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sell")({
  head: () => ({
    meta: [
      { title: "Sell — PettiPOS" },
      { name: "description", content: "Pick products, build the cart and complete the sale." },
      { property: "og:title", content: "Sell — PettiPOS" },
      {
        property: "og:description",
        content: "Pick products, build the cart and complete the sale.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AppShell>
      <Sell />
    </AppShell>
  ),
});

function Sell() {
  const { shop } = useSession();
  const cart = useCart();
  const m = useMoney();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutReqId, setCheckoutReqId] = useState(0);
  const [scan, setScan] = useState(false);
  const [done, setDone] = useState<Sale | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [bump, setBump] = useState(0);
  const [picker, setPicker] = useState<Product | null>(null);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [recentQueries, setRecentQueries] = useState<string[]>(() => readRecentSearches("sell"));
  const search = useRef<HTMLInputElement>(null);
  const t = cart.totals;
  const debouncedQ = useDebounced(q, 200);
  const { list, products, categories, isLoading, error, refetch, complete, offline } =
    useFilteredProducts(q, cat, debouncedQ);
  const trackStock = !!shop?.trackStock;
  const lookup = useBarcodeLookup();

  useEffect(() => {
    setActiveIdx(-1);
  }, [q, cat]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input,textarea");
      if (e.key === "/" && !typing) {
        e.preventDefault();
        search.current?.focus();
      }
      if (e.key === "Escape" && typing === search.current) {
        setQ("");
        search.current?.blur();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const addToCart = (p: Product, v?: Variant): boolean => {
    const available = availableStock(p, v, trackStock);
    const inCart = cart.lines.find((l) => l.key === lineKey(p.id, v?.id))?.qty ?? 0;
    if (available !== undefined && inCart + 1 > available) {
      toast.error(
        available <= 0
          ? `${p.name}${v ? ` (${v.value})` : ""} is out of stock`
          : `Only ${formatQty(available)} left of ${p.name}${v ? ` (${v.value})` : ""}`,
      );
      return false;
    }
    cart.add(p, v);
    setFlash(p.id);
    setBump((b) => b + 1);
    setTimeout(() => setFlash((f) => (f === p.id ? null : f)), 450);
    return true;
  };
  const tap = (p: Product) => {
    if (q.trim().length >= 2) setRecentQueries(pushRecentSearch("sell", q));
    if (p.variants.length) setPicker(p);
    else addToCart(p);
  };

  // Barcode via search box (Enter), USB/Bluetooth keyboard scanners, or camera.
  const scanned = async (code: string) => {
    const hit = await lookup(code);
    if (hit) {
      if (hit.product.variants.length && !hit.variant) setPicker(hit.product);
      else addToCart(hit.product, hit.variant);
      return true;
    }
    toast.error(`No product with barcode “${code}”`);
    return false;
  };
  useBarcodeWedge((code) => void scanned(code), !!shop?.useBarcode && !done && !scan);

  if (done)
    return (
      <SaleSuccess
        sale={done}
        onNewSale={() => {
          setDone(null);
          setCartOpen(false);
          search.current?.focus();
        }}
      />
    );

  const qtyOf = (id: string) => cart.qtyOf(id);

  const adjustRecentQty = (
    key: string,
    productId: string,
    variantId: string | undefined,
    delta: number,
  ) => {
    const line = cart.lines.find((l) => l.key === key);
    if (!line) return;
    if (delta < 0) {
      if (line.qty <= 1) return;
      cart.setQty(key, line.qty - 1);
      return;
    }
    const prod = products.find((p) => p.id === productId);
    const variant = variantId ? prod?.variants.find((v) => v.id === variantId) : undefined;
    const available = prod ? availableStock(prod, variant, trackStock) : undefined;
    if (available !== undefined && line.qty + 1 > available) {
      toast.error(
        available <= 0
          ? `${line.name}${variant ? ` (${variant.value})` : ""} is out of stock`
          : `Only ${formatQty(available)} left of ${line.name}${variant ? ` (${variant.value})` : ""}`,
      );
      return;
    }
    cart.setQty(key, line.qty + 1);
  };

  const removeRecentLine = (key: string) => {
    const line = cart.lines.find((l) => l.key === key);
    if (!line) return;
    const { unavailable: _u, ...rest } = line;
    cart.setQty(key, 0);
    toast(`Removed ${line.name}`, {
      action: {
        label: "Undo",
        onClick: () => cart.restoreLine(rest),
      },
    });
  };

  const openDirectCheckout = () => {
    if (t.count === 0) return;
    setCheckoutReqId((n) => n + 1);
    if (typeof window !== "undefined" && !window.matchMedia("(min-width: 1024px)").matches) {
      setCartOpen(true);
    }
  };

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-20 space-y-3 border-b border-border bg-background/95 px-4 pb-3 pt-4 backdrop-blur md:px-6">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={search}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search products or scan barcode"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIdx((i) => (list.length ? Math.min(list.length - 1, i + 1) : -1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIdx((i) => Math.max(-1, i - 1));
                  } else if (e.key === "Enter") {
                    if (activeIdx >= 0 && list[activeIdx]) {
                      e.preventDefault();
                      tap(list[activeIdx]!);
                    } else if (q.trim()) {
                      e.preventDefault();
                      setRecentQueries(pushRecentSearch("sell", q));
                      void scanned(q.trim()).then((ok) => ok && setQ(""));
                    }
                  } else if (e.key === "Escape") {
                    setQ("");
                    setActiveIdx(-1);
                  }
                }}
                className="h-12 w-full rounded-xl border border-border bg-surface pl-10 pr-10 text-base shadow-soft outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
              {q ? (
                <button
                  onClick={() => setQ("")}
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:bg-secondary"
                  aria-label="Clear search"
                >
                  <X className="size-4" />
                </button>
              ) : (
                <kbd className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-xs text-muted-foreground lg:block">
                  /
                </kbd>
              )}
            </div>
            {shop?.useBarcode && (
              <Button
                variant="outline"
                className="size-12 rounded-xl"
                onClick={() => setScan(true)}
                aria-label="Scan barcode"
              >
                <ScanLine className="size-5" />
              </Button>
            )}
          </div>
          {!q && recentQueries.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] text-xs">
              <span className="shrink-0 text-muted-foreground">Recent:</span>
              {recentQueries.map((term) => (
                <button
                  key={term}
                  type="button"
                  onClick={() => setQ(term)}
                  className="shrink-0 rounded-full border border-border bg-surface px-2.5 py-0.5 text-muted-foreground hover:text-foreground"
                >
                  {term}
                </button>
              ))}
            </div>
          )}
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] md:-mx-6 md:px-6">
            {[{ id: null, name: "All" }, ...categories].map((c) => (
              <button
                key={c.id ?? "all"}
                onClick={() => setCat(c.id)}
                aria-pressed={cat === c.id}
                className={cn(
                  "press h-9 shrink-0 rounded-full border px-4 text-sm font-medium",
                  cat === c.id
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-surface text-muted-foreground hover:text-foreground",
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 space-y-4 p-4 pb-28 md:p-6 lg:pb-6">
          {offline && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CloudOff className="size-3.5" />
              Offline — showing saved products. Sales will sync when you're back online.
            </p>
          )}

          {/* Recent Scanned Products Panel (synced directly to current Cart state) */}
          <section
            aria-label="Recent scanned products"
            className="rounded-2xl border border-border bg-surface p-3.5 shadow-soft"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Recent scanned {t.count > 0 && `· ${t.count} in cart`}
                </p>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="text-sm font-bold tabular">{m(t.total)}</span>
                <Button
                  type="button"
                  size="sm"
                  disabled={t.count === 0}
                  onClick={openDirectCheckout}
                  className="h-9 rounded-xl px-3.5"
                >
                  Checkout
                  <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </div>

            {cart.recentLines.length === 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Scanned products will appear here.
              </p>
            ) : (
              <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                {cart.recentLines.map((l) => (
                  <div
                    key={l.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/60 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium leading-tight">
                        {l.name}
                        {l.variantLabel && (
                          <span className="text-xs font-normal text-muted-foreground">
                            {" "}
                            · {l.variantLabel}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground tabular">
                        {m(l.price)} × {formatQty(l.qty)} ={" "}
                        <span className="font-semibold text-foreground">
                          {m(lineTotal(l.price, l.qty))}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <div className="flex items-center rounded-lg border border-border bg-surface">
                        <button
                          type="button"
                          disabled={l.qty <= 1}
                          onClick={() => adjustRecentQty(l.key, l.productId, l.variantId, -1)}
                          className="press grid size-8 place-items-center text-muted-foreground hover:text-foreground disabled:opacity-35 disabled:cursor-not-allowed"
                          aria-label={`Decrease quantity of ${l.name}`}
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="w-6 text-center text-xs font-semibold tabular">
                          {formatQty(l.qty)}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustRecentQty(l.key, l.productId, l.variantId, 1)}
                          className="press grid size-8 place-items-center text-muted-foreground hover:text-foreground"
                          aria-label={`Increase quantity of ${l.name}`}
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeRecentLine(l.key)}
                        className="press grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                        aria-label={`Remove ${l.name}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {isLoading ? (
            <div
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
              aria-busy="true"
              aria-label="Loading products"
            >
              {Array.from({ length: 8 }, (_, i) => (
                <div
                  key={i}
                  className="flex min-h-28 flex-col justify-between rounded-2xl border border-border bg-surface p-4 shadow-soft"
                >
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-5 w-1/3" />
                </div>
              ))}
            </div>
          ) : error && !products.length ? (
            <EmptyState
              icon={SearchX}
              title="Couldn't load products"
              text={errorMessage(error)}
              action={
                <Button variant="outline" onClick={() => refetch()}>
                  Try again
                </Button>
              }
            />
          ) : complete && products.length === 0 ? (
            <EmptyState
              icon={PackagePlus}
              title="No products yet"
              text="Your products will appear here once added."
              action={
                <Button asChild>
                  <Link to="/products" search={{ new: "" }}>
                    + Add your first product
                  </Link>
                </Button>
              }
            />
          ) : list.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No results"
              text={q ? `Nothing matches “${q}”.` : "No products in this category."}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setQ("");
                      setCat(null);
                    }}
                  >
                    Show all products
                  </Button>
                  {q.trim() && (
                    <Button asChild>
                      <Link to="/products" search={{ new: q.trim() }}>
                        Add “{q.trim()}”
                      </Link>
                    </Button>
                  )}
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {list.map((p, idx) => {
                const qty = qtyOf(p.id);
                const left = stockLeft(p, trackStock);
                const out = left !== undefined && left <= 0;
                const isSelected = idx === activeIdx;
                return (
                  <button
                    key={p.id}
                    onClick={() => tap(p)}
                    disabled={out}
                    className={cn(
                      "press relative flex min-h-28 flex-col justify-between rounded-2xl border bg-surface p-4 text-left shadow-soft hover:border-muted-foreground/30 disabled:opacity-50",
                      qty > 0
                        ? "border-primary/50 ring-1 ring-primary/30"
                        : isSelected
                          ? "border-[#6302D1] ring-2 ring-[#6302D1]/30"
                          : "border-border",
                      flash === p.id && "bg-accent",
                    )}
                  >
                    <span className="line-clamp-2 pr-6 text-sm font-medium leading-snug">
                      <HighlightText text={p.name} query={q} />
                    </span>
                    <span className="mt-3 flex items-end justify-between gap-2">
                      <span className="text-base font-semibold tabular">{m(p.price)}</span>
                      {left !== undefined && (
                        <span
                          className={cn(
                            "text-xs",
                            left <= 3 ? "text-destructive" : "text-muted-foreground",
                          )}
                        >
                          {out ? "Out of stock" : `${formatQty(left)} left`}
                        </span>
                      )}
                    </span>
                    {qty > 0 && (
                      <span
                        key={qty}
                        className="absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground animate-pop"
                      >
                        {qty}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Desktop / tablet-landscape cart */}
      <aside className="sticky top-0 hidden h-screen w-[380px] shrink-0 border-l border-border bg-surface lg:block xl:w-[420px]">
        <CartPanel onComplete={setDone} checkoutRequestId={checkoutReqId} />
      </aside>

      {/* Mobile/tablet sticky summary */}
      {cart.lines.length > 0 && !cartOpen && (
        <button
          onClick={() => setCartOpen(true)}
          key={bump}
          className="press fixed inset-x-3 bottom-[4.75rem] z-30 flex h-14 items-center justify-between rounded-2xl bg-foreground px-5 text-background shadow-pop animate-bump md:bottom-4 md:left-24 lg:hidden"
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <span className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
              {t.count}
            </span>
            View cart
          </span>
          <span className="flex items-center gap-2 font-semibold tabular">
            {m(t.total)}
            <ChevronUp className="size-4" />
          </span>
        </button>
      )}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-surface animate-rise md:left-auto md:w-[440px] md:border-l md:border-border md:shadow-pop lg:hidden">
          <CartPanel
            onClose={() => setCartOpen(false)}
            onComplete={(s) => {
              setCartOpen(false);
              setDone(s);
            }}
            checkoutRequestId={checkoutReqId}
          />
        </div>
      )}
      {scan && (
        <Scanner
          onClose={() => setScan(false)}
          onFound={(hit) => {
            if (hit.product.variants.length && !hit.variant) {
              setPicker(hit.product);
              return true;
            }
            return addToCart(hit.product, hit.variant);
          }}
        />
      )}

      {/* Option picker for products with variants (e.g. size / colour) */}
      <Sheet open={!!picker} onOpenChange={(o) => !o && setPicker(null)}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border p-5">
            <SheetTitle>{picker?.name}</SheetTitle>
          </SheetHeader>
          {picker && (
            <div className="grid flex-1 grid-cols-2 content-start gap-3 overflow-y-auto p-5">
              {picker.variants.map((v) => {
                const available = availableStock(picker, v, trackStock);
                const vOut = available !== undefined && available <= 0;
                const inCart = cart.lines.find((l) => l.key === lineKey(picker.id, v.id))?.qty ?? 0;
                return (
                  <button
                    key={v.id}
                    disabled={vOut}
                    onClick={() => {
                      addToCart(picker, v);
                      setPicker(null);
                    }}
                    className={cn(
                      "press relative flex min-h-20 flex-col justify-between rounded-2xl border bg-surface p-4 text-left shadow-soft hover:border-muted-foreground/30 disabled:opacity-50",
                      inCart > 0 ? "border-primary/50 ring-1 ring-primary/30" : "border-border",
                    )}
                  >
                    <span className="line-clamp-2 pr-6 text-sm font-medium leading-snug">
                      {v.value}
                    </span>
                    <span className="mt-2 flex items-end justify-between gap-2">
                      <span className="text-base font-semibold tabular">
                        {m(unitPrice(picker, v))}
                      </span>
                      {available !== undefined && (
                        <span
                          className={cn(
                            "text-xs",
                            available <= 3 ? "text-destructive" : "text-muted-foreground",
                          )}
                        >
                          {vOut ? "Out of stock" : `${formatQty(available)} left`}
                        </span>
                      )}
                    </span>
                    {inCart > 0 && (
                      <span className="absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                        {inCart}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cartTotals, lineKey, refreshLines, unitPrice, type CartLine } from "@/lib/domain/cart";
import type { Product, SaleCustomer, Variant } from "@/lib/domain/types";
import { useCatalog, useSession } from "@/lib/hooks/queries";
import { newId } from "@/lib/id";

// Draft cart: client-only until checkout. It persists across navigation (context) and,
// for the lines/discount/note only, across reloads (localStorage, non-sensitive). The
// selected customer is kept in memory only.

type Persisted = { lines: CartLine[]; recentKeys: string[]; discount: number; note: string };
type CartSnapshot = {
  lines: CartLine[];
  recentKeys?: string[];
  discount: number;
  note: string;
  customer?: SaleCustomer | undefined;
};
type Ctx = {
  lines: (CartLine & { unavailable: boolean })[];
  /** Up to 2 most recently added/scanned distinct products, newest first. */
  recentLines: (CartLine & { unavailable: boolean })[];
  discount: number;
  note: string;
  customer: SaleCustomer | undefined;
  totals: ReturnType<typeof cartTotals>;
  /** Stable id for this checkout attempt: retries reuse it, so a sale is never created twice. */
  transactionId: string;
  add: (product: Product, variant?: Variant) => void;
  setQty: (key: string, qty: number) => void;
  restoreLine: (line: CartLine) => void;
  clearCart: () => void;
  restoreSnapshot: (snapshot: CartSnapshot) => void;
  setDiscount: (n: number) => void;
  setCustomer: (c: SaleCustomer | undefined) => void;
  setNote: (s: string) => void;
  qtyOf: (productId: string) => number;
};

const CartCtx = createContext<Ctx | null>(null);
const storageKey = (shopId: string) => `sello-cart-v2:${shopId}`;

export function CartProvider({ children }: { children: ReactNode }) {
  const { shop } = useSession();
  const { byId, complete } = useCatalog();
  const shopId = shop?.id;
  const [state, setState] = useState<Persisted>({
    lines: [],
    recentKeys: [],
    discount: 0,
    note: "",
  });
  const [customer, setCustomer] = useState<SaleCustomer | undefined>(undefined);
  const [transactionId, setTransactionId] = useState(() => newId());
  const loadedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!shopId || loadedFor.current === shopId) return;
    loadedFor.current = shopId;
    try {
      const raw = localStorage.getItem(storageKey(shopId));
      const parsed = raw ? (JSON.parse(raw) as Persisted) : null;
      setState(
        parsed && Array.isArray(parsed.lines)
          ? {
              lines: parsed.lines,
              recentKeys: Array.isArray(parsed.recentKeys) ? parsed.recentKeys : [],
              discount: Number(parsed.discount) || 0,
              note: String(parsed.note ?? ""),
            }
          : { lines: [], recentKeys: [], discount: 0, note: "" },
      );
    } catch {
      setState({ lines: [], recentKeys: [], discount: 0, note: "" });
    }
    setCustomer(undefined);
  }, [shopId]);

  useEffect(() => {
    if (!shopId || loadedFor.current !== shopId) return;
    try {
      if (state.lines.length || state.note || state.discount)
        localStorage.setItem(storageKey(shopId), JSON.stringify(state));
      else localStorage.removeItem(storageKey(shopId));
    } catch {
      /* storage full or blocked — the cart still works in memory */
    }
  }, [state, shopId]);

  const add = useCallback((p: Product, v?: Variant) => {
    const key = lineKey(p.id, v?.id);
    setState((s) => {
      const ex = s.lines.find((l) => l.key === key);
      const lines = ex
        ? s.lines.map((l) => (l.key === key ? { ...l, qty: l.qty + 1 } : l))
        : [
            ...s.lines,
            {
              key,
              productId: p.id,
              variantId: v?.id,
              qty: 1,
              name: p.name,
              variantLabel: v?.value,
              price: unitPrice(p, v),
            },
          ];
      const baseRecent = s.recentKeys ?? s.lines.map((l) => l.key).reverse();
      const recentKeys = [key, ...baseRecent.filter((k) => k !== key)];
      return { ...s, lines, recentKeys };
    });
  }, []);

  const setQty = useCallback((key: string, qty: number) => {
    setState((s) => ({
      ...s,
      lines:
        qty <= 0
          ? s.lines.filter((l) => l.key !== key)
          : s.lines.map((l) => (l.key === key ? { ...l, qty } : l)),
      recentKeys: qty <= 0 ? s.recentKeys.filter((k) => k !== key) : s.recentKeys,
    }));
  }, []);

  const restoreLine = useCallback((line: CartLine) => {
    setState((s) => {
      const existing = s.lines.find((l) => l.key === line.key);
      const baseRecent = s.recentKeys ?? s.lines.map((l) => l.key).reverse();
      return {
        ...s,
        lines: existing
          ? s.lines.map((l) => (l.key === line.key ? { ...l, qty: l.qty + line.qty } : l))
          : [...s.lines, line],
        recentKeys: [line.key, ...baseRecent.filter((k) => k !== line.key)],
      };
    });
  }, []);

  const clearCart = useCallback(() => {
    setState({ lines: [], recentKeys: [], discount: 0, note: "" });
    setCustomer(undefined);
    setTransactionId(newId());
  }, []);

  const restoreSnapshot = useCallback((snapshot: CartSnapshot) => {
    setState({
      lines: snapshot.lines,
      recentKeys: snapshot.recentKeys ?? snapshot.lines.map((l) => l.key).reverse(),
      discount: snapshot.discount,
      note: snapshot.note,
    });
    setCustomer(snapshot.customer);
    setTransactionId(newId());
  }, []);

  const value = useMemo<Ctx>(() => {
    const lines = refreshLines(state.lines, complete ? byId : null);
    const byKey = new Map(lines.map((l) => [l.key, l]));
    const orderedKeys = [...(state.recentKeys ?? []), ...[...lines].reverse().map((l) => l.key)];
    const recentLines: (CartLine & { unavailable: boolean })[] = [];
    const seenProducts = new Set<string>();
    for (const key of orderedKeys) {
      const line = byKey.get(key);
      if (!line || line.unavailable || seenProducts.has(line.productId)) continue;
      seenProducts.add(line.productId);
      recentLines.push(line);
      if (recentLines.length >= 2) break;
    }
    const totals = cartTotals(
      lines.filter((l) => !l.unavailable),
      state.discount,
    );
    return {
      lines,
      recentLines,
      discount: state.discount,
      note: state.note,
      customer,
      totals,
      transactionId,
      add,
      setQty,
      restoreLine,
      clearCart,
      restoreSnapshot,
      setDiscount: (n) =>
        setState((s) => ({ ...s, discount: Math.max(0, Number.isFinite(n) ? n : 0) })),
      setCustomer,
      setNote: (note) => setState((s) => ({ ...s, note })),
      qtyOf: (productId) =>
        state.lines.filter((l) => l.productId === productId).reduce((a, l) => a + l.qty, 0),
    };
  }, [
    state,
    customer,
    transactionId,
    byId,
    complete,
    add,
    setQty,
    restoreLine,
    clearCart,
    restoreSnapshot,
  ]);

  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart() {
  const c = useContext(CartCtx);
  if (!c) throw new Error("useCart outside CartProvider");
  return c;
}

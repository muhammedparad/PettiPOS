import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  keepPreviousData,
  type QueryClient,
} from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { errorCode, isRetryable } from "@/lib/errors";
import type { Category, Paged, PaymentMethod, Product } from "@/lib/domain/types";
import { getKV } from "@/lib/offline/kv";
import {
  loadCategories,
  loadProducts,
  saveCategories,
  saveProducts,
} from "@/lib/offline/catalog-cache";
import {
  authService,
  categoryService,
  customerService,
  platformService,
  productService,
  reportService,
  salesService,
  setServiceRuntimeContext,
  stockService,
  type SessionInfo,
} from "@/lib/services";
import { resolveEntitlements } from "@/lib/domain/entitlements";
import { money } from "@/lib/money";

/** Catalogues up to this size are loaded whole and filtered instantly on the device. */
export const CATALOG_LIMIT = 1000;
export const PAGE_SIZE = 50;

export const qk = {
  session: ["session"] as const,
  accountContext: ["accountContext"] as const,
  publicPlans: ["publicPlans"] as const,
  products: (shopId?: string) => ["products", shopId] as const,
  productSearch: (shopId: string | undefined, q: string, cat: string | null) =>
    ["products", shopId, "search", q, cat] as const,
  categories: (shopId?: string) => ["categories", shopId] as const,
  customers: (shopId: string | undefined, q: string) => ["customers", shopId, q] as const,
  customer: (id: string) => ["customer", id] as const,
  sales: (shopId: string | undefined, f: object) => ["sales", shopId, f] as const,
  sale: (id: string) => ["sale", id] as const,
  summary: (shopId: string | undefined, date: string) => ["summary", shopId, date] as const,
  stock: (productId: string) => ["stock", productId] as const,
  productStats: (productId: string) => ["productStats", productId] as const,
};

// ---------------------------------------------------------------------------
// Session & shop context
// ---------------------------------------------------------------------------
export type SessionStatus = "loading" | "signedOut" | "needsShop" | "ready" | "error";

export function useSession() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: qk.session,
    queryFn: authService.session,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: true,
    retry: (n, e) => isRetryable(e) && n < 2,
  });
  const data = q.data;
  const ctxQ = useQuery({
    queryKey: qk.accountContext,
    queryFn: async () => {
      const ctx = await platformService.accountContext();
      const effectiveId =
        ctx?.membership?.shop.id ??
        (ctx?.profile.approvalStatus === "pending" && !ctx.profile.isSuperAdmin
          ? `pending-preview-${ctx.profile.userId}`
          : undefined);
      setServiceRuntimeContext(effectiveId, ctx);
      return ctx;
    },
    enabled: !!data?.user,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const pendingPreviewShop = useMemo(() => {
    const u = data?.user;
    const ctx = ctxQ.data;
    if (!u || data?.membership) return null;
    if (ctx?.profile.approvalStatus !== "pending" || ctx.profile.isSuperAdmin) return null;
    const previewShop = {
      id: `pending-preview-${u.id}`,
      name: "Preview Shop",
      shopType: "retail",
      currency: "INR",
      language: "English",
      timezone: "Asia/Kolkata",
      trackStock: true,
      useBarcode: true,
      defaultPayment: "cash" as const,
      receiptSettings: {},
    };
    setServiceRuntimeContext(previewShop.id, ctx);
    return previewShop;
  }, [data?.user, data?.membership, ctxQ.data]);

  const effectiveMembership =
    data?.membership ??
    (pendingPreviewShop ? { role: "owner" as const, shop: pendingPreviewShop } : null);

  const status: SessionStatus = data
    ? !data.user
      ? "signedOut"
      : !effectiveMembership
        ? "needsShop"
        : "ready"
    : q.isError
      ? "error"
      : "loading";
  const setSession = useCallback((s: SessionInfo) => qc.setQueryData(qk.session, s), [qc]);
  return {
    status,
    user: data?.user ?? null,
    membership: effectiveMembership,
    shop: effectiveMembership?.shop ?? null,
    isPendingPreview: !!pendingPreviewShop,
    error: q.error,
    refetch: q.refetch,
    setSession,
  };
}

export function usePublicPlans() {
  return useQuery({
    queryKey: qk.publicPlans,
    queryFn: platformService.publicPlans,
    staleTime: 60_000,
  });
}

export function useAccountContext(enabled = true) {
  return useQuery({
    queryKey: qk.accountContext,
    queryFn: async () => {
      const ctx = await platformService.accountContext();
      const effectiveId =
        ctx?.membership?.shop.id ??
        (ctx?.profile.approvalStatus === "pending" && !ctx.profile.isSuperAdmin
          ? `pending-preview-${ctx.profile.userId}`
          : undefined);
      setServiceRuntimeContext(effectiveId, ctx);
      return ctx;
    },
    enabled,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useEntitlements() {
  const { status } = useSession();
  const { data: ctx } = useAccountContext(status !== "signedOut" && status !== "loading");
  return useMemo(() => resolveEntitlements(ctx), [ctx]);
}

export function useMoney() {
  const { shop } = useSession();
  const currency = shop?.currency ?? "INR";
  return useCallback((n: number) => money(n, currency), [currency]);
}

// ---------------------------------------------------------------------------
// Catalogue (products + categories) with offline fallback
// ---------------------------------------------------------------------------
type CatalogData = Paged<Product> & { offline?: boolean };

export function useCatalog() {
  const { shop } = useSession();
  const shopId = shop?.id;
  const products = useQuery({
    queryKey: qk.products(shopId),
    enabled: !!shopId,
    queryFn: async (): Promise<CatalogData> => {
      const kv = getKV();
      try {
        const r = await productService.list({ limit: CATALOG_LIMIT });
        void saveProducts(kv, shopId!, r).catch(() => undefined);
        return r;
      } catch (e) {
        const cached = errorCode(e) === "NETWORK" ? await loadProducts(kv, shopId!) : undefined;
        if (cached) return { ...cached, offline: true };
        throw e;
      }
    },
  });
  const categories = useQuery({
    queryKey: qk.categories(shopId),
    enabled: !!shopId,
    queryFn: async (): Promise<Category[]> => {
      const kv = getKV();
      try {
        const r = await categoryService.list();
        void saveCategories(kv, shopId!, r).catch(() => undefined);
        return r;
      } catch (e) {
        const cached = errorCode(e) === "NETWORK" ? await loadCategories(kv, shopId!) : undefined;
        if (cached) return cached;
        throw e;
      }
    },
  });
  const items = products.data?.items;
  const byId = useMemo(() => new Map((items ?? []).map((p) => [p.id, p])), [items]);
  return {
    products: items ?? [],
    total: products.data?.total ?? 0,
    /** True when the whole catalogue is loaded (search/filter on the device). */
    complete: !!products.data && products.data.total <= products.data.items.length,
    offline: !!products.data?.offline,
    byId,
    categories: categories.data ?? [],
    isLoading: products.isLoading || (!shopId && !products.data),
    error: products.error ?? categories.error,
    refetch: () => Promise.all([products.refetch(), categories.refetch()]),
  };
}

/** Server-side search, used only when the catalogue is too large to load whole. */
export function useProductSearch(q: string, cat: string | null, enabled: boolean) {
  const { shop } = useSession();
  return useQuery({
    queryKey: qk.productSearch(shop?.id, q, cat),
    enabled: enabled && !!shop,
    placeholderData: keepPreviousData,
    queryFn: () =>
      productService.list({
        ...(q ? { search: q } : {}),
        ...(cat ? { categoryId: cat } : {}),
        limit: 200,
      }),
  });
}

/** Filter + search used by Sell and Products (local when complete, server otherwise). */
export function useFilteredProducts(q: string, cat: string | null, debouncedQ: string) {
  const catalog = useCatalog();
  const remote = useProductSearch(
    debouncedQ.trim(),
    cat,
    !catalog.complete && !catalog.isLoading && !catalog.error,
  );
  const list = useMemo(() => {
    if (!catalog.complete) return remote.data?.items ?? [];
    const needle = q.trim().toLowerCase();
    return catalog.products.filter(
      (p) =>
        (!cat || p.categoryId === cat) &&
        (!needle ||
          p.name.toLowerCase().includes(needle) ||
          p.barcode === q.trim() ||
          p.variants.some((v) => v.barcode === q.trim())),
    );
  }, [catalog.complete, catalog.products, remote.data, q, cat]);
  return { ...catalog, list, searching: !catalog.complete && remote.isFetching };
}

// ---------------------------------------------------------------------------
// Customers, sales, summary, stock
// ---------------------------------------------------------------------------
export function useCustomers(q: string) {
  const { shop } = useSession();
  return useInfiniteQuery({
    queryKey: qk.customers(shop?.id, q),
    enabled: !!shop,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      customerService.list({ ...(q ? { search: q } : {}), limit: PAGE_SIZE, offset: pageParam }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((a, p) => a + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
}

export function useCustomer(id: string | null) {
  return useQuery({
    queryKey: qk.customer(id ?? ""),
    enabled: !!id,
    queryFn: () => customerService.get(id!),
  });
}

export type SalesFilters = {
  search: string;
  range: "all" | "today" | "week";
  payment: PaymentMethod | "all";
};

export function useSales(f: SalesFilters) {
  const { shop } = useSession();
  return useInfiniteQuery({
    queryKey: qk.sales(shop?.id, f),
    enabled: !!shop,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      salesService.list({
        ...(f.search ? { search: f.search } : {}),
        range: f.range,
        ...(f.payment !== "all" ? { payment: f.payment } : {}),
        limit: PAGE_SIZE,
        offset: pageParam,
      }),
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((a, p) => a + p.items.length, 0);
      return loaded < last.total ? loaded : undefined;
    },
  });
}

export function useSale(id: string | null) {
  return useQuery({
    queryKey: qk.sale(id ?? ""),
    enabled: !!id,
    queryFn: () => salesService.get(id!),
  });
}

export function useDailySummary(date = "today") {
  const { shop } = useSession();
  return useQuery({
    queryKey: qk.summary(shop?.id, date),
    enabled: !!shop,
    refetchInterval: 60_000,
    queryFn: () => reportService.dailySummary(date === "today" ? undefined : date),
  });
}

export function useStockMovements(productId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: qk.stock(productId ?? ""),
    enabled: enabled && !!productId,
    queryFn: () => stockService.movements(productId!),
  });
}

export function useProductStats(productId: string | undefined) {
  return useQuery({
    queryKey: qk.productStats(productId ?? ""),
    enabled: !!productId,
    queryFn: () => productService.stats(productId!),
  });
}

// ---------------------------------------------------------------------------
// Cache invalidation after mutations
// ---------------------------------------------------------------------------
export function invalidateAfterSale(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ["products"] }),
    qc.invalidateQueries({ queryKey: ["sales"] }),
    qc.invalidateQueries({ queryKey: ["sale"] }),
    qc.invalidateQueries({ queryKey: ["customers"] }),
    qc.invalidateQueries({ queryKey: ["customer"] }),
    qc.invalidateQueries({ queryKey: ["business"] }),
    qc.invalidateQueries({ queryKey: ["summary"] }),
    qc.invalidateQueries({ queryKey: ["stock"] }),
    qc.invalidateQueries({ queryKey: ["productStats"] }),
  ]);
}

export function invalidateCatalog(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ["products"] }),
    qc.invalidateQueries({ queryKey: ["categories"] }),
    qc.invalidateQueries({ queryKey: ["stock"] }),
    qc.invalidateQueries({ queryKey: ["productStats"] }),
  ]);
}

export function invalidateCustomers(qc: QueryClient) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: ["customers"] }),
    qc.invalidateQueries({ queryKey: ["customer"] }),
    qc.invalidateQueries({ queryKey: ["business"] }),
  ]);
}

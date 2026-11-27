// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { CartProvider } from "@/lib/state/cart";
import { resolveEntitlements } from "@/lib/domain/entitlements";
import type { AccountContext, Category, Product, Sale, Shop } from "@/lib/domain/types";
import { findByBarcode } from "@/lib/domain/cart";

// ---------------------------------------------------------------------------
// Test harness mocks (mirrors actual CartProvider, localPosStore & Scanner)
// ---------------------------------------------------------------------------
const toastMocks = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  call: vi.fn(),
}));

vi.mock("sonner", () => {
  const fn = (...args: unknown[]) => toastMocks.call(...args);
  fn.success = toastMocks.success;
  fn.error = toastMocks.error;
  fn.info = toastMocks.info;
  return { toast: fn };
});

const routerMocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  search: {} as Record<string, string | undefined>,
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: { component: React.ComponentType }) => ({
    options: opts,
    useSearch: () => routerMocks.search,
  }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
  useNavigate: () => routerMocks.navigate,
  useRouterState: ({ select }: { select: (s: { location: { pathname: string } }) => string }) =>
    select({ location: { pathname: "/sell" } }),
}));

vi.mock("@/components/sello/AppShell", () => ({
  AppShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  PageHeader: ({
    title,
    subtitle,
    action,
  }: {
    title: string;
    subtitle?: string;
    action?: ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
      {action}
    </header>
  ),
  EmptyState: ({ title, text, action }: { title: string; text?: string; action?: ReactNode }) => (
    <div>
      <p>{title}</p>
      {text && <p>{text}</p>}
      {action}
    </div>
  ),
}));

vi.mock("@/components/sello/Scanner", () => ({
  Scanner: ({
    onFound,
    onCapture,
    onClose,
    title,
  }: {
    onFound?: (hit: { product: Product; variant?: undefined }) => boolean | void;
    onCapture?: (code: string) => Promise<void> | void;
    onClose: () => void;
    title?: string;
  }) => {
    const emit = async (code: string) => {
      if (onCapture) {
        await onCapture(code);
        return;
      }
      const p = state.products.find((x) => x.barcode === code);
      if (p) onFound?.({ product: p });
      else toastMocks.error(`No product with barcode “${code}”`);
    };
    return (
      <div data-testid="mock-scanner">
        <p>{title ?? "Scan barcode"}</p>
        <button type="button" onClick={() => void emit("4006381333931")}>
          MockScanNew
        </button>
        <button type="button" onClick={() => void emit("8901030875236")}>
          MockScanA
        </button>
        <button type="button" onClick={() => void emit("0012345678905")}>
          MockScanUpcZero
        </button>
        <button type="button" onClick={onClose}>
          CloseScanner
        </button>
      </div>
    );
  },
  useBarcodeLookup: () => async (code: string) => findByBarcode(state.products, code),
  useBarcodeWedge: (onScan: (code: string) => void, enabled: boolean) => {
    if (typeof window !== "undefined") {
      (window as unknown as { __TEST_WEDGE__?: ((c: string) => void) | undefined }).__TEST_WEDGE__ =
        enabled ? onScan : undefined;
    }
  },
}));

const SHOP: Shop = {
  id: "shop-test-1",
  name: "Petti Test Shop",
  shopType: "retail",
  currency: "INR",
  language: "English",
  timezone: "Asia/Kolkata",
  trackStock: true,
  useBarcode: true,
  defaultPayment: "cash",
  receiptSettings: {},
};

const state = vi.hoisted(() => ({
  products: [] as Product[],
  categories: [] as Category[],
  tier: "pro" as "free" | "pro" | "business",
  completeCount: 0,
  completedSales: [] as Sale[],
}));

const servicesMocks = vi.hoisted(() => ({
  saveProduct: vi.fn(
    async (input: {
      product: {
        id?: string;
        name: string;
        price: number;
        categoryId?: string;
        barcode?: string;
        stock?: number;
        costPrice?: number;
        unit?: string;
      };
    }) => {
      const barcode = input.product.barcode?.trim() || undefined;
      const dup = barcode
        ? state.products.find((p) => p.barcode === barcode && p.id !== input.product.id)
        : undefined;
      if (dup) {
        const err = new Error("Another product already uses this barcode.") as Error & {
          code: string;
          details: { field: string };
        };
        err.code = "DUPLICATE_BARCODE";
        err.details = { field: "barcode" };
        throw err;
      }
      const created: Product = {
        id: input.product.id ?? `prod-${state.products.length + 1}`,
        name: input.product.name,
        price: input.product.price,
        costPrice: input.product.costPrice,
        categoryId: input.product.categoryId,
        barcode,
        stock: input.product.stock,
        trackStock: input.product.stock !== undefined,
        unit: input.product.unit ?? "pcs",
        active: true,
        variants: [],
      };
      const idx = state.products.findIndex((p) => p.id === created.id);
      if (idx >= 0) state.products[idx] = created;
      else state.products = [created, ...state.products];
      return created;
    },
  ),
  createCategory: vi.fn(async (name: string) => {
    const c = { id: `cat-${state.categories.length + 1}`, name };
    state.categories = [...state.categories, c];
    return c;
  }),
  checkoutComplete: vi.fn(async () => {
    state.completeCount += 1;
    const sale: Sale = {
      id: `sale-${state.completeCount}`,
      number: 100 + state.completeCount,
      date: new Date().toISOString(),
      lines: [],
      subtotal: 100,
      discount: 0,
      total: 100,
      payment: "cash",
      paidAmount: 100,
      refundedAmount: 0,
      outstandingAmount: 0,
      status: "completed",
      paymentStatus: "paid",
      payments: [],
    };
    state.completedSales.push(sale);
    return sale;
  }),
}));

vi.mock("@/lib/services", () => ({
  productService: {
    findByBarcode: async (code: string) => {
      const h = findByBarcode(state.products, code);
      return h ? { product: h.product, variantId: h.variant?.id } : null;
    },
    save: (input: Parameters<typeof servicesMocks.saveProduct>[0]) =>
      servicesMocks.saveProduct(input),
    remove: vi.fn(),
  },
  categoryService: {
    create: (name: string) => servicesMocks.createCategory(name),
    rename: vi.fn(),
    remove: vi.fn(),
  },
  importExportService: { exportProducts: vi.fn(), importProducts: vi.fn() },
  checkoutService: { checkout: () => servicesMocks.checkoutComplete() },
  businessService: {
    loyaltySettings: vi.fn().mockResolvedValue({ enabled: false }),
    offers: vi.fn().mockResolvedValue([]),
  },
  customerService: { create: vi.fn() },
}));

vi.mock("@/lib/state/offline", () => ({
  useOffline: () => ({
    online: true,
    pending: [],
    syncing: false,
    enqueue: vi.fn(),
    syncNow: vi.fn(),
  }),
}));

vi.mock("@/lib/hooks/queries", async () => {
  const actual = await vi.importActual<typeof import("@/lib/hooks/queries")>("@/lib/hooks/queries");
  const accCtx = (tier: "free" | "pro" | "business"): AccountContext => ({
    profile: {
      userId: "u1",
      email: "owner@petti.test",
      fullName: "Owner",
      approvalStatus: "approved",
      isSuperAdmin: false,
    },
    membership: { role: "owner", shop: SHOP },
    subscription: {
      id: "sub-1",
      shopId: SHOP.id,
      planId: "plan-1",
      status: tier === "free" ? "free" : "active",
      currentPeriodStart: new Date().toISOString(),
      plan: {
        id: "plan-1",
        slug: tier === "free" ? "starter-free" : tier,
        name: tier === "free" ? "Starter Free" : tier === "pro" ? "Pro" : "Business",
        description: "",
        priceAmount: tier === "free" ? 0 : tier === "pro" ? 499 : 799,
        currency: "INR",
        billingCycle: tier === "free" ? "free" : "monthly",
        trialDays: 14,
        features: [],
        limits: {
          tier,
          storage_mode: tier === "free" ? "local" : "cloud",
          max_products: tier === "free" ? 10 : tier === "pro" ? 2500 : -1,
          max_monthly_sales: -1,
          max_staff: 1,
        },
        isActive: true,
        isPublic: true,
        sortOrder: 1,
      },
    },
  });
  return {
    ...actual,
    useSession: () => ({ status: "ready", shop: SHOP, user: { id: "u1", name: "Owner" } }),
    useEntitlements: () => resolveEntitlements(accCtx(state.tier)),
    useMoney: () => (n: number) => `₹${n}`,
    useCatalog: () => ({
      products: state.products,
      categories: state.categories,
      byId: new Map(state.products.map((p) => [p.id, p])),
      complete: true,
      isLoading: false,
      error: null,
    }),
    useFilteredProducts: (q: string) => ({
      list: state.products.filter(
        (p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.barcode === q.trim(),
      ),
      products: state.products,
      categories: state.categories,
      total: state.products.length,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
      complete: true,
    }),
    useCustomers: () => ({ data: { pages: [{ items: [] }] }, isFetching: false }),
    useCustomer: () => ({ data: undefined }),
    useProductStats: () => ({ data: undefined }),
    useStockMovements: () => ({ data: [] }),
    invalidateCatalog: vi.fn().mockResolvedValue(undefined),
    invalidateAfterSale: vi.fn().mockResolvedValue(undefined),
    invalidateCustomers: vi.fn().mockResolvedValue(undefined),
  };
});

import { Route as SellRoute } from "@/routes/sell";
import { Route as ProductsRoute } from "@/routes/products";

const SEED_PRODUCTS: Product[] = [
  {
    id: "p-a",
    name: "Masala Chai",
    price: 50,
    trackStock: true,
    stock: 4,
    barcode: "8901030875236",
    unit: "pcs",
    active: true,
    variants: [],
  },
  {
    id: "p-b",
    name: "Filter Coffee",
    price: 120,
    trackStock: true,
    stock: 10,
    barcode: "96385074",
    unit: "pcs",
    active: true,
    variants: [],
  },
  {
    id: "p-c",
    name: "Soda Can",
    price: 40,
    trackStock: false,
    barcode: "012345678905",
    unit: "pcs",
    active: true,
    variants: [],
  },
];

function wrap(node: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <CartProvider>{node}</CartProvider>
    </QueryClientProvider>
  );
}

describe("Scan-to-Sell & Recent Scanned Products Panel", () => {
  beforeEach(() => {
    localStorage.clear();
    state.products = [...SEED_PRODUCTS];
    state.categories = [{ id: "c-1", name: "Beverages" }];
    state.tier = "pro";
    state.completeCount = 0;
    state.completedSales = [];
    routerMocks.search = {};
    Object.values(toastMocks).forEach((fn) => fn.mockReset());
    Object.values(servicesMocks).forEach((fn) => fn.mockClear());
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("1024px"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("shows minimal empty state and disabled Checkout when cart is empty, then tracks latest 2 distinct scanned items with synced qty, stock guard, removal, and direct Checkout", async () => {
    const SellPage = SellRoute.options.component!;
    render(wrap(<SellPage />));

    const recentSection = screen.getByLabelText("Recent scanned products");
    expect(within(recentSection).getByText("Scanned products will appear here.")).toBeTruthy();
    const directCheckoutBtn = within(recentSection).getByRole("button", {
      name: /Checkout/i,
    }) as HTMLButtonElement;
    expect(directCheckoutBtn.disabled).toBe(true);

    const triggerWedge = async (code: string) => {
      await act(async () => {
        await (
          window as unknown as { __TEST_WEDGE__: (c: string) => Promise<void> }
        ).__TEST_WEDGE__(code);
      });
    };

    // Scan Product A twice via USB wedge
    await triggerWedge("8901030875236");
    await triggerWedge("8901030875236");

    await waitFor(() => {
      expect(within(recentSection).getByText("Masala Chai")).toBeTruthy();
      expect(within(recentSection).getAllByText("₹100").length).toBeGreaterThanOrEqual(2);
      expect(directCheckoutBtn.disabled).toBe(false);
    });

    // Scan B then C -> panel shows latest 2 distinct products (C and B)
    await triggerWedge("96385074");
    await triggerWedge("012345678905");

    await waitFor(() => {
      expect(within(recentSection).getByText("Soda Can")).toBeTruthy();
      expect(within(recentSection).getByText("Filter Coffee")).toBeTruthy();
      expect(within(recentSection).queryByText("Masala Chai")).toBeNull();
    });

    // Scan Product A again -> becomes newest alongside C (qty increments to 3)
    await triggerWedge("8901030875236");
    await waitFor(() => {
      expect(within(recentSection).getByText("Masala Chai")).toBeTruthy();
      expect(within(recentSection).getByText("Soda Can")).toBeTruthy();
      expect(within(recentSection).queryByText("Filter Coffee")).toBeNull();
    });

    // Increase A from 3 to 4 (max stock = 4), then attempt 5 -> blocked by stock check
    fireEvent.click(within(recentSection).getByLabelText("Increase quantity of Masala Chai"));
    await waitFor(() => expect(within(recentSection).getByText("4")).toBeTruthy());
    fireEvent.click(within(recentSection).getByLabelText("Increase quantity of Masala Chai"));
    expect(toastMocks.error).toHaveBeenCalledWith("Only 4 left of Masala Chai");

    // Decrease C cannot drop below 1 (button disabled at qty 1)
    const decSoda = within(recentSection).getByLabelText(
      "Decrease quantity of Soda Can",
    ) as HTMLButtonElement;
    expect(decSoda.disabled).toBe(true);

    // Decrease Masala Chai from 4 -> 3 works cleanly
    fireEvent.click(within(recentSection).getByLabelText("Decrease quantity of Masala Chai"));
    await waitFor(() => expect(within(recentSection).getByText("3")).toBeTruthy());

    // Remove Soda Can cleanly -> Filter Coffee surfaces back into 2nd recent slot
    fireEvent.click(within(recentSection).getByLabelText("Remove Soda Can"));
    await waitFor(() => {
      expect(within(recentSection).queryByText("Soda Can")).toBeNull();
      expect(within(recentSection).getByText("Filter Coffee")).toBeTruthy();
    });

    // Direct Checkout opens the existing Checkout flow and completes actual sale
    fireEvent.click(within(recentSection).getByRole("button", { name: /Checkout/i }));
    await waitFor(() => expect(screen.getByText("Complete sale · ₹270")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Complete sale/i }));
    await waitFor(() => {
      expect(servicesMocks.checkoutComplete).toHaveBeenCalledTimes(1);
    });
  });

  it("enforces UPC-A / EAN-13 lookup and manual search on Sell", async () => {
    const SellPage = SellRoute.options.component!;
    render(wrap(<SellPage />));

    const searchInput = screen.getByPlaceholderText("Search products or scan barcode");
    fireEvent.change(searchInput, { target: { value: "0012345678905" } });
    fireEvent.keyDown(searchInput, { key: "Enter" });

    const recentSection = screen.getByLabelText("Recent scanned products");
    await waitFor(() => {
      expect(within(recentSection).getByText("Soda Can")).toBeTruthy();
    });
  });
});

describe("Scan-to-Add Product Workflow", () => {
  beforeEach(() => {
    localStorage.clear();
    state.products = [...SEED_PRODUCTS];
    state.categories = [];
    state.tier = "pro";
    routerMocks.search = {};
    Object.values(toastMocks).forEach((fn) => fn.mockReset());
    Object.values(servicesMocks).forEach((fn) => fn.mockClear());
  });

  afterEach(() => {
    cleanup();
  });

  it("scans unknown barcode -> pre-fills form -> creates inline category -> validates & saves product -> scans same barcode again and prevents duplicate", async () => {
    const ProductsPage = ProductsRoute.options.component!;
    render(wrap(<ProductsPage />));

    // Entry point on Products page
    fireEvent.click(screen.getByLabelText("Scan barcode to add product"));
    expect(screen.getByTestId("mock-scanner")).toBeTruthy();

    // Scan unknown barcode
    fireEvent.click(screen.getByText("MockScanNew"));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    const sheet = screen.getByRole("dialog");

    // Prepopulated barcode field stays visible & editable
    const barcodeInput = within(sheet).getByPlaceholderText("Scan or type") as HTMLInputElement;
    expect(barcodeInput.value).toBe("4006381333931");

    // Validation rejects empty name / zero price
    fireEvent.submit(barcodeInput.closest("form")!);
    await waitFor(() => {
      expect(within(sheet).getByText("Enter a product name")).toBeTruthy();
      expect(within(sheet).getByText("Enter a selling price")).toBeTruthy();
    });
    expect(servicesMocks.saveProduct).not.toHaveBeenCalled();

    // Create category inline since shop has 0 categories
    fireEvent.click(within(sheet).getByText("Create category"));
    const catInput = within(sheet).getByPlaceholderText("Category name");
    fireEvent.change(catInput, { target: { value: "Snacks" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(servicesMocks.createCategory).toHaveBeenCalledWith("Snacks"));

    // Fill details and save
    fireEvent.change(within(sheet).getByPlaceholderText("e.g. Cotton T-Shirt"), {
      target: { value: "Rusk Pack" },
    });
    fireEvent.change(within(sheet).getAllByPlaceholderText("0")[0]!, { target: { value: "45" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Add product" }));

    await waitFor(() => {
      expect(servicesMocks.saveProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          product: expect.objectContaining({
            name: "Rusk Pack",
            price: 45,
            barcode: "4006381333931",
            categoryId: "cat-1",
          }),
        }),
      );
      expect(toastMocks.success).toHaveBeenCalledWith("Product added");
    });

    // Scan the SAME barcode again -> detects existing product & offers edit instead of duplicate
    fireEvent.click(screen.getByLabelText("Scan barcode to add product"));
    fireEvent.click(screen.getByText("MockScanNew"));
    await waitFor(() => {
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText("Product already exists")).toBeTruthy();
      expect(within(dialog).getByText("Rusk Pack")).toBeTruthy();
    });

    // Edit existing product opens Edit sheet without creating duplicate
    fireEvent.click(screen.getByRole("button", { name: /Edit existing product/i }));
    await waitFor(() => expect(screen.getByText("Edit product")).toBeTruthy());
  }, 15_000);

  it("supports inline barcode scan inside Add product sheet and Save & scan next", async () => {
    const ProductsPage = ProductsRoute.options.component!;
    render(wrap(<ProductsPage />));

    // Inline scan button inside Add product sheet + Save & scan next
    fireEvent.click(screen.getByRole("button", { name: "Add product" }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    const addDialog = screen.getByRole("dialog");
    fireEvent.click(within(addDialog).getByRole("button", { name: "More options" }));
    fireEvent.click(within(addDialog).getByRole("button", { name: "Scan barcode" }));
    expect(screen.getByTestId("mock-scanner")).toBeTruthy();

    fireEvent.click(screen.getByText("MockScanNew"));
    await waitFor(() => {
      const nextBarcode = within(addDialog).getByPlaceholderText(
        "Scan or type",
      ) as HTMLInputElement;
      expect(nextBarcode.value).toBe("4006381333931");
    });
    fireEvent.change(within(addDialog).getByPlaceholderText("e.g. Cotton T-Shirt"), {
      target: { value: "Butter" },
    });
    fireEvent.change(within(addDialog).getAllByPlaceholderText("0")[0]!, {
      target: { value: "60" },
    });
    fireEvent.click(within(addDialog).getByRole("button", { name: /Save & scan next/i }));
    await waitFor(() => {
      expect(servicesMocks.saveProduct).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("mock-scanner")).toBeTruthy();
    });
  }, 15_000);

  it("blocks new scanned product creation on Free plan limit (10) while still allowing existing barcode inspection", async () => {
    state.tier = "free";
    state.products = Array.from({ length: 10 }, (_, i) => ({
      id: `fp-${i}`,
      name: `Free Item ${i + 1}`,
      price: 10 + i,
      trackStock: false,
      unit: "pcs",
      barcode: i === 0 ? "8901030875236" : undefined,
      active: true,
      variants: [],
    }));

    const ProductsPage = ProductsRoute.options.component!;
    render(wrap(<ProductsPage />));

    // Scan unknown barcode at 10/10 limit -> blocked cleanly with Upgrade CTA
    fireEvent.click(screen.getByLabelText("Scan barcode to add product"));
    fireEvent.click(screen.getByText("MockScanNew"));
    await waitFor(() => {
      expect(toastMocks.error).toHaveBeenCalledWith(
        expect.stringContaining("allows up to 10 products"),
        expect.any(Object),
      );
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    // Scan existing barcode at 10/10 limit -> still opens Existing Product card safely
    fireEvent.click(screen.getByLabelText("Scan barcode to add product"));
    fireEvent.click(screen.getByText("MockScanA"));
    await waitFor(() => {
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText("Product already exists")).toBeTruthy();
      expect(within(dialog).getByText("Free Item 1")).toBeTruthy();
    });
  });

  it("handles UPC-A / EAN-13 leading-zero match as existing product and prevents duplicate", async () => {
    const ProductsPage = ProductsRoute.options.component!;
    render(wrap(<ProductsPage />));

    fireEvent.click(screen.getByLabelText("Scan barcode to add product"));
    // "0012345678905" matches SEED_PRODUCTS Soda Can stored with "012345678905"
    fireEvent.click(screen.getByText("MockScanUpcZero"));

    await waitFor(() => {
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText("Product already exists")).toBeTruthy();
      expect(within(dialog).getByText("Soda Can")).toBeTruthy();
    });
  });
});

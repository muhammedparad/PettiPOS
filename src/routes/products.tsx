import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  Download,
  FileDown,
  Loader2,
  Package,
  Pencil,
  Plus,
  ScanLine,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/sello/AppShell";
import { Field } from "@/components/sello/AuthLayout";
import { Segmented } from "@/components/sello/Choice";
import { Scanner, useBarcodeLookup } from "@/components/sello/Scanner";
import { HighlightText } from "@/components/sello/SmartSearch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { normalizeBarcode } from "@/lib/barcode/normalize";
import { previewImport, templateCsv, toCsv, type ImportPreview } from "@/lib/domain/csv";
import type { Product, Variant } from "@/lib/domain/types";
import { errorCode, errorMessage, fieldOf, isAppError } from "@/lib/errors";
import {
  invalidateCatalog,
  useCatalog,
  useEntitlements,
  useFilteredProducts,
  useMoney,
  useProductStats,
  useSession,
  useStockMovements,
} from "@/lib/hooks/queries";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { amountChars, formatQty, parseAmount } from "@/lib/money";
import { downloadBytes } from "@/lib/receipt/pdf";
import {
  categoryService,
  importExportService,
  productService,
  type SaveProductInput,
} from "@/lib/services";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/products")({
  validateSearch: (s: Record<string, unknown>): { new?: string | undefined } =>
    typeof s["new"] === "string" ? { new: s["new"] } : {},
  head: () => ({
    meta: [
      { title: "Products — PettiPOS" },
      { name: "description", content: "Manage your products, prices, categories and stock." },
      { property: "og:title", content: "Products — PettiPOS" },
      {
        property: "og:description",
        content: "Manage your products, prices, categories and stock.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AppShell>
      <Products />
    </AppShell>
  ),
});

type VariantDraft = {
  id?: string | undefined;
  value: string;
  price: string;
  stock: string;
  barcode: string;
};
type Draft = {
  id?: string | undefined;
  name: string;
  price: string;
  categoryId?: string | undefined;
  barcode: string;
  stock: string;
  costPrice: string;
  unit: string;
  variants: VariantDraft[];
};
const emptyDraft = (barcode = ""): Draft => ({
  name: "",
  price: "",
  barcode,
  stock: "",
  costPrice: "",
  unit: "",
  variants: [],
});
const toDraft = (p: Product): Draft => ({
  id: p.id,
  name: p.name,
  price: String(p.price),
  categoryId: p.categoryId,
  barcode: p.barcode ?? "",
  stock: p.trackStock && p.stock !== undefined ? String(p.stock) : "",
  costPrice: p.costPrice !== undefined ? String(p.costPrice) : "",
  unit: p.unit === "pcs" ? "" : p.unit,
  variants: p.variants.map((v) => ({
    id: v.id,
    value: v.value,
    price: v.priceOverride !== undefined ? String(v.priceOverride) : "",
    stock: v.stock !== undefined ? String(v.stock) : "",
    barcode: v.barcode ?? "",
  })),
});

function Products() {
  const { shop } = useSession();
  const entitlements = useEntitlements();
  const m = useMoney();
  const qc = useQueryClient();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [scanMode, setScanMode] = useState<"header" | "sheet" | null>(null);
  const [sheetBarcode, setSheetBarcode] = useState<{ code: string; seq: number } | null>(null);
  const [existingMatch, setExistingMatch] = useState<{
    product: Product;
    variant?: Variant | undefined;
    code: string;
  } | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [exporting, setExporting] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const debouncedQ = useDebounced(q, 200);
  const { list, products, categories, total, isLoading, error, refetch, complete } =
    useFilteredProducts(q, cat, debouncedQ);
  const lookupBarcode = useBarcodeLookup();
  const atProductLimit = entitlements.productLimit > 0 && total >= entitlements.productLimit;

  const openNewProduct = (barcode = "") => {
    if (atProductLimit) {
      toast.error(
        `${entitlements.planName} allows up to ${entitlements.productLimit} products. Upgrade to Pro to add more.`,
        {
          action: { label: "Upgrade", onClick: () => navigate({ to: "/subscription" }) },
        },
      );
      return;
    }
    setDraft(emptyDraft(barcode));
  };

  const handleScannedBarcode = async (rawCode: string) => {
    const code = normalizeBarcode(rawCode);
    if (!code) return;
    setScanMode(null);
    const hit = await lookupBarcode(code);
    if (hit) {
      setExistingMatch({ product: hit.product, variant: hit.variant, code });
      return;
    }
    openNewProduct(code);
  };

  useEffect(() => {
    if (search.new === undefined) return;
    const incoming = search.new.trim();
    navigate({ to: "/products", search: {}, replace: true });
    if (incoming) {
      void lookupBarcode(incoming).then((hit) => {
        if (hit) setExistingMatch({ product: hit.product, variant: hit.variant, code: incoming });
        else openNewProduct(incoming);
      });
    } else {
      openNewProduct("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.new, navigate]);

  const catName = (id?: string) => categories.find((c) => c.id === id)?.name;

  const exportCsv = async () => {
    if (!entitlements.csvTools) {
      toast.info("CSV export is available on Pro & Business plans.", {
        action: { label: "Upgrade", onClick: () => navigate({ to: "/subscription" }) },
      });
      return;
    }
    if (exporting) return;
    setExporting(true);
    try {
      const rows = await importExportService.exportProducts();
      const csv = toCsv([
        ["name", "price", "cost_price", "category", "barcode", "stock", "unit", "active"],
        ...rows.map((p) => [
          p.name,
          p.price,
          p.costPrice ?? "",
          p.category ?? "",
          p.barcode ?? "",
          p.stock ?? "",
          p.unit,
          p.active ? "yes" : "no",
        ]),
      ]);
      downloadBytes(
        new TextEncoder().encode("\ufeff" + csv),
        "pettipos-products.csv",
        "text/csv;charset=utf-8",
      );
      toast.success(`Exported ${rows.length} products`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const importCsv = async (f: File) => {
    if (!entitlements.csvTools) {
      toast.info("CSV import is available on Pro & Business plans.", {
        action: { label: "Upgrade", onClick: () => navigate({ to: "/subscription" }) },
      });
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      toast.error("That file is too large (5 MB max).");
      return;
    }
    const p = previewImport(await f.text());
    if (p.mapping.name === undefined || p.mapping.price === undefined) {
      toast.error("The file needs “name” and “price” columns.", {
        action: { label: "Get template", onClick: downloadTemplate },
      });
      return;
    }
    if (!p.totalRows) {
      toast.error("The file has no product rows.");
      return;
    }
    setPreview(p);
  };

  return (
    <>
      <PageHeader
        title="Products"
        subtitle={
          entitlements.productLimit > 0
            ? `${total} / ${entitlements.productLimit} products`
            : `${total} products`
        }
        action={
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="icon"
              title={entitlements.csvTools ? "Import CSV" : "CSV import (Pro plan)"}
              aria-label="Import CSV"
              onClick={() => {
                if (!entitlements.csvTools) {
                  toast.info("CSV import is available on Pro & Business plans.", {
                    action: { label: "Upgrade", onClick: () => navigate({ to: "/subscription" }) },
                  });
                  return;
                }
                file.current?.click();
              }}
            >
              <Upload />
            </Button>
            <Button
              variant="outline"
              size="icon"
              title={entitlements.csvTools ? "Export CSV" : "CSV export (Pro plan)"}
              aria-label="Export CSV"
              onClick={() => void exportCsv()}
              disabled={!total || exporting}
            >
              {exporting ? <Loader2 className="animate-spin" /> : <Download />}
            </Button>
            <Button
              variant="outline"
              onClick={() => setScanMode("header")}
              aria-label="Scan barcode to add product"
              title="Scan barcode"
            >
              <ScanLine />
              <span className="hidden sm:inline">Scan barcode</span>
            </Button>
            <Button onClick={() => openNewProduct()}>
              <Plus />
              <span className="hidden sm:inline">Add product</span>
            </Button>
          </div>
        }
      />
      <input
        ref={file}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importCsv(f);
          e.target.value = "";
        }}
      />
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 md:p-8">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-10 pr-9"
            placeholder="Search products by name or barcode"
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
        <CategoryBar value={cat} onChange={setCat} />
        {isLoading ? (
          <ul
            className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface"
            aria-busy="true"
            aria-label="Loading products"
          >
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="flex items-center gap-4 px-4 py-3.5">
                <Skeleton className="size-10 rounded-xl shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-4 w-16" />
              </li>
            ))}
          </ul>
        ) : error && !products.length ? (
          <EmptyState
            icon={Package}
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
            icon={Package}
            title="No products yet"
            text="Your products will appear here once added."
            action={
              <Button onClick={() => openNewProduct()}>
                <Plus />
                Add your first product
              </Button>
            }
          />
        ) : list.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No results"
            text={q ? `Nothing matches “${q}”.` : "Try a different category."}
            action={
              q ? (
                <Button onClick={() => openNewProduct(q)}>
                  <Plus />
                  Add “{q}”
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {list.map((p) => (
              <li key={p.id}>
                <button
                  className="flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-secondary/60 transition-colors"
                  onClick={() => setDraft(toDraft(p))}
                >
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-sm font-semibold text-muted-foreground">
                    {p.name.charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      <HighlightText text={p.name} query={q} />
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {catName(p.categoryId) ?? "No category"}
                      {p.variants.length > 0 &&
                        ` · ${p.variants.length} option${p.variants.length > 1 ? "s" : ""}`}
                    </p>
                  </div>
                  {shop?.trackStock && p.trackStock && p.stock !== undefined && (
                    <span
                      className={cn(
                        "hidden text-sm sm:block",
                        entitlements.stockAlerts && p.stock <= 3
                          ? "text-destructive"
                          : "text-muted-foreground",
                      )}
                    >
                      {formatQty(p.stock)} in stock
                    </span>
                  )}
                  <span className="w-24 text-right font-semibold tabular">{m(p.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ProductSheet
        draft={draft}
        scannedBarcode={sheetBarcode}
        onRequestScan={() => setScanMode("sheet")}
        onSavedAndScanNext={() => {
          const nextTotal = total + 1;
          if (entitlements.productLimit > 0 && nextTotal >= entitlements.productLimit) {
            toast.info(
              `${entitlements.planName} limit (${entitlements.productLimit} products) reached. Upgrade to add more.`,
              {
                action: { label: "Upgrade", onClick: () => void navigate({ to: "/subscription" }) },
              },
            );
          } else {
            setScanMode("header");
          }
        }}
        onClose={() => setDraft(null)}
      />
      <Sheet open={!!existingMatch} onOpenChange={(o) => !o && setExistingMatch(null)}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b border-border p-5">
            <SheetTitle>Product already exists</SheetTitle>
          </SheetHeader>
          {existingMatch && (
            <div className="flex flex-1 flex-col justify-between p-5 space-y-5">
              <div className="space-y-4">
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
                  Barcode <span className="font-mono font-semibold">{existingMatch.code}</span>{" "}
                  already belongs to an active product in your shop. No duplicate was created.
                </div>
                <div className="rounded-2xl border border-border bg-surface p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-base">{existingMatch.product.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {catName(existingMatch.product.categoryId) ?? "No category"}
                        {existingMatch.variant ? ` · Option: ${existingMatch.variant.value}` : ""}
                      </p>
                    </div>
                    <span className="font-bold tabular">{m(existingMatch.product.price)}</span>
                  </div>
                  {shop?.trackStock &&
                    existingMatch.product.trackStock &&
                    existingMatch.product.stock !== undefined && (
                      <p className="text-xs text-muted-foreground">
                        Stock: {formatQty(existingMatch.product.stock)} {existingMatch.product.unit}
                      </p>
                    )}
                </div>
              </div>
              <div className="space-y-2 border-t border-border pt-4">
                <Button
                  size="xl"
                  className="w-full"
                  onClick={() => {
                    const p = existingMatch.product;
                    setExistingMatch(null);
                    setDraft(toDraft(p));
                  }}
                >
                  <Pencil className="size-4" />
                  Edit existing product
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() => setExistingMatch(null)}
                >
                  Back to products
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
      {scanMode && (
        <Scanner
          title={scanMode === "sheet" ? "Scan barcode for product" : "Scan barcode to add product"}
          onCapture={(code) => {
            if (scanMode === "sheet") {
              setSheetBarcode({ code, seq: Date.now() });
              setScanMode(null);
              return;
            }
            return handleScannedBarcode(code);
          }}
          onClose={() => setScanMode(null)}
        />
      )}
      <ImportSheet
        preview={preview}
        onClose={() => setPreview(null)}
        onDone={() => {
          setPreview(null);
          void invalidateCatalog(qc);
        }}
      />
    </>
  );
}

function CategoryBar({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const { categories } = useCatalog();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = categories.find((c) => c.id === value);

  const add = async () => {
    if (!name.trim()) {
      setName("");
      setAdding(false);
      return;
    }
    setBusy(true);
    try {
      const c = await categoryService.create(name.trim());
      await invalidateCatalog(qc);
      onChange(c.id);
      toast.success("Category added");
      setName("");
      setAdding(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const rename = async () => {
    if (!selected || !name.trim()) return;
    setBusy(true);
    try {
      await categoryService.rename(selected.id, name.trim());
      await invalidateCatalog(qc);
      toast.success("Category renamed");
      setEditing(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      await categoryService.remove(selected.id);
      onChange(null);
      await invalidateCatalog(qc);
      toast.success("Category deleted. Its products are kept.");
      setEditing(false);
      setConfirmDel(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      {[{ id: null, name: "All" }, ...categories].map((c) => (
        <button
          key={c.id ?? "all"}
          onClick={() => {
            onChange(c.id);
            setEditing(false);
          }}
          className={cn(
            "press h-9 rounded-full border px-4 text-sm font-medium",
            value === c.id
              ? "border-foreground bg-foreground text-background"
              : "border-border bg-surface text-muted-foreground hover:text-foreground",
          )}
        >
          {c.name}
        </button>
      ))}
      {editing && selected ? (
        confirmDel ? (
          <div className="flex items-center gap-1 animate-rise">
            <span className="px-1 text-sm text-muted-foreground">
              Delete “{selected.name}”? Products stay.
            </span>
            <Button size="sm" variant="ghost" className="h-9" onClick={() => setConfirmDel(false)}>
              Keep
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="h-9"
              disabled={busy}
              onClick={() => void remove()}
            >
              Delete
            </Button>
          </div>
        ) : (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              void rename();
            }}
          >
            <Input
              autoFocus
              className="h-9 w-40"
              placeholder="Category name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Button size="sm" className="h-9" type="submit" disabled={busy || !name.trim()}>
              Save
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-9 text-destructive hover:text-destructive"
              type="button"
              aria-label="Delete category"
              onClick={() => setConfirmDel(true)}
            >
              <Trash2 />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="h-9"
              type="button"
              aria-label="Cancel"
              onClick={() => setEditing(false)}
            >
              <X />
            </Button>
          </form>
        )
      ) : adding ? (
        <form
          className="flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Input
            autoFocus
            className="h-9 w-40"
            placeholder="Category name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => !name && setAdding(false)}
          />
          <Button size="sm" className="h-9" type="submit" disabled={busy}>
            Add
          </Button>
        </form>
      ) : (
        <>
          <button
            onClick={() => setAdding(true)}
            className="press inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-border px-3 text-sm text-muted-foreground hover:text-foreground"
          >
            <Plus className="size-4" />
            Category
          </button>
          {selected && (
            <button
              onClick={() => {
                setName(selected.name);
                setConfirmDel(false);
                setEditing(true);
              }}
              className="press inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-border px-3 text-sm text-muted-foreground hover:text-foreground"
            >
              <Pencil className="size-4" />
              Edit
            </button>
          )}
        </>
      )}
    </div>
  );
}

const movementLabel: Record<string, string> = {
  initial: "Opening stock",
  sale: "Sale",
  refund: "Refund",
  adjustment: "Adjusted",
  import: "Imported",
};

function ProductSheet({
  draft,
  scannedBarcode,
  onRequestScan,
  onSavedAndScanNext,
  onClose,
}: {
  draft: Draft | null;
  scannedBarcode?: { code: string; seq: number } | null;
  onRequestScan?: () => void;
  onSavedAndScanNext?: () => void;
  onClose: () => void;
}) {
  const { categories } = useCatalog();
  const { shop } = useSession();
  const entitlements = useEntitlements();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const m = useMoney();
  const lookupBarcode = useBarcodeLookup();
  const [d, setD] = useState<Draft | null>(draft);
  const [more, setMore] = useState(false);
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [savingCat, setSavingCat] = useState(false);
  const [errors, setErrors] = useState<{
    name?: string | undefined;
    price?: string | undefined;
    barcode?: string | undefined;
    costPrice?: string | undefined;
    stock?: string | undefined;
    variants?: string | undefined;
  }>({});
  const [confirmDel, setConfirmDel] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setD(draft);
    setErrors({});
    setConfirmDel(false);
    setAddingCat(false);
    setNewCatName("");
    setMore(
      !!draft &&
        (!!draft.barcode || !!draft.stock || !!draft.costPrice || draft.variants.length > 0),
    );
  }, [draft]);

  useEffect(() => {
    if (!scannedBarcode) return;
    setMore(true);
    setD((cur) => (cur ? { ...cur, barcode: scannedBarcode.code } : cur));
    setErrors((er) => ({ ...er, barcode: undefined }));
  }, [scannedBarcode]);

  const stats = useProductStats(draft?.id);
  const history = useStockMovements(draft?.id, !!draft?.id && more && !!shop?.trackStock);
  const sold = stats.data?.unitsSold ?? 0;

  const createInlineCategory = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed || savingCat) return;
    setSavingCat(true);
    try {
      const c = await categoryService.create(trimmed);
      await invalidateCatalog(qc);
      setD((cur) => (cur ? { ...cur, categoryId: c.id } : cur));
      setNewCatName("");
      setAddingCat(false);
      toast.success("Category added");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingCat(false);
    }
  };

  const persistProduct = async (scanNext: boolean) => {
    if (!d || saving) return;
    const er: typeof errors = {};
    const price = parseAmount(d.price);
    const cost = d.costPrice.trim() ? parseAmount(d.costPrice) : undefined;
    if (!d.name.trim()) er.name = "Enter a product name";
    if (!price || !(price > 0)) er.price = "Enter a selling price";
    if (cost === null) er.costPrice = "Enter a valid cost price";
    if (d.variants.some((v) => !v.value.trim()))
      er.variants = "Name each option, e.g. “M” or “Blue”";
    else if (d.variants.some((v) => v.price.trim() && parseAmount(v.price) === null))
      er.variants = "Enter a valid option price";
    setErrors(er);
    if (Object.keys(er).length) return;

    const cleanBarcode = normalizeBarcode(d.barcode);
    if (cleanBarcode) {
      const dup = await lookupBarcode(cleanBarcode);
      if (dup && dup.product.id !== d.id) {
        setMore(true);
        setErrors({ barcode: `Barcode already used by “${dup.product.name}”.` });
        return;
      }
    }

    const input: SaveProductInput = {
      product: {
        ...(d.id ? { id: d.id } : {}),
        name: d.name.trim(),
        price: price!,
        ...(cost !== undefined && cost !== null ? { costPrice: cost } : {}),
        ...(d.categoryId ? { categoryId: d.categoryId } : {}),
        ...(cleanBarcode ? { barcode: cleanBarcode } : {}),
        ...(d.unit.trim() ? { unit: d.unit.trim() } : {}),
        ...(d.stock !== "" ? { stock: Number(d.stock) } : {}),
      },
      variants: d.variants.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        value: v.value.trim(),
        ...(v.price.trim() ? { priceOverride: parseAmount(v.price)! } : {}),
        ...(v.stock !== "" ? { stock: Number(v.stock) } : {}),
        ...(normalizeBarcode(v.barcode) ? { barcode: normalizeBarcode(v.barcode) } : {}),
      })),
    };
    setSaving(true);
    try {
      await productService.save(input);
      await invalidateCatalog(qc);
      toast.success(d.id ? "Product updated" : "Product added");
      onClose();
      if (scanNext && !d.id) {
        onSavedAndScanNext?.();
      }
    } catch (err) {
      const field = fieldOf(err);
      const code = errorCode(err);
      if (code === "PLAN_LIMIT_PRODUCTS") {
        toast.error(errorMessage(err), {
          action: {
            label: "Upgrade",
            onClick: () => {
              onClose();
              void navigate({ to: "/subscription" });
            },
          },
        });
      } else if (code === "DUPLICATE_BARCODE") {
        setMore(true);
        setErrors({ barcode: errorMessage(err) });
      } else if (
        field === "name" ||
        field === "price" ||
        field === "barcode" ||
        field === "costPrice" ||
        field === "stock"
      )
        setErrors({ [field]: errorMessage(err) });
      else if (field?.startsWith("variants") || errorCode(err) === "DUPLICATE_VARIANT") {
        setMore(true);
        setErrors({ variants: errorMessage(err) });
      } else toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    void persistProduct(false);
  };

  const remove = async () => {
    if (!d?.id) return;
    try {
      const r = await productService.remove(d.id);
      await invalidateCatalog(qc);
      toast.success(
        r === "deleted" ? "Product deleted" : "Product removed. Past sales still show it.",
      );
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const setVariant = (i: number, patch: Partial<VariantDraft>) =>
    d && setD({ ...d, variants: d.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) });

  return (
    <Sheet open={!!draft} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border p-5">
          <SheetTitle>{d?.id ? "Edit product" : "Add product"}</SheetTitle>
        </SheetHeader>
        {d && (
          <form onSubmit={save} className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {d.id && (
                <div className="grid grid-cols-2 gap-3 rounded-xl bg-secondary p-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Units sold</p>
                    <p className="text-lg font-semibold tabular">{formatQty(sold)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Revenue</p>
                    <p className="text-lg font-semibold tabular">{m(stats.data?.revenue ?? 0)}</p>
                  </div>
                </div>
              )}
              <Field label="Product name" error={errors.name}>
                <Input
                  autoFocus={!d.id}
                  value={d.name}
                  onChange={(e) => setD({ ...d, name: e.target.value })}
                  placeholder="e.g. Cotton T-Shirt"
                />
              </Field>
              <Field label="Selling price" error={errors.price}>
                <Input
                  inputMode="decimal"
                  value={d.price}
                  onChange={(e) => setD({ ...d, price: amountChars(e.target.value) })}
                  placeholder="0"
                />
              </Field>
              <div className="space-y-1.5">
                <span className="text-sm font-medium">
                  Category <span className="font-normal text-muted-foreground">(optional)</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {categories.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() =>
                        setD({ ...d, categoryId: d.categoryId === c.id ? undefined : c.id })
                      }
                      className={cn(
                        "press h-9 rounded-full border px-3.5 text-sm",
                        d.categoryId === c.id
                          ? "border-primary bg-accent font-medium text-accent-foreground"
                          : "border-border bg-surface text-muted-foreground",
                      )}
                    >
                      {c.name}
                    </button>
                  ))}
                  {addingCat ? (
                    <div className="flex gap-1.5 w-full pt-1">
                      <Input
                        autoFocus
                        className="h-9 flex-1"
                        placeholder="Category name"
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void createInlineCategory();
                          } else if (e.key === "Escape") {
                            setAddingCat(false);
                            setNewCatName("");
                          }
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        className="h-9"
                        disabled={savingCat || !newCatName.trim()}
                        onClick={() => void createInlineCategory()}
                      >
                        Add
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-9"
                        onClick={() => {
                          setAddingCat(false);
                          setNewCatName("");
                        }}
                      >
                        <X className="size-4" />
                      </Button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingCat(true)}
                      className="press inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-border px-3 text-sm text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="size-4" />
                      {categories.length === 0 ? "Create category" : "New category"}
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMore(!more)}
                className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} />
                More options
              </button>
              {more && (
                <div className="space-y-4 animate-rise">
                  <Field label="Barcode" hint="Optional" error={errors.barcode}>
                    <div className="flex gap-2">
                      <Input
                        inputMode="text"
                        value={d.barcode}
                        onChange={(e) => {
                          setD({ ...d, barcode: e.target.value });
                          if (errors.barcode) setErrors({ ...errors, barcode: undefined });
                        }}
                        placeholder="Scan or type"
                      />
                      {onRequestScan && (
                        <Button
                          type="button"
                          variant="outline"
                          className="h-11 w-11 shrink-0"
                          onClick={onRequestScan}
                          aria-label="Scan barcode"
                          title="Scan barcode"
                        >
                          <ScanLine className="size-4" />
                        </Button>
                      )}
                    </div>
                  </Field>
                  <Field
                    label="Stock"
                    error={errors.stock}
                    hint={
                      shop?.trackStock
                        ? "Reduces automatically after each sale"
                        : "Turn on stock tracking in More → Settings to use this"
                    }
                  >
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 w-11"
                        onClick={() =>
                          setD({ ...d, stock: String(Math.max(0, Number(d.stock || 0) - 1)) })
                        }
                      >
                        −
                      </Button>
                      <Input
                        inputMode="numeric"
                        className="text-center"
                        value={d.stock}
                        onChange={(e) => setD({ ...d, stock: e.target.value.replace(/\D/g, "") })}
                        placeholder="Not tracked"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        className="h-11 w-11"
                        onClick={() => setD({ ...d, stock: String(Number(d.stock || 0) + 1) })}
                      >
                        +
                      </Button>
                    </div>
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Cost price" hint="Optional" error={errors.costPrice}>
                      <Input
                        inputMode="decimal"
                        value={d.costPrice}
                        onChange={(e) => setD({ ...d, costPrice: amountChars(e.target.value) })}
                        placeholder="0"
                      />
                    </Field>
                    <Field label="Unit" hint="Optional">
                      <Input
                        value={d.unit}
                        maxLength={12}
                        onChange={(e) => setD({ ...d, unit: e.target.value })}
                        placeholder="pcs"
                      />
                    </Field>
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-sm font-medium">
                      Options{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional, e.g. sizes or colours)
                      </span>
                    </span>
                    {d.variants.map((v, i) => (
                      <div
                        key={v.id ?? `new-${i}`}
                        className="space-y-2 rounded-xl border border-border bg-surface p-3 animate-rise"
                      >
                        <div className="flex gap-2">
                          <Input
                            value={v.value}
                            onChange={(e) => setVariant(i, { value: e.target.value })}
                            placeholder="e.g. M or Blue"
                            aria-label="Option name"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-11 w-11 shrink-0 text-muted-foreground"
                            aria-label={`Remove ${v.value || "option"}`}
                            onClick={() =>
                              setD({ ...d, variants: d.variants.filter((_, j) => j !== i) })
                            }
                          >
                            <Trash2 />
                          </Button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <Input
                            inputMode="decimal"
                            value={v.price}
                            onChange={(e) => setVariant(i, { price: amountChars(e.target.value) })}
                            placeholder={d.price ? `Price ${d.price}` : "Price"}
                            aria-label="Option price"
                          />
                          <Input
                            inputMode="numeric"
                            value={v.stock}
                            disabled={d.stock === ""}
                            onChange={(e) =>
                              setVariant(i, { stock: e.target.value.replace(/\D/g, "") })
                            }
                            placeholder="Stock"
                            aria-label="Option stock"
                          />
                          <Input
                            inputMode="numeric"
                            value={v.barcode}
                            onChange={(e) => setVariant(i, { barcode: e.target.value })}
                            placeholder="Barcode"
                            aria-label="Option barcode"
                          />
                        </div>
                      </div>
                    ))}
                    {errors.variants && (
                      <span className="block text-xs text-destructive">{errors.variants}</span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setD({
                          ...d,
                          variants: [
                            ...d.variants,
                            { value: "", price: "", stock: "", barcode: "" },
                          ],
                        })
                      }
                      className="press inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-border px-3 text-sm text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="size-4" />
                      Option
                    </button>
                  </div>
                  {d.id && shop?.trackStock && (history.data?.length ?? 0) > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-sm font-medium">Stock history</span>
                      <ul className="divide-y divide-border rounded-xl border border-border">
                        {history.data!.map((h) => (
                          <li
                            key={h.id}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                          >
                            <span className="min-w-0">
                              <span className="block truncate">
                                {movementLabel[h.type]}
                                {h.saleNumber ? ` #${h.saleNumber}` : ""}
                                {h.variantLabel ? ` · ${h.variantLabel}` : ""}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {new Date(h.date).toLocaleString("en-IN", {
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                })}
                                {h.reason && h.type === "adjustment" ? ` · ${h.reason}` : ""}
                              </span>
                            </span>
                            <span className="shrink-0 text-right tabular">
                              <span
                                className={cn(
                                  "font-semibold",
                                  h.quantity < 0 ? "text-destructive" : "",
                                )}
                              >
                                {h.quantity > 0 ? "+" : ""}
                                {formatQty(h.quantity)}
                              </span>
                              <span className="block text-xs text-muted-foreground">
                                {formatQty(h.quantityAfter)} left
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="space-y-2 border-t border-border p-4">
              <div className="flex gap-2">
                <Button type="submit" size="xl" className="flex-1" disabled={saving}>
                  {saving && <Loader2 className="animate-spin" />}
                  {d.id ? "Save changes" : "Add product"}
                </Button>
                {!d.id && onSavedAndScanNext && (
                  <Button
                    type="button"
                    size="xl"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void persistProduct(true)}
                  >
                    <ScanLine className="size-4" />
                    Save &amp; scan next
                  </Button>
                )}
              </div>
              {d.id &&
                (confirmDel ? (
                  <div className="flex gap-2 animate-rise">
                    <Button
                      type="button"
                      variant="ghost"
                      className="flex-1"
                      onClick={() => setConfirmDel(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      className="flex-1"
                      onClick={() => void remove()}
                    >
                      Delete product
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full text-destructive hover:text-destructive"
                    onClick={() => setConfirmDel(true)}
                  >
                    <Trash2 />
                    Delete
                  </Button>
                ))}
            </div>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

function downloadTemplate() {
  downloadBytes(
    new TextEncoder().encode("\ufeff" + templateCsv()),
    "pettipos-products-template.csv",
    "text/csv;charset=utf-8",
  );
}

const fieldNames: Record<string, string> = {
  name: "Name",
  price: "Price",
  costPrice: "Cost price",
  category: "Category",
  barcode: "Barcode",
  stock: "Stock",
  unit: "Unit",
};

function ImportSheet({
  preview,
  onClose,
  onDone,
}: {
  preview: ImportPreview | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<"skip" | "update">("skip");
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<{ row: number; message: string }[]>([]);
  useEffect(() => {
    setMode("skip");
    setServerErrors([]);
  }, [preview]);
  const invalid = [...(preview?.invalid ?? []), ...serverErrors];

  const run = async () => {
    if (!preview || busy) return;
    setBusy(true);
    try {
      const r = await importExportService.importProducts({
        rows: preview.valid,
        duplicateMode: mode,
      });
      toast.success(
        `Imported: ${r.created} added, ${r.updated} updated${r.skipped ? `, ${r.skipped} skipped (already exist)` : ""}`,
      );
      onDone();
    } catch (e) {
      const errs =
        isAppError(e) && Array.isArray(e.details?.["errors"])
          ? (e.details["errors"] as { row: number; message: string }[])
          : [];
      if (errs.length) setServerErrors(errs);
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={!!preview} onOpenChange={(o) => !o && !busy && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
        <SheetHeader className="border-b border-border p-5">
          <SheetTitle>Import products</SheetTitle>
        </SheetHeader>
        {preview && (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-secondary p-4 text-sm">
                <div>
                  <p className="text-muted-foreground">Ready to import</p>
                  <p className="text-lg font-semibold tabular">{preview.valid.length}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Rows with problems</p>
                  <p
                    className={cn(
                      "text-lg font-semibold tabular",
                      invalid.length > 0 && "text-destructive",
                    )}
                  >
                    {invalid.length}
                  </p>
                </div>
              </div>
              <p className="text-sm text-muted-foreground">
                Columns found:{" "}
                {Object.keys(preview.mapping)
                  .map((k) => fieldNames[k])
                  .join(", ")}
                . Rows with problems are left out.
              </p>
              {invalid.length > 0 && (
                <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-xl border border-border text-sm">
                  {invalid.slice(0, 50).map((r, i) => (
                    <li key={`${r.row}-${i}`} className="flex justify-between gap-3 px-4 py-2.5">
                      <span className="text-muted-foreground">Row {r.row}</span>
                      <span className="text-right">{r.message}</span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="space-y-1.5">
                <span className="text-sm font-medium">If a product already exists</span>
                <Segmented
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "skip", label: "Skip it" },
                    { value: "update", label: "Update it" },
                  ]}
                />
              </div>
              <button
                type="button"
                onClick={downloadTemplate}
                className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
              >
                <FileDown className="size-4" />
                Download template
              </button>
            </div>
            <div className="space-y-2 border-t border-border p-4">
              <Button
                size="xl"
                className="w-full"
                disabled={busy || preview.valid.length === 0}
                onClick={() => void run()}
              >
                {busy && <Loader2 className="animate-spin" />}Import {preview.valid.length} product
                {preview.valid.length === 1 ? "" : "s"}
              </Button>
              <Button variant="ghost" className="w-full" disabled={busy} onClick={onClose}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

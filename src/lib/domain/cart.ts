import { lineTotal, sumMoney, toMinor, fromMinor } from "@/lib/money";
import { barcodeLookupCandidates } from "@/lib/barcode/normalize";
import type { Product, Variant } from "./types";

/** A cart line. The name/price snapshot is for display only — checkout prices come from the database. */
export type CartLine = {
  key: string;
  productId: string;
  variantId?: string | undefined;
  qty: number;
  name: string;
  variantLabel?: string | undefined;
  price: number;
};

export const lineKey = (productId: string, variantId?: string) =>
  variantId ? `${productId}:${variantId}` : productId;

export function unitPrice(
  product: Pick<Product, "price">,
  variant?: Pick<Variant, "priceOverride">,
) {
  return variant?.priceOverride ?? product.price;
}

/** Stock available for a product/variant, or undefined when it is not tracked. */
export function availableStock(
  product: Pick<Product, "stock" | "trackStock">,
  variant?: Pick<Variant, "stock">,
  shopTracks = true,
) {
  if (!shopTracks || !product.trackStock) return undefined;
  if (variant && variant.stock !== undefined) return variant.stock;
  return product.stock ?? 0;
}

export function cartTotals(lines: Pick<CartLine, "price" | "qty">[], discount: number) {
  const subtotal = sumMoney(lines.map((l) => lineTotal(l.price, l.qty)));
  const d = fromMinor(Math.min(Math.max(0, toMinor(discount)), toMinor(subtotal)));
  return {
    subtotal,
    discount: d,
    total: fromMinor(toMinor(subtotal) - toMinor(d)),
    count: lines.reduce((a, l) => a + l.qty, 0),
  };
}

/** Refresh display snapshots from the latest catalogue; marks lines whose product disappeared. */
export function refreshLines(lines: CartLine[], catalog: Map<string, Product> | null) {
  if (!catalog) return lines.map((l) => ({ ...l, unavailable: false }));
  return lines.map((l) => {
    const p = catalog.get(l.productId);
    if (!p || !p.active) return { ...l, unavailable: true };
    const v = l.variantId ? p.variants.find((x) => x.id === l.variantId) : undefined;
    if (l.variantId && !v) return { ...l, unavailable: true };
    return {
      ...l,
      name: p.name,
      variantLabel: v?.value,
      price: unitPrice(p, v),
      unavailable: false,
    };
  });
}

/** Finds a product (and variant) by normalized barcode (including UPC-A/EAN-13 leading-zero variants). */
export function findByBarcode(
  products: Product[],
  code: string,
): { product: Product; variant?: Variant } | null {
  const candidates = barcodeLookupCandidates(code);
  for (const c of candidates) {
    for (const p of products) {
      if (p.barcode === c) return { product: p };
      const v = p.variants.find((x) => x.barcode === c);
      if (v) return { product: p, variant: v };
    }
  }
  return null;
}

/** Units left to show on a product card, or undefined when not tracked. */
export function stockLeft(p: Product, shopTracks: boolean): number | undefined {
  if (!shopTracks || !p.trackStock) return undefined;
  const own = p.variants.filter((v) => v.stock !== undefined);
  return own.length ? own.reduce((a, v) => a + (v.stock ?? 0), 0) : (p.stock ?? 0);
}

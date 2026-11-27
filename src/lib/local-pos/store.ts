import { FREE_PRODUCT_LIMIT } from "@/lib/domain/entitlements";
import { barcodeLookupCandidates } from "@/lib/barcode/normalize";
import type {
  Category,
  Customer,
  CustomerDetail,
  DailySummary,
  Paged,
  Product,
  Sale,
  SaleSummary,
} from "@/lib/domain/types";
import { AppError } from "@/lib/errors";
import { lineTotal } from "@/lib/money";
import { getKV, type KV } from "@/lib/offline/kv";
import type { CheckoutInput, ListSalesInput } from "@/lib/api/sales.functions";
import type { ListProductsInput, SaveProductInput } from "@/lib/api/catalog.functions";
import type { CustomerInput } from "@/lib/api/customers.functions";

const kProducts = (shopId: string) => `localpos:${shopId}:products`;
const kCategories = (shopId: string) => `localpos:${shopId}:categories`;
const kCustomers = (shopId: string) => `localpos:${shopId}:customers`;
const kSales = (shopId: string) => `localpos:${shopId}:sales`;
const kSeq = (shopId: string) => `localpos:${shopId}:seq`;

function uuid() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `loc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function readArr<T>(kv: KV, key: string): Promise<T[]> {
  return (await kv.get<T[]>(key)) ?? [];
}

/**
 * Local-only POS operational data engine backed by IndexedDB (via KV).
 * Strictly isolated to Free-plan shops — zero cloud operational sync.
 */
export const localPosStore = {
  async listProducts(
    shopId: string,
    input: ListProductsInput,
    kv: KV = getKV(),
  ): Promise<Paged<Product>> {
    const all = await readArr<Product>(kv, kProducts(shopId));
    const q = (input.search ?? "").trim().toLowerCase();
    const filtered = all.filter(
      (p) =>
        (input.includeInactive || p.active) &&
        (!input.categoryId || p.categoryId === input.categoryId) &&
        (!q || p.name.toLowerCase().includes(q) || p.barcode === input.search?.trim()),
    );
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 1000;
    return { total: filtered.length, items: filtered.slice(offset, offset + limit) };
  },

  async findByBarcode(shopId: string, barcode: string, kv: KV = getKV()) {
    const all = await readArr<Product>(kv, kProducts(shopId));
    const candidates = barcodeLookupCandidates(barcode);
    for (const code of candidates) {
      for (const p of all) {
        if (!p.active) continue;
        if (p.barcode === code) return { product: p };
        const v = p.variants.find((vr) => vr.barcode === code);
        if (v) return { product: p, variantId: v.id };
      }
    }
    return null;
  },

  async saveProduct(shopId: string, input: SaveProductInput, kv: KV = getKV()): Promise<Product> {
    const all = await readArr<Product>(kv, kProducts(shopId));
    const existingIdx = input.product.id ? all.findIndex((p) => p.id === input.product.id) : -1;

    if (existingIdx < 0) {
      const activeCount = all.filter((p) => p.active).length;
      if (activeCount >= FREE_PRODUCT_LIMIT) {
        throw new AppError(
          "PLAN_LIMIT_PRODUCTS",
          `Free plan is limited to ${FREE_PRODUCT_LIMIT} products on this device. Upgrade to Pro (₹499/month) to add more.`,
        );
      }
    }

    const name = input.product.name.trim();
    if (!name) throw new AppError("VALIDATION", "Product name is required.");
    if (!(Number(input.product.price) > 0)) {
      throw new AppError("VALIDATION", "Enter a valid selling price.", { field: "price" });
    }

    const barcode = input.product.barcode?.trim() || undefined;
    const variantBarcodes = (input.variants ?? [])
      .map((v) => v.barcode?.trim())
      .filter(Boolean) as string[];
    const allCodes = barcode ? [barcode, ...variantBarcodes] : variantBarcodes;
    const candidateSets = allCodes.map((c) => barcodeLookupCandidates(c));
    if (new Set(allCodes).size !== allCodes.length) {
      throw new AppError("DUPLICATE_BARCODE", "Two items cannot share the same barcode.", {
        field: "barcode",
      });
    }
    const existingId = existingIdx >= 0 ? all[existingIdx]!.id : undefined;
    for (const p of all) {
      if (p.id === existingId) continue;
      if (p.barcode) {
        const pCandidates = new Set(barcodeLookupCandidates(p.barcode));
        if (candidateSets.some((set) => set.some((c) => pCandidates.has(c)))) {
          throw new AppError("DUPLICATE_BARCODE", "Another product already uses this barcode.", {
            field: "barcode",
          });
        }
      }
      for (const vr of p.variants) {
        if (!vr.barcode) continue;
        const vCandidates = new Set(barcodeLookupCandidates(vr.barcode));
        if (candidateSets.some((set) => set.some((c) => vCandidates.has(c)))) {
          throw new AppError(
            "DUPLICATE_BARCODE",
            "Another product option already uses this barcode.",
            { field: "barcode" },
          );
        }
      }
    }
    const seenVariantNames = new Set<string>();
    for (const v of input.variants ?? []) {
      const key = `${(v.name?.trim() || "Variant").toLowerCase()}::${v.value.trim().toLowerCase()}`;
      if (seenVariantNames.has(key)) {
        throw new AppError("DUPLICATE_VARIANT", "Two options cannot share the same name.", {
          field: "variants",
        });
      }
      seenVariantNames.add(key);
    }

    const product: Product = {
      id: existingId ?? uuid(),
      name,
      price: Number(input.product.price),
      costPrice: input.product.costPrice,
      categoryId: input.product.categoryId,
      barcode,
      trackStock: input.product.stock !== undefined,
      stock: input.product.stock,
      unit: input.product.unit?.trim() || "pcs",
      active: true,
      variants: (input.variants ?? []).map((v) => ({
        id: v.id || uuid(),
        name: v.name?.trim() || "Variant",
        value: v.value.trim(),
        barcode: v.barcode?.trim() || undefined,
        priceOverride: v.priceOverride,
        stock: v.stock,
      })),
    };

    const next = [...all];
    if (existingIdx >= 0) next[existingIdx] = product;
    else next.unshift(product);
    await kv.set(kProducts(shopId), next);
    return product;
  },

  async deleteProduct(
    shopId: string,
    id: string,
    kv: KV = getKV(),
  ): Promise<"deleted" | "deactivated"> {
    const all = await readArr<Product>(kv, kProducts(shopId));
    const sales = await readArr<Sale>(kv, kSales(shopId));
    const usedInSale = sales.some((s) => s.lines.some((l) => l.productId === id));
    if (usedInSale) {
      await kv.set(
        kProducts(shopId),
        all.map((p) => (p.id === id ? { ...p, active: false } : p)),
      );
      return "deactivated";
    }
    await kv.set(
      kProducts(shopId),
      all.filter((p) => p.id !== id),
    );
    return "deleted";
  },

  async listCategories(shopId: string, kv: KV = getKV()): Promise<Category[]> {
    return readArr<Category>(kv, kCategories(shopId));
  },

  async createCategory(shopId: string, name: string, kv: KV = getKV()): Promise<Category> {
    const all = await readArr<Category>(kv, kCategories(shopId));
    const trimmed = name.trim();
    if (all.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      throw new AppError("DUPLICATE_NAME", "A category with this name already exists.");
    }
    const cat: Category = { id: uuid(), name: trimmed };
    await kv.set(kCategories(shopId), [...all, cat]);
    return cat;
  },

  async renameCategory(
    shopId: string,
    id: string,
    name: string,
    kv: KV = getKV(),
  ): Promise<Category> {
    const all = await readArr<Category>(kv, kCategories(shopId));
    const cat = { id, name: name.trim() };
    await kv.set(
      kCategories(shopId),
      all.map((c) => (c.id === id ? cat : c)),
    );
    return cat;
  },

  async deleteCategory(shopId: string, id: string, kv: KV = getKV()): Promise<boolean> {
    const all = await readArr<Category>(kv, kCategories(shopId));
    await kv.set(
      kCategories(shopId),
      all.filter((c) => c.id !== id),
    );
    const prods = await readArr<Product>(kv, kProducts(shopId));
    await kv.set(
      kProducts(shopId),
      prods.map((p) => (p.categoryId === id ? { ...p, categoryId: undefined } : p)),
    );
    return true;
  },

  async listCustomers(
    shopId: string,
    search?: string,
    limit = 50,
    offset = 0,
    kv: KV = getKV(),
  ): Promise<Paged<Customer>> {
    const all = await readArr<Customer>(kv, kCustomers(shopId));
    const q = (search ?? "").trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    const filtered = q
      ? all.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            (c.customerCode ?? "").toLowerCase().includes(q) ||
            (digits.length > 0 && (c.phone ?? "").replace(/\D/g, "").includes(digits)) ||
            (c.phone ?? "").toLowerCase().includes(q),
        )
      : all;
    return { total: filtered.length, items: filtered.slice(offset, offset + limit) };
  },

  async getCustomer(shopId: string, id: string, kv: KV = getKV()): Promise<CustomerDetail> {
    const all = await readArr<Customer>(kv, kCustomers(shopId));
    const customer = all.find((c) => c.id === id);
    if (!customer) throw new AppError("CUSTOMER_NOT_FOUND");
    const sales = (await readArr<Sale>(kv, kSales(shopId))).filter((s) => s.customerId === id);
    return {
      customer,
      sales: sales.map((s) => ({
        id: s.id,
        number: s.number ?? 0,
        date: s.date,
        total: s.total,
        payment: s.payment,
        paymentStatus: s.paymentStatus,
        outstandingAmount: s.outstandingAmount,
        status: s.status,
        itemCount: s.lines.reduce((a, l) => a + l.qty, 0),
        customerName: customer.name,
      })),
      payments: [],
    };
  },

  async createCustomer(shopId: string, input: CustomerInput, kv: KV = getKV()): Promise<Customer> {
    const all = await readArr<Customer>(kv, kCustomers(shopId));
    const c: Customer = {
      id: uuid(),
      name: input.name.trim(),
      phone: input.phone?.trim() || undefined,
      customerCode: input.customerCode?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
      outstanding: 0,
      changeOwed: 0,
      totalSpent: 0,
      salesCount: 0,
    };
    await kv.set(kCustomers(shopId), [c, ...all]);
    return c;
  },

  async updateCustomer(
    shopId: string,
    id: string,
    input: CustomerInput,
    kv: KV = getKV(),
  ): Promise<Customer> {
    const all = await readArr<Customer>(kv, kCustomers(shopId));
    const idx = all.findIndex((c) => c.id === id);
    if (idx < 0) throw new AppError("CUSTOMER_NOT_FOUND");
    const updated: Customer = {
      ...all[idx]!,
      name: input.name.trim(),
      phone: input.phone?.trim() || undefined,
      customerCode: input.customerCode?.trim() || undefined,
      notes: input.notes?.trim() || undefined,
    };
    const next = [...all];
    next[idx] = updated;
    await kv.set(kCustomers(shopId), next);
    return updated;
  },

  async checkout(
    shopId: string,
    input: CheckoutInput,
    kv: KV = getKV(),
  ): Promise<Sale & { duplicate: boolean }> {
    if (input.paymentMethod === "credit") {
      throw new AppError(
        "PLAN_REQUIRED_PRO",
        "Customer credit tracking requires Pro (₹499/month) or Business.",
      );
    }
    if ((input.redeemPoints ?? 0) > 0) {
      throw new AppError(
        "PLAN_REQUIRED_BUSINESS",
        "Loyalty point redemption requires Business (₹799/month).",
      );
    }
    const sales = await readArr<Sale>(kv, kSales(shopId));
    const dup = sales.find((s) => s.id === input.localTransactionId);
    if (dup) return { ...dup, duplicate: true };

    const prods = await readArr<Product>(kv, kProducts(shopId));
    const custs = await readArr<Customer>(kv, kCustomers(shopId));
    const customer = input.customerId ? custs.find((c) => c.id === input.customerId) : undefined;

    const lines = input.items.map((item) => {
      const p = prods.find((pr) => pr.id === item.productId);
      if (!p || !p.active) throw new AppError("PRODUCT_UNAVAILABLE");
      const v = item.variantId ? p.variants.find((vr) => vr.id === item.variantId) : undefined;
      const price = v?.priceOverride ?? p.price;
      return {
        id: uuid(),
        productId: p.id,
        variantId: v?.id,
        name: p.name,
        variantLabel: v?.value,
        price,
        qty: item.quantity,
        rowTotal: lineTotal(price, item.quantity),
      };
    });

    const subtotal = lines.reduce((a, l) => a + l.rowTotal, 0);
    const discount = Math.min(Math.max(0, input.discount || 0), subtotal);
    const total = Math.max(0, subtotal - discount);
    const tendered = input.amountTendered ?? input.amountPaid ?? total;
    if (
      (input.paymentMethod === "upi" || input.paymentMethod === "card") &&
      tendered > 0 &&
      input.paymentConfirmed === false
    ) {
      throw new AppError("VALIDATION", "Please confirm the UPI or Card payment before completing.");
    }
    if (tendered < total) {
      throw new AppError(
        "PLAN_REQUIRED_PRO",
        "Partial/credit balances require Pro (₹499/month) or Business.",
      );
    }
    const changeDue = input.paymentMethod === "cash" && tendered > total ? tendered - total : 0;
    const changeReturned = Math.min(changeDue, Math.max(0, input.changeReturned ?? changeDue));
    const changeOwed = changeDue - changeReturned;
    if (changeOwed > 0) {
      throw new AppError(
        "PLAN_REQUIRED_PRO",
        "Saving unhanded change to customer account requires Pro (₹499/month) or Business.",
      );
    }

    const seq = ((await kv.get<number>(kSeq(shopId))) ?? 1000) + 1;
    await kv.set(kSeq(shopId), seq);

    const now = new Date().toISOString();
    const sale: Sale = {
      id: input.localTransactionId || uuid(),
      number: seq,
      date: now,
      lines,
      subtotal,
      discount,
      total,
      payment: input.paymentMethod,
      paidAmount: total,
      refundedAmount: 0,
      outstandingAmount: 0,
      amountTendered: tendered,
      changeDue,
      changeReturned,
      changeOwed: 0,
      paymentConfirmed: input.paymentConfirmed ?? true,
      paymentStatus: "paid",
      status: "completed",
      note: input.note,
      customerId: customer?.id,
      customer: customer
        ? { id: customer.id, name: customer.name, phone: customer.phone }
        : undefined,
      payments: [
        {
          id: uuid(),
          kind: "payment",
          method: input.paymentMethod,
          amount: total,
          reference: input.reference,
          date: now,
        },
      ],
    };

    // Update local stock if tracked
    const updatedProds = prods.map((p) => {
      if (!p.trackStock || p.stock === undefined) return p;
      const soldQty = lines.filter((l) => l.productId === p.id).reduce((a, l) => a + l.qty, 0);
      if (!soldQty) return p;
      return { ...p, stock: Math.max(0, p.stock - soldQty) };
    });
    await kv.set(kProducts(shopId), updatedProds);

    if (customer) {
      await kv.set(
        kCustomers(shopId),
        custs.map((c) =>
          c.id === customer.id
            ? {
                ...c,
                totalSpent: c.totalSpent + total,
                salesCount: c.salesCount + 1,
                lastPurchaseAt: now,
              }
            : c,
        ),
      );
    }

    await kv.set(kSales(shopId), [sale, ...sales]);
    return { ...sale, duplicate: false };
  },

  async listSales(
    shopId: string,
    input: ListSalesInput,
    kv: KV = getKV(),
  ): Promise<Paged<SaleSummary>> {
    const sales = await readArr<Sale>(kv, kSales(shopId));
    const q = (input.search ?? "").trim().toLowerCase();
    const today = new Date().toISOString().slice(0, 10);
    const weekAgo = Date.now() - 7 * 86400_000;
    const filtered = sales.filter((s) => {
      if (input.payment && s.payment !== input.payment) return false;
      if (input.range === "today" && s.date.slice(0, 10) !== today) return false;
      if (input.range === "week" && new Date(s.date).getTime() < weekAgo) return false;
      if (q) {
        const matchNum = String(s.number ?? "").includes(q);
        const matchCust = (s.customer?.name ?? "").toLowerCase().includes(q);
        const matchLine = s.lines.some((l) => l.name.toLowerCase().includes(q));
        if (!matchNum && !matchCust && !matchLine) return false;
      }
      return true;
    });
    const offset = input.offset ?? 0;
    const limit = input.limit ?? 50;
    const items: SaleSummary[] = filtered.slice(offset, offset + limit).map((s) => ({
      id: s.id,
      number: s.number ?? 0,
      date: s.date,
      total: s.total,
      payment: s.payment,
      paymentStatus: s.paymentStatus,
      outstandingAmount: s.outstandingAmount,
      status: s.status,
      itemCount: s.lines.reduce((a, l) => a + l.qty, 0),
      customerName: s.customer?.name,
    }));
    return { total: filtered.length, items };
  },

  async getSale(shopId: string, id: string, kv: KV = getKV()): Promise<Sale> {
    const sales = await readArr<Sale>(kv, kSales(shopId));
    const s = sales.find((x) => x.id === id);
    if (!s) throw new AppError("NOT_FOUND");
    return s;
  },

  async refundSale(
    shopId: string,
    saleId: string,
    reason: string,
    restock = false,
    kv: KV = getKV(),
  ): Promise<Sale> {
    const sales = await readArr<Sale>(kv, kSales(shopId));
    const idx = sales.findIndex((s) => s.id === saleId);
    if (idx < 0) throw new AppError("NOT_FOUND");
    const target = sales[idx]!;
    if (target.status !== "completed") throw new AppError("ALREADY_REFUNDED");
    const updated: Sale = {
      ...target,
      status: "refunded",
      refundReason: reason,
      refundedAmount: target.total,
    };
    const next = [...sales];
    next[idx] = updated;
    await kv.set(kSales(shopId), next);

    if (restock) {
      const prods = await readArr<Product>(kv, kProducts(shopId));
      await kv.set(
        kProducts(shopId),
        prods.map((p) => {
          if (!p.trackStock || p.stock === undefined) return p;
          const qty = target.lines
            .filter((l) => l.productId === p.id)
            .reduce((a, l) => a + l.qty, 0);
          return qty ? { ...p, stock: p.stock + qty } : p;
        }),
      );
    }
    return updated;
  },

  async dailySummary(shopId: string, date?: string, kv: KV = getKV()): Promise<DailySummary> {
    const targetDay = date || new Date().toISOString().slice(0, 10);
    const sales = (await readArr<Sale>(kv, kSales(shopId))).filter(
      (s) => s.date.slice(0, 10) === targetDay,
    );
    const completed = sales.filter((s) => s.status === "completed");
    const refunded = sales.filter((s) => s.status === "refunded");
    const sumMethod = (m: "cash" | "upi" | "card") =>
      completed.filter((s) => s.payment === m).reduce((a, s) => a + s.total, 0);

    const itemsSold = completed.reduce(
      (sum, s) => sum + s.lines.reduce((lSum, l) => lSum + l.qty, 0),
      0,
    );

    return {
      date: targetDay,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
      salesCount: completed.length,
      totalSales: completed.reduce((a, s) => a + s.total, 0),
      itemsSold,
      cash: sumMethod("cash"),
      upi: sumMethod("upi"),
      card: sumMethod("card"),
      credit: 0,
      collected: 0,
      refunds: refunded.reduce((a, s) => a + s.total, 0),
      refundCount: refunded.length,
      outstandingTotal: 0,
    };
  },

  async exportMigrationBundle(shopId: string, kv: KV = getKV()) {
    const [products, customers] = await Promise.all([
      readArr<Product>(kv, kProducts(shopId)),
      readArr<Customer>(kv, kCustomers(shopId)),
    ]);
    return {
      products: products.filter((p) => p.active),
      customers,
    };
  },

  async clearLocalData(shopId: string, kv: KV = getKV()) {
    await Promise.all([
      kv.del(kProducts(shopId)),
      kv.del(kCategories(shopId)),
      kv.del(kCustomers(shopId)),
      kv.del(kSales(shopId)),
      kv.del(kSeq(shopId)),
    ]);
  },
};

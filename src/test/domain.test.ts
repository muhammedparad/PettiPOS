import { describe, expect, it } from "vitest";
import {
  amountChars,
  formatQty,
  lineTotal,
  money,
  moneyAscii,
  parseAmount,
  percentOf,
  subtractMoney,
  sumMoney,
  toMinor,
} from "@/lib/money";
import {
  availableStock,
  cartTotals,
  findByBarcode,
  lineKey,
  refreshLines,
  stockLeft,
  unitPrice,
  type CartLine,
} from "@/lib/domain/cart";
import {
  checkoutSchema,
  customerInputSchema,
  fieldErrors,
  parseInput,
  paymentSchema,
  productInputSchema,
  saveProductSchema,
  shopPatchSchema,
  signUpSchema,
} from "@/lib/domain/validation";
import { AppError, transportError, unwrap } from "@/lib/errors";
import { stripNulls, type Product } from "@/lib/domain/types";
import { newId } from "@/lib/id";

const product = (over: Partial<Product> = {}): Product => ({
  id: "p1",
  name: "Tee",
  price: 499,
  trackStock: false,
  unit: "pcs",
  active: true,
  variants: [],
  ...over,
});

describe("money", () => {
  it("does arithmetic in minor units without float drift", () => {
    expect(sumMoney([0.1, 0.2])).toBe(0.3);
    expect(subtractMoney(1, 0.9)).toBe(0.1);
    expect(toMinor(1.005)).toBe(101);
    expect(toMinor(19.99)).toBe(1999);
    expect(lineTotal(699.5, 3)).toBe(2098.5);
    expect(lineTotal(33.33, 3)).toBe(99.99);
    expect(lineTotal(10, 0.333)).toBe(3.33);
    expect(lineTotal(0.05, 0.5)).toBe(0.03); // half-up like Postgres round()
    expect(percentOf(1999, 10)).toBe(199.9);
  });

  it("parses amounts strictly", () => {
    expect(parseAmount("1,299.50")).toBe(1299.5);
    expect(parseAmount("0")).toBe(0);
    expect(parseAmount("12.345")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("")).toBeNull();
    expect(amountChars("₹1,2a3.4")).toBe("123.4");
  });

  it("formats like the existing UI", () => {
    expect(money(1299, "INR")).toBe("₹1,299");
    expect(money(1299.5, "USD")).toBe("$1,299.5");
    expect(moneyAscii(1299.5, "INR")).toBe("Rs. 1,299.50");
    expect(formatQty(2)).toBe("2");
    expect(formatQty(1.25)).toBe("1.25");
  });
});

describe("cart", () => {
  const lines: CartLine[] = [
    { key: "a", productId: "a", qty: 2, name: "A", price: 499 },
    { key: "b", productId: "b", qty: 1, name: "B", price: 0.1 },
  ];

  it("computes subtotal, clamps discount and counts items", () => {
    expect(cartTotals(lines, 0)).toEqual({ subtotal: 998.1, discount: 0, total: 998.1, count: 3 });
    expect(cartTotals(lines, 100)).toEqual({
      subtotal: 998.1,
      discount: 100,
      total: 898.1,
      count: 3,
    });
    expect(cartTotals(lines, 5000).total).toBe(0);
    expect(cartTotals(lines, -5).discount).toBe(0);
    expect(cartTotals([], 10)).toEqual({ subtotal: 0, discount: 0, total: 0, count: 0 });
  });

  it("uses variant price overrides and tracks stock per variant", () => {
    const p = product({
      trackStock: true,
      stock: 5,
      variants: [
        { id: "v1", name: "Size", value: "M", stock: 2 },
        { id: "v2", name: "Size", value: "L", priceOverride: 549 },
      ],
    });
    expect(unitPrice(p, p.variants[0])).toBe(499);
    expect(unitPrice(p, p.variants[1])).toBe(549);
    expect(availableStock(p, p.variants[0])).toBe(2);
    expect(availableStock(p, p.variants[1])).toBe(5); // falls back to product stock
    expect(availableStock(p, undefined, false)).toBeUndefined(); // shop does not track
    expect(availableStock(product())).toBeUndefined();
    expect(stockLeft(p, true)).toBe(2);
    expect(stockLeft(product({ trackStock: true, stock: 7 }), true)).toBe(7);
    expect(lineKey("p", "v")).toBe("p:v");
  });

  it("refreshes prices from the catalogue and flags removed products", () => {
    const catalog = new Map([["a", product({ id: "a", name: "A2", price: 450 })]]);
    const out = refreshLines(lines, catalog);
    expect(out[0]).toMatchObject({ name: "A2", price: 450, unavailable: false });
    expect(out[1]).toMatchObject({ unavailable: true });
    expect(refreshLines(lines, null).every((l) => !l.unavailable)).toBe(true);
  });

  it("finds products and variants by barcode", () => {
    const ps = [
      product({ id: "a", barcode: "111" }),
      product({ id: "b", variants: [{ id: "v", name: "Size", value: "M", barcode: "222" }] }),
    ];
    expect(findByBarcode(ps, " 111 ")?.product.id).toBe("a");
    expect(findByBarcode(ps, "222")?.variant?.id).toBe("v");
    expect(findByBarcode(ps, "333")).toBeNull();
    expect(findByBarcode(ps, "")).toBeNull();
  });
});

describe("validation", () => {
  it("requires only a name and positive price for a product", () => {
    expect(parseInput(productInputSchema, { name: "  Linen   Shirt ", price: 1299 })).toEqual({
      name: "Linen Shirt",
      price: 1299,
    });
    expect(() => parseInput(productInputSchema, { name: "", price: 10 })).toThrowError(
      /product name/,
    );
    expect(() => parseInput(productInputSchema, { name: "X", price: -1 })).toThrow(AppError);
    expect(() => parseInput(productInputSchema, { name: "X", price: 0 })).toThrow(AppError);
    expect(() => parseInput(productInputSchema, { name: "X", price: 1.234 })).toThrow(AppError);
    const e = (() => {
      try {
        parseInput(productInputSchema, { name: "X", price: 1.234 });
      } catch (x) {
        return x as AppError;
      }
      return undefined;
    })();
    expect(e?.details).toEqual({ field: "price" });
  });

  it("validates variants, customers, payments and checkout payloads", () => {
    expect(() =>
      parseInput(saveProductSchema, {
        product: { name: "K", price: 1 },
        variants: [{ value: " " }],
      }),
    ).toThrow(AppError);
    expect(parseInput(customerInputSchema, { name: "Anjali", phone: "" })).toEqual({
      name: "Anjali",
    });
    expect(() => parseInput(customerInputSchema, { name: "Anjali", phone: "12" })).toThrow(/phone/);
    expect(() => parseInput(paymentSchema, { amount: 0, method: "cash" })).toThrow(AppError);
    expect(() => parseInput(paymentSchema, { amount: 10, method: "credit" })).toThrow(AppError);
    const id = newId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const ok = parseInput(checkoutSchema, {
      items: [{ productId: id, quantity: 2 }],
      paymentMethod: "cash",
      localTransactionId: id,
    });
    expect(ok.discount).toBe(0);
    expect(() =>
      parseInput(checkoutSchema, { items: [], paymentMethod: "cash", localTransactionId: id }),
    ).toThrow(AppError);
    expect(() =>
      parseInput(checkoutSchema, {
        items: [{ productId: id, quantity: 0 }],
        paymentMethod: "cash",
        localTransactionId: id,
      }),
    ).toThrow(AppError);
    expect(() =>
      parseInput(checkoutSchema, {
        items: [{ productId: "x", quantity: 1 }],
        paymentMethod: "cash",
        localTransactionId: id,
      }),
    ).toThrow(AppError);
    // the client cannot send prices — unknown keys are dropped
    const stripped = parseInput(checkoutSchema, {
      items: [{ productId: id, quantity: 1, price: 1 }],
      paymentMethod: "cash",
      localTransactionId: id,
      total: 1,
    });
    expect(stripped.items[0]).toEqual({ productId: id, quantity: 1 });
    expect("total" in stripped).toBe(false);
  });

  it("validates sign up and shop settings", () => {
    expect(
      fieldErrors(signUpSchema, { name: "", email: "bad", phone: "", password: "123" }),
    ).toEqual({
      name: "Enter your name",
      email: "Enter a valid email address",
      phone: "Enter your phone number",
      password: "Use at least 6 characters",
    });
    expect(
      parseInput(signUpSchema, {
        name: "M",
        email: " Me@Shop.COM ",
        phone: " +91 98765 43210 ",
        password: "secret1",
      }),
    ).toMatchObject({
      email: "me@shop.com",
      phone: "+91 98765 43210",
    });
    expect(() => parseInput(shopPatchSchema, { currency: "JPY" })).toThrow(AppError);
    expect(
      parseInput(shopPatchSchema, { receiptSettings: { footer: "  Visit   again " } }),
    ).toEqual({ receiptSettings: { footer: "Visit again" } });
  });
});

describe("errors", () => {
  it("unwraps results and maps transport failures", async () => {
    await expect(unwrap(Promise.resolve({ ok: true as const, data: 5 }))).resolves.toBe(5);
    await expect(
      unwrap(
        Promise.resolve({
          ok: false as const,
          error: { code: "OVERPAYMENT" as const, message: "Too much" },
        }),
      ),
    ).rejects.toMatchObject({ code: "OVERPAYMENT", message: "Too much" });
    await expect(unwrap(Promise.reject(new TypeError("Failed to fetch")))).rejects.toMatchObject({
      code: "NETWORK",
    });
    expect(transportError(new Error("boom")).code).toBe("SERVER_ERROR");
  });

  it("strips nulls from database JSON", () => {
    expect(stripNulls({ a: null, b: 1, c: { d: null, e: [{ f: null, g: 2 }] } })).toEqual({
      b: 1,
      c: { e: [{ g: 2 }] },
    });
  });
});

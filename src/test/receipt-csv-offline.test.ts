import { describe, expect, it, vi } from "vitest";
import { csvCell, mapHeaders, parseCsv, previewImport, templateCsv, toCsv } from "@/lib/domain/csv";
import { receiptText, whatsappNumber, whatsappUrl, type ReceiptData } from "@/lib/receipt/document";
import { canUseTextPdf, imagePdf, layoutReceipt, textReceiptPdf, winAnsi } from "@/lib/receipt/pdf";
import { qrDataUrl } from "@/lib/receipt/qr";
import { memoryKV } from "@/lib/offline/kv";
import {
  classify,
  listPending,
  putPending,
  syncPending,
  type PendingSale,
} from "@/lib/offline/queue";
import { AppError } from "@/lib/errors";
import type { Sale } from "@/lib/domain/types";
import { mapAuthError, mapDbError, safeNext } from "@/lib/server/run.server";

vi.mock("@tanstack/react-start/server", () => ({
  getRequestUrl: () => new URL("https://sello.test/x"),
  getCookies: () => ({}),
  setCookie: () => undefined,
  getRequestProtocol: () => "https",
}));

const receipt: ReceiptData = {
  shopName: "Trend Wear",
  shopPhone: "98470 12345",
  currency: "INR",
  number: 1001,
  date: "2026-11-26T10:30:00.000Z",
  status: "completed",
  customerName: "Anjali",
  customerPhone: "98470 11111",
  lines: [
    { name: "Linen Shirt", price: 1299, qty: 2, rowTotal: 2598 },
    { name: "Kurta", variantLabel: "M", price: 899, qty: 1, rowTotal: 899 },
  ],
  subtotal: 3497,
  discount: 97,
  total: 3400,
  payment: "credit",
  paidAmount: 1000,
  outstandingAmount: 2400,
  paymentStatus: "partial",
};

describe("CSV", () => {
  it("parses quoted fields, escaped quotes, newlines, CRLF and BOM", () => {
    const rows = parseCsv(
      '﻿name,price\r\n"Shirt, linen",1299\r\n"He said ""hi""",5\n"two\nlines",3\n\n',
    );
    expect(rows).toEqual([
      ["name", "price"],
      ["Shirt, linen", "1299"],
      ['He said "hi"', "5"],
      ["two\nlines", "3"],
    ]);
  });

  it("round-trips through toCsv and neutralises formula injection", () => {
    expect(parseCsv(toCsv([["a,b", 'q"t', 3]]))).toEqual([["a,b", 'q"t', "3"]]);
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-12.5")).toBe("-12.5");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });

  it("maps common header names", () => {
    expect(mapHeaders(["Product Name", "MRP", "Qty", "SKU", "cost_price", "Category"])).toEqual({
      name: 0,
      price: 1,
      stock: 2,
      barcode: 3,
      costPrice: 4,
      category: 5,
    });
  });

  it("previews an import, separating valid rows from problems", () => {
    const csv =
      "name,price,stock,barcode,category\nTee,499,10,111,Tops\n,100,,,\nShirt,abc,,,\nTee,499,,,\nSocks,₹249,,222,\nDup,1,,222,\nFree,0,,,\n";
    const p = previewImport(csv);
    expect(p.totalRows).toBe(7);
    expect(p.valid.map((r) => [r.row, r.name, r.price])).toEqual([
      [2, "Tee", 499],
      [6, "Socks", 249],
    ]);
    expect(p.invalid.map((r) => r.row)).toEqual([3, 4, 5, 7, 8]);
    expect(p.invalid.find((r) => r.row === 5)?.message).toBe("Duplicate name in file");
    expect(p.invalid.find((r) => r.row === 7)?.message).toBe("Duplicate barcode in file");
  });

  it("requires name and price columns, and the template is importable", () => {
    expect(previewImport("title,cost\nA,1\n").mapping.price).toBeUndefined();
    const t = previewImport(templateCsv());
    expect(t.invalid).toEqual([]);
    expect(t.valid).toHaveLength(2);
  });
});

describe("receipts", () => {
  it("builds a WhatsApp message with the secure link and balance due", () => {
    const t = receiptText(receipt, "https://sello.test/r/abc");
    expect(t).toContain("*Trend Wear*");
    expect(t).toContain("Receipt #1001");
    expect(t).toContain("2 × Linen Shirt — ₹2,598");
    expect(t).toContain("1 × Kurta (M) — ₹899");
    expect(t).toContain("*Total: ₹3,400*");
    expect(t).toContain("Balance due: ₹2,400");
    expect(t).toContain("View receipt: https://sello.test/r/abc");
    expect(t).not.toMatch(/\n\n\n/);
    expect(whatsappNumber("98470 12345")).toBe("919847012345");
    expect(whatsappNumber("+971 50 123 4567")).toBe("971501234567");
    expect(whatsappUrl("hi there", undefined)).toBe("https://wa.me/?text=hi%20there");
  });

  it("produces a structurally valid text PDF with correct xref offsets", () => {
    expect(canUseTextPdf(receipt)).toBe(true);
    const bytes = textReceiptPdf(receipt);
    const s = new TextDecoder("latin1").decode(bytes);
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    const startxref = Number(/startxref\n(\d+)/.exec(s)![1]);
    expect(s.slice(startxref, startxref + 4)).toBe("xref");
    const offsets = [...s.slice(startxref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
      Number(m[1]),
    );
    offsets.forEach((off, i) =>
      expect(s.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`),
    );
    expect(s).toContain("(Rs. 3,400) Tj");
    expect(s).toContain("(Balance due) Tj");
    expect(s).toContain("/BaseFont /Helvetica");
  });

  it("switches to an image PDF for scripts standard fonts cannot draw", () => {
    expect(winAnsi("Café €5")).not.toBeNull();
    expect(winAnsi("മുണ്ട്")).toBeNull();
    expect(
      canUseTextPdf({
        ...receipt,
        lines: [{ name: "കസവ് മുണ്ട്", price: 1, qty: 1, rowTotal: 1 }],
      }),
    ).toBe(false);
    const pdf = new TextDecoder("latin1").decode(
      imagePdf(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), 10, 20, 100, 200, "Receipt #1"),
    );
    expect(pdf).toContain("/Filter /DCTDecode");
    expect(pdf).toContain("/MediaBox [0 0 100.00 200.00]");
  });

  it("lays out every line and grows the page with content", () => {
    const short = layoutReceipt({ ...receipt, lines: receipt.lines.slice(0, 1) }).height;
    const long = layoutReceipt({
      ...receipt,
      lines: Array.from({ length: 30 }, (_, i) => ({
        name: `Item ${i}`,
        price: 1,
        qty: 1,
        rowTotal: 1,
      })),
    }).height;
    expect(long).toBeGreaterThan(short + 500);
  });

  it("makes a local QR code (no third-party service)", () => {
    const url = qrDataUrl("https://sello.test/r/AbCdEfGhIjKlMnOpQrStUvWxYz012345");
    expect(url.startsWith("data:image/svg+xml")).toBe(true);
    expect(decodeURIComponent(url)).toContain('<path d="M');
  });
});

describe("offline queue", () => {
  const sale = (n: number) => ({ id: `s${n}`, number: 1000 + n }) as Sale;
  const pending = (
    id: string,
    createdAt: string,
    status: PendingSale["status"] = "pending",
  ): PendingSale => ({
    id,
    userId: "u1",
    createdAt,
    status,
    attempts: 0,
    preview: sale(0),
    payload: { items: [], discount: 0, paymentMethod: "cash", localTransactionId: id },
  });

  it("syncs oldest first and removes only confirmed sales", async () => {
    const kv = memoryKV();
    await putPending(kv, pending("b", "2026-01-02"));
    await putPending(kv, pending("a", "2026-01-01"));
    const seen: string[] = [];
    const r = await syncPending(kv, "u1", async (p) => {
      seen.push(p.localTransactionId);
      return sale(seen.length);
    });
    expect(seen).toEqual(["a", "b"]);
    expect(r.synced).toHaveLength(2);
    expect(await listPending(kv, "u1")).toEqual([]);
  });

  it("keeps sales and stops on network errors; parks business conflicts", async () => {
    const kv = memoryKV();
    await putPending(kv, pending("a", "2026-01-01"));
    await putPending(kv, pending("b", "2026-01-02"));
    let r = await syncPending(kv, "u1", async () => {
      throw new AppError("NETWORK");
    });
    expect(r.stoppedBy?.code).toBe("NETWORK");
    let left = await listPending(kv, "u1");
    expect(left.map((p) => [p.id, p.status, p.attempts])).toEqual([
      ["a", "pending", 1],
      ["b", "pending", 0],
    ]);

    r = await syncPending(kv, "u1", async (p) => {
      if (p.localTransactionId === "a") throw new AppError("INSUFFICIENT_STOCK", "Only 1 left");
      return sale(2);
    });
    expect(r.conflicts.map((c) => c.id)).toEqual(["a"]);
    left = await listPending(kv, "u1");
    expect(left.map((p) => [p.id, p.status, p.lastError?.message])).toEqual([
      ["a", "conflict", "Only 1 left"],
    ]);

    // conflicts are skipped by the automatic sync, but can be forced explicitly
    const calls: unknown[] = [];
    await syncPending(kv, "u1", async (p) => {
      calls.push(p);
      return sale(3);
    });
    expect(calls).toHaveLength(0);
    await syncPending(
      kv,
      "u1",
      async (p) => {
        calls.push(p);
        return sale(3);
      },
      { only: "a", force: true },
    );
    expect(calls).toEqual([expect.objectContaining({ localTransactionId: "a", force: true })]);
    expect(await listPending(kv, "u1")).toEqual([]);
  });

  it("classifies errors", () => {
    expect(classify(new AppError("NETWORK"))).toBe("retry");
    expect(classify(new AppError("UNAUTHENTICATED"))).toBe("retry");
    expect(classify(new AppError("PRICE_CHANGED"))).toBe("conflict");
    expect(classify(new Error("x"))).toBe("retry");
  });

  it("isolates queues per user", async () => {
    const kv = memoryKV();
    await putPending(kv, pending("a", "2026-01-01"));
    expect(await listPending(kv, "someone-else")).toEqual([]);
  });
});

describe("server error mapping", () => {
  it("maps database errors to safe app errors", () => {
    expect(
      mapDbError({
        code: "P0001",
        message: "INSUFFICIENT_STOCK",
        hint: "Only 2 left of Tee.",
        details: '{"available":2}',
      }),
    ).toMatchObject({
      code: "INSUFFICIENT_STOCK",
      message: "Only 2 left of Tee.",
      details: { available: 2 },
    });
    expect(
      mapDbError({
        code: "23505",
        message: 'duplicate key value violates unique constraint "categories_shop_name_uniq"',
      }).code,
    ).toBe("DUPLICATE_NAME");
    expect(
      mapDbError({
        code: "23505",
        message: 'violates unique constraint "customers_shop_phone_uniq"',
      }).code,
    ).toBe("DUPLICATE_PHONE");
    expect(mapDbError({ code: "42501", message: "permission denied for table sales" }).code).toBe(
      "FORBIDDEN",
    );
    expect(mapDbError({ code: "PGRST301", message: "JWT expired" }).code).toBe("UNAUTHENTICATED");
    const unknown = mapDbError({
      code: "XX000",
      message: "internal: relation public.secret_table",
    });
    expect(unknown.code).toBe("SERVER_ERROR");
    expect(unknown.message).not.toContain("secret_table");
    // a P0001 message that is not one of our codes is not echoed to users
    expect(mapDbError({ code: "P0001", message: "something internal" }).code).toBe("SERVER_ERROR");
  });

  it("maps auth errors without revealing account existence", () => {
    expect(
      mapAuthError({ code: "invalid_credentials", message: "Invalid login credentials" }).code,
    ).toBe("AUTH_INVALID_CREDENTIALS");
    expect(mapAuthError({ code: "email_not_confirmed" }).code).toBe("AUTH_EMAIL_NOT_CONFIRMED");
    expect(mapAuthError({ code: "over_email_send_rate_limit", status: 429 }).code).toBe(
      "RATE_LIMITED",
    );
    expect(mapAuthError({ code: "otp_expired" }).code).toBe("AUTH_LINK_INVALID");
    expect(
      mapAuthError({ code: "weak_password", message: "Password should contain a digit" }).message,
    ).toContain("digit");
  });

  it("only allows same-site relative redirects", () => {
    expect(safeNext("/reset-password")).toBe("/reset-password");
    expect(safeNext("//evil.com")).toBe("/sell");
    expect(safeNext("https://evil.com")).toBe("/sell");
    expect(safeNext("/\\evil.com")).toBe("/sell");
    expect(safeNext(undefined, "/setup")).toBe("/setup");
  });
});

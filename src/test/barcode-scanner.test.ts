import { describe, expect, it, vi } from "vitest";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import {
  barcodeLookupCandidates,
  createZxingReader,
  formatZxingBarcodeFormat,
  normalizeBarcode,
  probeNativeBarcodeDetector,
  TARGET_BARCODE_FORMATS,
  ZXING_RETAIL_FORMATS,
} from "@/lib/barcode/decoder";
import { findByBarcode } from "@/lib/domain/cart";
import type { Product } from "@/lib/domain/types";

const makeProduct = (over: Partial<Product> = {}): Product => ({
  id: "p-1",
  name: "Green Tea",
  price: 120,
  trackStock: false,
  unit: "pcs",
  active: true,
  variants: [],
  ...over,
});

describe("barcode normalization & retail lookup", () => {
  it("strips control characters and whitespace without altering valid codes", () => {
    expect(normalizeBarcode("  8901030875234\r\n")).toBe("8901030875234");
    expect(normalizeBarcode("\tITEM-128A\0 ")).toBe("ITEM-128A");
    expect(normalizeBarcode("0012345")).toBe("0012345");
  });

  it("generates safe UPC-A / EAN-13 leading-zero lookup candidates", () => {
    expect(barcodeLookupCandidates("012345678905")).toEqual(["012345678905", "0012345678905"]);
    expect(barcodeLookupCandidates("0012345678905")).toEqual(["0012345678905", "012345678905"]);
    expect(barcodeLookupCandidates("8901030875234")).toEqual(["8901030875234"]);
    expect(barcodeLookupCandidates("SKU-CODE128-99")).toEqual(["SKU-CODE128-99"]);
  });

  it("matches exact barcodes first, then safe UPC-A / EAN-13 zero-prefix equivalents", () => {
    const products = [
      makeProduct({ id: "p-upc", name: "Soda", barcode: "012345678905" }),
      makeProduct({ id: "p-128", name: "Bottle", barcode: "PETTI-001" }),
      makeProduct({
        id: "p-var",
        name: "Tee",
        variants: [{ id: "v-1", name: "Size", value: "M", barcode: "96385074" }],
      }),
    ];

    expect(findByBarcode(products, "012345678905")?.product.id).toBe("p-upc");
    expect(findByBarcode(products, "0012345678905")?.product.id).toBe("p-upc");
    expect(findByBarcode(products, "PETTI-001\n")?.product.id).toBe("p-128");
    expect(findByBarcode(products, "96385074")?.variant?.id).toBe("v-1");
    expect(findByBarcode(products, "99999999")).toBeNull();
  });
});

describe("native BarcodeDetector probing", () => {
  it("reports unsupported when BarcodeDetector is absent", async () => {
    const res = await probeNativeBarcodeDetector(undefined);
    expect(res.available).toBe(false);
    expect(res.initStatus).toBe("unsupported");
    expect(res.detector).toBeNull();
  });

  it("reports failed cleanly instead of assuming native works when getSupportedFormats throws", async () => {
    const BadBD = class {
      static async getSupportedFormats(): Promise<string[]> {
        throw new Error("Shape detection unavailable");
      }
      async detect() {
        return [];
      }
    };
    const res = await probeNativeBarcodeDetector(BadBD);
    expect(res.initStatus).toBe("failed");
    expect(res.detector).toBeNull();
  });

  it("intersects supported formats so unsupported formats never break constructor", async () => {
    const receivedOpts: unknown[] = [];
    const PartialBD = class {
      static async getSupportedFormats() {
        return ["qr_code", "ean_13", "code_128"];
      }
      constructor(opts?: { formats?: string[] }) {
        receivedOpts.push(opts);
      }
      async detect() {
        return [];
      }
    };
    const res = await probeNativeBarcodeDetector(PartialBD);
    expect(res.initStatus).toBe("ready");
    expect(res.activeFormats).toEqual(["ean_13", "code_128"]);
    expect(receivedOpts[0]).toEqual({ formats: ["ean_13", "code_128"] });
  });

  it("falls back when native BarcodeDetector supports none of the target 1D retail formats", async () => {
    const QrOnlyBD = class {
      static async getSupportedFormats() {
        return ["qr_code"];
      }
      async detect() {
        return [];
      }
    };
    const res = await probeNativeBarcodeDetector(QrOnlyBD);
    expect(res.initStatus).toBe("unsupported");
    expect(res.detector).toBeNull();
  });
});

describe("ZXing reader configuration", () => {
  it("enables TRY_HARDER and all 5 retail 1D formats", () => {
    const reader = createZxingReader();
    expect(reader.hints.get(DecodeHintType.TRY_HARDER)).toBe(true);
    expect(reader.hints.get(DecodeHintType.POSSIBLE_FORMATS)).toEqual(ZXING_RETAIL_FORMATS);
    expect(TARGET_BARCODE_FORMATS).toEqual(["ean_13", "ean_8", "upc_a", "upc_e", "code_128"]);
    expect(formatZxingBarcodeFormat(BarcodeFormat.EAN_13)).toBe("ean_13");
    expect(formatZxingBarcodeFormat(BarcodeFormat.CODE_128)).toBe("code_128");
  });
});

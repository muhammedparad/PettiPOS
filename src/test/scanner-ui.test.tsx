// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { Scanner } from "@/components/sello/Scanner";
import type { Product } from "@/lib/domain/types";

const CATALOG: Product[] = [
  {
    id: "prod-ean13",
    name: "Masala Chai",
    price: 90,
    trackStock: false,
    unit: "pcs",
    active: true,
    barcode: "8901030875234",
    variants: [],
  },
  {
    id: "prod-c128",
    name: "Coffee Tin",
    price: 250,
    trackStock: false,
    unit: "pcs",
    active: true,
    barcode: "SKU-128-ALPHA",
    variants: [],
  },
];

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

vi.mock("@/lib/hooks/queries", () => ({
  useCatalog: () => ({ products: CATALOG, complete: true }),
}));

vi.mock("@/lib/services", () => ({
  productService: { findByBarcode: vi.fn().mockResolvedValue(null) },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const decoderMocks = vi.hoisted(() => ({
  decodeSourceWithZxing: vi.fn<
    (...args: unknown[]) => {
      value: string;
      rawValue: string;
      format: string;
      engine: "zxing";
      pass: string;
    } | null
  >(),
}));

vi.mock("@/lib/barcode/decoder", () => ({
  createZxingReader: () => ({}),
  createCanvasPool: () => ({
    full: document.createElement("canvas"),
    aux: document.createElement("canvas"),
  }),
  decodeSourceWithZxing: (...args: unknown[]) => decoderMocks.decodeSourceWithZxing(...args),
}));

function createMockStream(label = "Rear Camera") {
  const stop = vi.fn();
  const applyConstraints = vi.fn().mockResolvedValue(undefined);
  const track = {
    kind: "video",
    label,
    stop,
    applyConstraints,
    getCapabilities: () => ({ torch: true, zoom: { min: 1, max: 4 }, focusMode: ["continuous"] }),
  };
  return {
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
    stop,
  };
}

describe("Scanner component lifecycle & fallback", () => {
  const origMediaDevices = navigator.mediaDevices;
  const origBarcodeDetector = (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
  const origPlay = HTMLMediaElement.prototype.play;

  beforeEach(() => {
    decoderMocks.decodeSourceWithZxing.mockReset().mockReturnValue(null);
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(HTMLVideoElement.prototype, "readyState", {
      configurable: true,
      get: () => 4,
    });
    Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", {
      configurable: true,
      get: () => 1280,
    });
    Object.defineProperty(HTMLVideoElement.prototype, "videoHeight", {
      configurable: true,
      get: () => 720,
    });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: origMediaDevices,
    });
    if (origBarcodeDetector === undefined) {
      delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;
    } else {
      (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector = origBarcodeDetector;
    }
    HTMLMediaElement.prototype.play = origPlay;
    vi.useRealTimers();
  });

  it("shows permission denied state cleanly when camera access is rejected", async () => {
    const err = new Error("Permission denied");
    err.name = "NotAllowedError";
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(err),
      },
    });

    render(<Scanner onClose={vi.fn()} onFound={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText("Camera permission denied")).toBeTruthy();
    });
  });

  it("shows camera unavailable state cleanly when no camera exists", async () => {
    const err = new Error("Requested device not found");
    err.name = "NotFoundError";
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(err),
      },
    });

    render(<Scanner onClose={vi.fn()} onFound={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText("Camera not available")).toBeTruthy();
    });
  });

  it("switches camera cleanly, stops old stream tracks, and cleans up on unmount", async () => {
    const rear = createMockStream("Rear Camera");
    const front = createMockStream("Front Camera");
    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce(rear.stream)
      .mockResolvedValueOnce(front.stream);

    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: vi.fn().mockResolvedValue([
          { kind: "videoinput", deviceId: "cam-rear", label: "Rear Camera" },
          { kind: "videoinput", deviceId: "cam-front", label: "Front Camera" },
        ]),
      },
    });
    delete (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector;

    const { unmount } = render(<Scanner onClose={vi.fn()} onFound={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText("ZXing live")).toBeTruthy();
      expect(screen.getByLabelText("Toggle torch")).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText("Switch camera"));
    await waitFor(() => {
      expect(rear.stop).toHaveBeenCalled();
      expect(getUserMedia).toHaveBeenCalledTimes(2);
    });

    unmount();
    expect(front.stop).toHaveBeenCalled();
  });

  it("falls back automatically from broken native BarcodeDetector to ZXing and detects product + enforces duplicate cooldown", async () => {
    const rear = createMockStream("Rear Camera");
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue(rear.stream) },
    });

    // Broken native BarcodeDetector throws repeatedly on video element
    (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector = class {
      static async getSupportedFormats() {
        return ["ean_13", "code_128"];
      }
      async detect() {
        throw new Error("Video frame decode unsupported");
      }
    };

    // After fallback activates, ZXing detects Masala Chai twice in consecutive frames
    decoderMocks.decodeSourceWithZxing.mockReturnValue({
      value: "8901030875234",
      rawValue: "8901030875234",
      format: "ean_13",
      engine: "zxing",
      pass: "full",
    });

    const onFound = vi.fn().mockReturnValue(true);
    render(<Scanner onClose={vi.fn()} onFound={onFound} />);

    // Wait for runtime circuit-breaker (4 native errors -> fallback to ZXing -> product added)
    await waitFor(
      () => {
        expect(screen.getByText("ZXing live")).toBeTruthy();
        expect(onFound).toHaveBeenCalledTimes(1);
        expect(screen.getByText(/Added Masala Chai/)).toBeTruthy();
      },
      { timeout: 4000 },
    );

    // Additional frames while same barcode stays in view do NOT trigger duplicate additions
    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });
    expect(onFound).toHaveBeenCalledTimes(1);

    // Tapping "Scan same again" unlocks duplicate guard cleanly
    fireEvent.click(screen.getByText("Scan same again"));
    await waitFor(
      () => {
        expect(onFound).toHaveBeenCalledTimes(2);
      },
      { timeout: 2000 },
    );
  });

  it("reads fast USB keyboard wedge barcode input even while camera modal is open", async () => {
    const err = new Error("No camera");
    err.name = "NotFoundError";
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(err) },
    });

    const onFound = vi.fn().mockReturnValue(true);
    const onClose = vi.fn();
    render(<Scanner onClose={onClose} onFound={onFound} />);
    await waitFor(() => expect(screen.getByText("Camera not available")).toBeTruthy());

    for (const ch of "8901030875234") {
      fireEvent.keyDown(document.body, { key: ch });
    }
    fireEvent.keyDown(document.body, { key: "Enter" });

    await waitFor(() => {
      expect(onFound).toHaveBeenCalledWith(expect.objectContaining({ product: CATALOG[0] }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("handles unknown barcodes without auto-creating products and supports manual Code 128 + USB wedge entry", async () => {
    const err = new Error("No camera");
    err.name = "NotFoundError";
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia: vi.fn().mockRejectedValue(err) },
    });

    const onFound = vi.fn().mockReturnValue(true);
    const onClose = vi.fn();
    render(<Scanner onClose={onClose} onFound={onFound} />);
    await waitFor(() => expect(screen.getByText("Camera not available")).toBeTruthy());

    // Unknown manual barcode -> shows prompt & Add product link
    const input = screen.getByPlaceholderText(/Enter barcode manually/);
    fireEvent.change(input, { target: { value: "0000000000000" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => {
      expect(screen.getByText(/No product with barcode “0000000000000”/)).toBeTruthy();
    });
    expect(onFound).not.toHaveBeenCalled();

    // Try again -> manual Code 128 alphanumeric entry -> found & closes
    fireEvent.click(screen.getByText("Try again"));
    const input2 = screen.getByPlaceholderText(/Enter barcode manually/);
    fireEvent.change(input2, { target: { value: "SKU-128-ALPHA" } });
    fireEvent.submit(input2.closest("form")!);
    await waitFor(() => {
      expect(onFound).toHaveBeenCalledWith(expect.objectContaining({ product: CATALOG[1] }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });
});

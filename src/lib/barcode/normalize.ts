export const TARGET_BARCODE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"] as const;
export type TargetBarcodeFormat = (typeof TARGET_BARCODE_FORMATS)[number];

export type NativeDetectedBarcode = {
  rawValue?: string;
  format?: string;
};

export type NativeDetectorLike = {
  detect: (
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmapSource,
  ) => Promise<NativeDetectedBarcode[]>;
};

export type NativeDetectorCtor = {
  new (opts?: { formats?: string[] }): NativeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

export type DecodeResult = {
  value: string;
  rawValue: string;
  format: string;
  engine: "native" | "zxing";
  pass: string;
};

export type NativeProbeResult = {
  available: boolean;
  supportedFormats: string[];
  activeFormats: TargetBarcodeFormat[];
  detector: NativeDetectorLike | null;
  initStatus: "ready" | "unsupported" | "failed";
  error?: string;
};

export type ScannerDiagnostics = {
  permissionStatus: "pending" | "granted" | "denied" | "unavailable";
  selectedDevice: string;
  facing: "environment" | "user";
  streamStatus: "idle" | "starting" | "active" | "stopped" | "error";
  videoReadyState: number;
  videoDimensions: { width: number; height: number };
  supportedNativeFormats: string[];
  nativeInitStatus: "pending" | "ready" | "unsupported" | "failed";
  zxingInitStatus: "idle" | "ready" | "failed";
  activeEngine: "native" | "zxing";
  frameProcessing: boolean;
  attemptCount: number;
  lastDecodeError: string | null;
  successCount: number;
  lastDetected: {
    format: string;
    value: string;
    engine: "native" | "zxing";
    pass: string;
  } | null;
  lastLookupResult: "found" | "not_found" | "error" | null;
  capabilities: { torch: boolean; zoom: boolean; continuousFocus: boolean };
};

export function createInitialDiagnostics(facing: "environment" | "user"): ScannerDiagnostics {
  return {
    permissionStatus: "pending",
    selectedDevice: "",
    facing,
    streamStatus: "idle",
    videoReadyState: 0,
    videoDimensions: { width: 0, height: 0 },
    supportedNativeFormats: [],
    nativeInitStatus: "pending",
    zxingInitStatus: "idle",
    activeEngine: "zxing",
    frameProcessing: false,
    attemptCount: 0,
    lastDecodeError: null,
    successCount: 0,
    lastDetected: null,
    lastLookupResult: null,
    capabilities: { torch: false, zoom: false, continuousFocus: false },
  };
}

export function logScannerDev(event: string, data?: Record<string, unknown>) {
  if (import.meta.env.DEV) {
    console.debug(`[PettiPOS:Scanner] ${event}`, data ?? "");
  }
}

/**
 * Strips framing whitespace and scanner control bytes without mutating digits or SKU characters.
 */
export function normalizeBarcode(raw: string): string {
  return Array.from(raw)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("")
    .trim();
}

/**
 * Returns candidate lookup keys starting with exact match, plus safe UPC-A (12-digit) <-> EAN-13 ('0'+12)
 * representation variants when numeric length matches retail standards.
 */
export function barcodeLookupCandidates(raw: string): string[] {
  const code = normalizeBarcode(raw);
  if (!code) return [];
  const out = [code];
  if (/^\d{13}$/.test(code) && code.startsWith("0")) {
    out.push(code.slice(1));
  } else if (/^\d{12}$/.test(code)) {
    out.push(`0${code}`);
  }
  return out;
}

/**
 * Probes native BarcodeDetector safely: validates getSupportedFormats() intersection with target formats
 * and avoids throwing if native API is incomplete or broken.
 */
export async function probeNativeBarcodeDetector(
  BD: NativeDetectorCtor | undefined = typeof window !== "undefined"
    ? (window as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector
    : undefined,
): Promise<NativeProbeResult> {
  if (!BD) {
    return {
      available: false,
      supportedFormats: [],
      activeFormats: [],
      detector: null,
      initStatus: "unsupported",
    };
  }

  let supportedFormats: string[] = [];
  try {
    if (typeof BD.getSupportedFormats === "function") {
      supportedFormats = await BD.getSupportedFormats();
    } else {
      supportedFormats = [...TARGET_BARCODE_FORMATS];
    }
  } catch (err) {
    return {
      available: true,
      supportedFormats: [],
      activeFormats: [],
      detector: null,
      initStatus: "failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const activeFormats = TARGET_BARCODE_FORMATS.filter((f) => supportedFormats.includes(f));
  if (activeFormats.length === 0) {
    return {
      available: true,
      supportedFormats,
      activeFormats: [],
      detector: null,
      initStatus: "unsupported",
      error: "No retail 1D formats supported by native BarcodeDetector",
    };
  }

  try {
    const detector = new BD({ formats: activeFormats });
    return {
      available: true,
      supportedFormats,
      activeFormats,
      detector,
      initStatus: "ready",
    };
  } catch (err) {
    return {
      available: true,
      supportedFormats,
      activeFormats,
      detector: null,
      initStatus: "failed",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

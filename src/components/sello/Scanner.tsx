import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { CameraOff, Check, Keyboard, Loader2, RefreshCw, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findByBarcode } from "@/lib/domain/cart";
import type { Product, Variant } from "@/lib/domain/types";
import { errorCode, errorMessage } from "@/lib/errors";
import { useCatalog } from "@/lib/hooks/queries";
import { productService } from "@/lib/services";
import { toast } from "sonner";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = {
  new (opts?: { formats?: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};
type Hit = { product: Product; variant?: Variant | undefined };

const SUPPORTED_BD_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"];
const SESSION_DEDUPE_MS = 2800;

/** Barcode → product (and option). Looks in the loaded catalogue first, then asks the server. */
export function useBarcodeLookup() {
  const { products, complete } = useCatalog();
  return useCallback(
    async (code: string): Promise<Hit | null> => {
      const local = findByBarcode(products, code);
      if (local) return local;
      if (complete) return null;
      try {
        const r = await productService.findByBarcode(code);
        if (!r) return null;
        const variant = r.variantId ? r.product.variants.find((v) => v.id === r.variantId) : undefined;
        return { product: r.product, variant };
      } catch (e) {
        if (errorCode(e) !== "NETWORK") toast.error(errorMessage(e));
        return null;
      }
    },
    [products, complete],
  );
}

/**
 * USB / Bluetooth scanners type the code very fast and press Enter. Capture that when no
 * input is focused, so scanning works anywhere on the Sell screen (even alongside camera mode).
 */
export function useBarcodeWedge(onScan: (code: string) => void, enabled: boolean) {
  const cb = useRef(onScan);
  cb.current = onScan;
  useEffect(() => {
    if (!enabled) return;
    let buf = "";
    let last = 0;
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      const now = performance.now();
      if (now - last > 60) buf = "";
      last = now;
      if (e.key === "Enter") {
        if (buf.length >= 4) {
          e.preventDefault();
          cb.current(buf);
        }
        buf = "";
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) buf += e.key;
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [enabled]);
}

export function Scanner({ onClose, onFound }: { onClose: () => void; onFound: (hit: Hit) => void }) {
  const lookup = useBarcodeLookup();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [state, setState] = useState<"starting" | "live" | "denied">("starting");
  const [decoderName, setDecoderName] = useState<"native" | "zxing">("native");
  const [manual, setManual] = useState("");
  const [unknown, setUnknown] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Duplicate prevention during a single camera session
  const sessionSeenRef = useRef<Set<string>>(new Set());
  const lastFrameAtRef = useRef<Map<string, number>>(new Map());
  const inFlightCodeRef = useRef<string | null>(null);

  const processCode = useCallback(
    async (rawCode: string, fromCamera: boolean) => {
      const code = rawCode.trim();
      if (!code || inFlightCodeRef.current === code) return;

      if (fromCamera) {
        const lastTs = lastFrameAtRef.current.get(code) ?? 0;
        if (Date.now() - lastTs < SESSION_DEDUPE_MS || sessionSeenRef.current.has(code)) {
          return;
        }
        lastFrameAtRef.current.set(code, Date.now());
      }

      inFlightCodeRef.current = code;
      setBusy(true);
      try {
        const hit = await lookup(code);
        if (hit) {
          if (fromCamera) sessionSeenRef.current.add(code);
          const label = `${hit.product.name}${hit.variant ? ` (${hit.variant.value})` : ""}`;
          onFound(hit);
          setLastAdded(label);
          setUnknown(null);
          toast.success(`${label} added`);
          if (!fromCamera) onClose();
        } else {
          setUnknown(code);
        }
      } finally {
        inFlightCodeRef.current = null;
        setBusy(false);
      }
    },
    [lookup, onFound, onClose],
  );

  const processRef = useRef(processCode);
  processRef.current = processCode;

  // Continue supporting USB hardware scanner even while modal is open
  useBarcodeWedge((code) => void processRef.current(code, false), true);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let raf = 0;
    let stopped = false;
    let zxingControls: { stop: () => void } | undefined;

    setState("starting");

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera API");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing } },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setState("live");

        // Prefer native BarcodeDetector when available & supporting target 1D formats; else ZXing fallback
        const BD = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
        let useNative = false;
        if (BD) {
          try {
            const supported = BD.getSupportedFormats ? await BD.getSupportedFormats() : SUPPORTED_BD_FORMATS;
            useNative = SUPPORTED_BD_FORMATS.some((f) => supported.includes(f));
          } catch {
            useNative = true;
          }
        }

        if (useNative && BD) {
          setDecoderName("native");
          const detector = new BD({ formats: SUPPORTED_BD_FORMATS });
          const loop = async () => {
            if (stopped || !videoRef.current) return;
            try {
              const results = await detector.detect(videoRef.current);
              if (results[0]?.rawValue) {
                await processRef.current(results[0].rawValue, true);
              }
            } catch {
              // ignore transient frame read errors
            }
            if (!stopped) raf = requestAnimationFrame(loop);
          };
          void loop();
        } else if (videoRef.current) {
          setDecoderName("zxing");
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8,
            BarcodeFormat.UPC_A,
            BarcodeFormat.UPC_E,
            BarcodeFormat.CODE_128,
          ]);
          const reader = new BrowserMultiFormatReader(hints);
          zxingControls = await reader.decodeFromStream(stream, videoRef.current, (result) => {
            if (stopped || !result) return;
            const text = result.getText();
            if (text) void processRef.current(text, true);
          });
        }
      } catch {
        if (!stopped) setState("denied");
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      try {
        zxingControls?.stop();
      } catch {
        // ignore stop errors
      }
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-foreground/95 text-background animate-rise">
      <div className="flex h-16 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <p className="font-semibold">Scan barcode</p>
          <span className="rounded-full bg-background/15 px-2 py-0.5 text-[11px] font-medium opacity-80">
            {decoderName === "native" ? "Live camera" : "ZXing live"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-background hover:bg-background/10 hover:text-background"
            onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
            aria-label="Switch camera"
          >
            <RefreshCw className="size-4" />
            <span className="hidden sm:inline">{facing === "environment" ? "Rear" : "Front"}</span>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="text-background hover:bg-background/10 hover:text-background"
            onClick={onClose}
            aria-label="Close scanner"
          >
            <X />
          </Button>
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-5 pb-6">
        {state === "denied" ? (
          <div className="max-w-xs text-center">
            <CameraOff className="mx-auto size-10 opacity-70" />
            <p className="mt-3 font-semibold">Camera not available</p>
            <p className="mt-1 text-sm opacity-70">
              Allow camera access in your browser, use a USB scanner, or type the barcode below.
            </p>
          </div>
        ) : (
          <div className="relative aspect-[4/3] w-full max-w-md overflow-hidden rounded-2xl bg-background/10">
            <video ref={videoRef} className="size-full object-cover" playsInline muted />
            <div className="absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-[#d8b4fe] shadow-[0_0_12px_rgba(216,180,254,0.85)]" />
            {state === "starting" && (
              <p className="absolute inset-0 grid place-items-center text-sm opacity-75">Starting camera…</p>
            )}
            {lastAdded && (
              <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 rounded-xl bg-black/75 px-3 py-2 text-xs text-white backdrop-blur">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Check className="size-3.5 text-[#d8b4fe] shrink-0" />
                  Added {lastAdded}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    sessionSeenRef.current.clear();
                    lastFrameAtRef.current.clear();
                    setLastAdded(null);
                  }}
                  className="shrink-0 font-semibold text-[#d8b4fe] hover:underline"
                >
                  Scan same again
                </button>
              </div>
            )}
          </div>
        )}

        <div className="w-full max-w-md rounded-2xl bg-background p-4 text-foreground space-y-3">
          {unknown ? (
            <div className="space-y-3">
              <p className="text-sm font-medium">No product with barcode “{unknown}”</p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    sessionSeenRef.current.delete(unknown);
                    lastFrameAtRef.current.delete(unknown);
                    setUnknown(null);
                    setManual("");
                  }}
                >
                  Try again
                </Button>
                <Button asChild className="flex-1">
                  <Link to="/products" search={{ new: unknown }}>
                    Add product
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (manual.trim()) void processCode(manual, false);
              }}
            >
              <div className="relative flex-1">
                <Keyboard className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="pl-9"
                  inputMode="numeric"
                  placeholder="Enter barcode manually (EAN / UPC / Code 128)"
                  value={manual}
                  onChange={(e) => setManual(e.target.value)}
                />
              </div>
              <Button type="submit" className="h-11" disabled={!manual.trim() || busy}>
                {busy && <Loader2 className="animate-spin" />}
                Find
              </Button>
            </form>
          )}
          {lastAdded && (
            <Button type="button" variant="outline" className="w-full" onClick={onClose}>
              Done scanning
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

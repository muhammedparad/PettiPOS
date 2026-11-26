import { useCallback, useEffect, useRef, useState } from "react";
import { CameraOff, Keyboard, Loader2, X } from "lucide-react";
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
type Hit = { product: Product; variant?: Variant | undefined };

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
 * input is focused, so scanning works anywhere on the Sell screen without a camera.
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
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "live" | "denied">("starting");
  const [supported, setSupported] = useState(true);
  const [manual, setManual] = useState("");
  const [unknown, setUnknown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handle = async (code: string) => {
    const c = code.trim();
    if (!c || busy) return;
    setBusy(true);
    const hit = await lookup(c);
    setBusy(false);
    if (hit) { onFound(hit); toast.success(`${hit.product.name}${hit.variant ? ` (${hit.variant.value})` : ""} added`); onClose(); }
    else setUnknown(c);
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;

  useEffect(() => {
    let stream: MediaStream | undefined; let raf = 0; let stopped = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera API");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) return;
        if (video.current) { video.current.srcObject = stream; await video.current.play(); }
        setState("live");
        const BD = (window as unknown as { BarcodeDetector?: new () => Detector }).BarcodeDetector;
        if (BD) {
          const d = new BD();
          const loop = async () => {
            if (stopped || !video.current) return;
            try { const r = await d.detect(video.current); if (r[0]) { void handleRef.current(r[0].rawValue); return; } } catch { /* keep scanning */ }
            raf = requestAnimationFrame(loop);
          };
          loop();
        } else setSupported(false);
      } catch { setState("denied"); }
    })();
    return () => { stopped = true; cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-foreground/95 text-background animate-rise">
      <div className="flex h-16 items-center justify-between px-4">
        <p className="font-semibold">Scan barcode</p>
        <Button variant="ghost" size="icon" className="text-background hover:bg-background/10 hover:text-background" onClick={onClose} aria-label="Close scanner"><X /></Button>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6">
        {state === "denied" ? (
          <div className="max-w-xs text-center">
            <CameraOff className="mx-auto size-10 opacity-70" />
            <p className="mt-3 font-semibold">Camera not available</p>
            <p className="mt-1 text-sm opacity-70">Allow camera access in your browser, or type the barcode below.</p>
          </div>
        ) : (
          <div className="relative aspect-[4/3] w-full max-w-md overflow-hidden rounded-2xl bg-background/10">
            <video ref={video} className="size-full object-cover" playsInline muted />
            <div className="absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_12px] shadow-primary" />
            {state === "starting" && <p className="absolute inset-0 grid place-items-center text-sm opacity-70">Starting camera…</p>}
            {state === "live" && !supported && <p className="absolute inset-x-0 bottom-3 px-4 text-center text-sm opacity-70">This browser can't read barcodes from the camera. Type the code below or use a USB scanner.</p>}
          </div>
        )}
        <div className="w-full max-w-md rounded-2xl bg-background p-4 text-foreground">
          {unknown ? (
            <div className="space-y-3">
              <p className="font-medium">No product with barcode “{unknown}”</p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => { setUnknown(null); setManual(""); }}>Try again</Button>
                <Button asChild className="flex-1"><Link to="/products" search={{ new: unknown }}>Add product</Link></Button>
              </div>
            </div>
          ) : (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (manual.trim()) void handle(manual); }}>
              <div className="relative flex-1"><Keyboard className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" inputMode="numeric" placeholder="Enter barcode manually" value={manual} onChange={(e) => setManual(e.target.value)} /></div>
              <Button type="submit" className="h-11" disabled={!manual.trim() || busy}>{busy && <Loader2 className="animate-spin" />}Find</Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

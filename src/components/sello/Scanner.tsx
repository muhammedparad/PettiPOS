import { useCallback, useEffect, useRef, useState } from "react";
import {
  CameraOff,
  Check,
  Flashlight,
  Keyboard,
  Loader2,
  RefreshCw,
  X,
  ZoomIn,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  barcodeLookupCandidates,
  createInitialDiagnostics,
  logScannerDev,
  normalizeBarcode,
  probeNativeBarcodeDetector,
  type NativeDetectorLike,
  type ScannerDiagnostics,
} from "@/lib/barcode/normalize";
import { findByBarcode } from "@/lib/domain/cart";
import type { Product, Variant } from "@/lib/domain/types";
import { errorCode, errorMessage } from "@/lib/errors";
import { useCatalog } from "@/lib/hooks/queries";
import { productService } from "@/lib/services";
import { toast } from "sonner";

type Hit = { product: Product; variant?: Variant | undefined };

const SESSION_DEDUPE_MS = 2800;
const DECODE_INTERVAL_MS = 110;
const MAX_NATIVE_CONSECUTIVE_ERRORS = 4;

/** Barcode → product (and option). Looks in the loaded catalogue first, then asks the server. */
export function useBarcodeLookup() {
  const { products, complete } = useCatalog();
  return useCallback(
    async (code: string): Promise<Hit | null> => {
      const local = findByBarcode(products, code);
      if (local) return local;
      if (complete) return null;
      const candidates = barcodeLookupCandidates(code);
      try {
        for (const candidate of candidates) {
          const r = await productService.findByBarcode(candidate);
          if (r) {
            const variant = r.variantId
              ? r.product.variants.find((v) => v.id === r.variantId)
              : undefined;
            return { product: r.product, variant };
          }
        }
        return null;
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
      if (
        (e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")
      )
        return;
      const now = performance.now();
      if (now - last > 60) buf = "";
      last = now;
      if (e.key === "Enter") {
        const clean = normalizeBarcode(buf);
        if (clean.length >= 4) {
          e.preventDefault();
          cb.current(clean);
        }
        buf = "";
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) buf += e.key;
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [enabled]);
}

async function waitForVideoReady(
  video: HTMLVideoElement,
  isCancelled: () => boolean,
): Promise<boolean> {
  if (
    video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
    video.videoWidth > 0 &&
    video.videoHeight > 0
  ) {
    return true;
  }
  return new Promise((resolve) => {
    let settled = false;
    const handles: {
      poll?: ReturnType<typeof setInterval>;
      timer?: ReturnType<typeof setTimeout>;
    } = {};

    const cleanup = () => {
      video.removeEventListener("loadedmetadata", check);
      video.removeEventListener("loadeddata", check);
      video.removeEventListener("canplay", check);
      video.removeEventListener("playing", check);
      if (handles.timer) clearTimeout(handles.timer);
      if (handles.poll) clearInterval(handles.poll);
    };

    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };

    const check = () => {
      if (isCancelled()) return done(false);
      if (
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        done(true);
      }
    };

    video.addEventListener("loadedmetadata", check);
    video.addEventListener("loadeddata", check);
    video.addEventListener("canplay", check);
    video.addEventListener("playing", check);
    handles.poll = setInterval(check, 60);
    handles.timer = setTimeout(() => {
      done(video.videoWidth > 0 && video.videoHeight > 0);
    }, 5000);
    check();
  });
}

async function openCameraStream(
  facing: "environment" | "user",
  preferredDeviceId?: string,
): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    const err = new Error("Camera API unavailable in this browser");
    err.name = "NotSupportedError";
    throw err;
  }

  const baseTarget: MediaTrackConstraints = preferredDeviceId
    ? { deviceId: { exact: preferredDeviceId } }
    : { facingMode: { ideal: facing } };

  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        ...baseTarget,
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    { video: baseTarget, audio: false },
    { video: true, audio: false },
  ];

  let lastErr: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      const name = err instanceof Error ? err.name : "";
      if (
        name === "NotAllowedError" ||
        name === "PermissionDeniedError" ||
        name === "SecurityError"
      ) {
        throw err;
      }
    }
  }
  throw lastErr;
}

export function Scanner({
  onClose,
  onFound,
  onCapture,
  title = "Scan barcode",
}: {
  onClose: () => void;
  onFound?: (hit: Hit) => boolean | void;
  onCapture?: (code: string) => Promise<void> | void;
  title?: string;
}) {
  const lookup = useBarcodeLookup();
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const zoomRangeRef = useRef<{ min: number; max: number } | null>(null);

  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [deviceCursor, setDeviceCursor] = useState<number>(0);
  const [state, setState] = useState<"starting" | "live" | "denied" | "unavailable">("starting");
  const [decoderName, setDecoderName] = useState<"native" | "zxing">("zxing");
  const [manual, setManual] = useState("");
  const [unknown, setUnknown] = useState<string | null>(null);
  const [lastAdded, setLastAdded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Optional camera hardware controls (rendered only when device reports support)
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomSupported, setZoomSupported] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  // Development diagnostics state
  const [showDiag, setShowDiag] = useState(false);
  const [diag, setDiag] = useState<ScannerDiagnostics>(() =>
    createInitialDiagnostics("environment"),
  );
  const diagRef = useRef<ScannerDiagnostics>(diag);

  const patchDiag = useCallback((patch: Partial<ScannerDiagnostics>, publishUi = true) => {
    const next = { ...diagRef.current, ...patch };
    diagRef.current = next;
    if (import.meta.env.DEV) {
      (
        window as unknown as { __PETTIPOS_SCANNER_DIAG__?: ScannerDiagnostics }
      ).__PETTIPOS_SCANNER_DIAG__ = next;
    }
    if (publishUi) setDiag(next);
  }, []);

  // Duplicate prevention during a single camera session
  const sessionSeenRef = useRef<Set<string>>(new Set());
  const lastFrameAtRef = useRef<Map<string, number>>(new Map());
  const lastUniqueCodeRef = useRef<string | null>(null);
  const inFlightCodeRef = useRef<string | null>(null);

  const processCode = useCallback(
    async (
      rawCode: string,
      fromCamera: boolean,
      format = "manual",
      engine: "native" | "zxing" = "zxing",
      pass = "manual",
    ) => {
      const code = normalizeBarcode(rawCode);
      if (!code || inFlightCodeRef.current === code) return;

      if (fromCamera) {
        const now = Date.now();
        const lastTs = lastFrameAtRef.current.get(code) ?? 0;
        if (now - lastTs < SESSION_DEDUPE_MS || sessionSeenRef.current.has(code)) {
          return;
        }
        lastFrameAtRef.current.set(code, now);
      }

      inFlightCodeRef.current = code;
      setBusy(true);
      patchDiag({
        successCount: diagRef.current.successCount + 1,
        lastDetected: { format, value: code, engine, pass },
      });
      logScannerDev("detected", { code, format, engine, pass, fromCamera });

      try {
        if (onCapture) {
          patchDiag({ lastLookupResult: null });
          await onCapture(code);
          return;
        }
        const hit = await lookup(code);
        if (hit) {
          patchDiag({ lastLookupResult: "found" });
          const result = onFound?.(hit);
          if (result === false) {
            return;
          }
          if (fromCamera) {
            // Allow scanning Product A -> Product B -> Product A again while blocking repeated identical frames
            if (lastUniqueCodeRef.current && lastUniqueCodeRef.current !== code) {
              sessionSeenRef.current.clear();
            }
            lastUniqueCodeRef.current = code;
            sessionSeenRef.current.add(code);
          }
          const label = `${hit.product.name}${hit.variant ? ` (${hit.variant.value})` : ""}`;
          setLastAdded(label);
          setUnknown(null);
          toast.success(`${label} added`);
          if (!fromCamera) onClose();
        } else {
          patchDiag({ lastLookupResult: "not_found" });
          if (fromCamera) sessionSeenRef.current.add(code);
          setUnknown(code);
        }
      } catch (err) {
        patchDiag({
          lastLookupResult: "error",
          lastDecodeError: err instanceof Error ? err.message : String(err),
        });
      } finally {
        inFlightCodeRef.current = null;
        setBusy(false);
      }
    },
    [lookup, onFound, onCapture, onClose, patchDiag],
  );

  const processRef = useRef(processCode);
  processRef.current = processCode;

  // Continue supporting USB hardware scanner even while modal is open
  useBarcodeWedge((code) => void processRef.current(code, false, "wedge", "zxing", "wedge"), true);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch (err) {
      logScannerDev("torch-failed", { error: String(err) });
      setTorchSupported(false);
    }
  };

  const toggleZoom = async () => {
    const track = trackRef.current;
    const range = zoomRangeRef.current;
    if (!track || !range) return;
    const nextZoomed = !zoomed;
    const target = nextZoomed ? Math.min(range.max, Math.max(range.min, 2)) : range.min;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: target } as MediaTrackConstraintSet],
      });
      setZoomed(nextZoomed);
    } catch (err) {
      logScannerDev("zoom-failed", { error: String(err) });
      setZoomSupported(false);
    }
  };

  const handleSwitchCamera = () => {
    setFacing((f) => (f === "environment" ? "user" : "environment"));
    if (deviceIds.length > 1) {
      setDeviceCursor((c) => (c + 1) % deviceIds.length);
    }
  };

  useEffect(() => {
    let stream: MediaStream | undefined;
    let loopTimer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const videoEl = videoRef.current;

    setState("starting");
    setTorchSupported(false);
    setTorchOn(false);
    setZoomSupported(false);
    setZoomed(false);
    trackRef.current = null;
    zoomRangeRef.current = null;

    patchDiag({
      ...createInitialDiagnostics(facing),
      facing,
      streamStatus: "starting",
    });

    const preferredDevice = deviceIds.length > 1 ? deviceIds[deviceCursor] : undefined;

    (async () => {
      try {
        stream = await openCameraStream(facing, preferredDevice);
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoTrack = stream.getVideoTracks()[0] ?? null;
        trackRef.current = videoTrack;

        // Populate available video inputs after permission is granted so labels/IDs are exposed
        if (navigator.mediaDevices?.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devs) => {
              if (stopped) return;
              const vids = devs
                .filter((d) => d.kind === "videoinput")
                .map((d) => d.deviceId)
                .filter(Boolean);
              if (vids.length > 0 && vids.length !== deviceIds.length) {
                setDeviceIds(vids);
              }
            })
            .catch(() => {});
        }

        // Safely read & configure camera capabilities (continuous autofocus, torch, zoom)
        let capTorch = false;
        let capZoom = false;
        let capContinuousFocus = false;
        if (videoTrack) {
          try {
            const caps = videoTrack.getCapabilities?.() as
              | (MediaTrackCapabilities & {
                  torch?: boolean;
                  zoom?: { min: number; max: number };
                  focusMode?: string[];
                })
              | undefined;
            if (caps) {
              capTorch = Boolean(caps.torch);
              if (
                caps.zoom &&
                typeof caps.zoom.max === "number" &&
                caps.zoom.max > (caps.zoom.min ?? 1)
              ) {
                capZoom = true;
                zoomRangeRef.current = { min: caps.zoom.min ?? 1, max: caps.zoom.max };
              }
              if (Array.isArray(caps.focusMode) && caps.focusMode.includes("continuous")) {
                capContinuousFocus = true;
                videoTrack
                  .applyConstraints({
                    advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
                  })
                  .catch(() => {});
              }
            }
          } catch {
            // Capability inspection optional
          }
        }
        setTorchSupported(capTorch);
        setZoomSupported(capZoom);

        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        video.srcObject = stream;
        await video.play().catch(() => {
          // Wait for ready metadata / playback below; if muted+playsInline fails later, dimensions check catches it
        });

        const ready = await waitForVideoReady(video, () => stopped);
        if (stopped) return;
        if (!ready || video.videoWidth <= 0 || video.videoHeight <= 0) {
          throw new Error("Camera video stream produced empty frame dimensions");
        }

        setState("live");
        const selectedLabel = videoTrack?.label || facing;
        patchDiag({
          permissionStatus: "granted",
          selectedDevice: selectedLabel,
          streamStatus: "active",
          videoReadyState: video.readyState,
          videoDimensions: { width: video.videoWidth, height: video.videoHeight },
          capabilities: { torch: capTorch, zoom: capZoom, continuousFocus: capContinuousFocus },
        });
        logScannerDev("camera-live", {
          device: selectedLabel,
          facing,
          width: video.videoWidth,
          height: video.videoHeight,
          readyState: video.readyState,
          capabilities: { capTorch, capZoom, capContinuousFocus },
        });

        // Probe native BarcodeDetector; lazy-load ZXing only when needed (initial fallback or runtime switch)
        const nativeProbe = await probeNativeBarcodeDetector();
        if (stopped) return;

        let zxingMod: typeof import("@/lib/barcode/decoder") | null = null;
        let zxingReader: ReturnType<
          typeof import("@/lib/barcode/decoder").createZxingReader
        > | null = null;
        let pool: ReturnType<typeof import("@/lib/barcode/decoder").createCanvasPool> | null = null;
        let zxingStatus: "idle" | "ready" | "failed" = "idle";

        const ensureZxing = async () => {
          if (zxingMod && zxingReader && pool) return true;
          try {
            zxingMod = await import("@/lib/barcode/decoder");
            zxingReader = zxingMod.createZxingReader();
            pool = zxingMod.createCanvasPool();
            zxingStatus = "ready";
            patchDiag({ zxingInitStatus: "ready" });
            return true;
          } catch (err) {
            zxingStatus = "failed";
            patchDiag({ zxingInitStatus: "failed", lastDecodeError: String(err) });
            logScannerDev("zxing-init-failed", { error: String(err) });
            return false;
          }
        };

        let activeEngine: "native" | "zxing" =
          nativeProbe.initStatus === "ready" && nativeProbe.detector ? "native" : "zxing";
        if (activeEngine === "zxing") {
          await ensureZxing();
          if (stopped) return;
        }
        let nativeDetector: NativeDetectorLike | null = nativeProbe.detector;
        let nativeConsecutiveErrors = 0;

        setDecoderName(activeEngine);
        patchDiag({
          supportedNativeFormats: nativeProbe.supportedFormats,
          nativeInitStatus: nativeProbe.initStatus,
          zxingInitStatus: zxingStatus,
          activeEngine,
          lastDecodeError: nativeProbe.error ?? null,
        });
        logScannerDev("decoder-initialized", {
          activeEngine,
          nativeInitStatus: nativeProbe.initStatus,
          supportedNativeFormats: nativeProbe.supportedFormats,
          activeNativeFormats: nativeProbe.activeFormats,
          zxingStatus,
        });

        let attempt = 0;
        const tick = async () => {
          if (stopped) return;
          const v = videoRef.current;
          if (
            !v ||
            v.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
            v.videoWidth <= 0 ||
            v.videoHeight <= 0
          ) {
            loopTimer = setTimeout(tick, DECODE_INTERVAL_MS);
            return;
          }

          attempt += 1;
          patchDiag(
            {
              frameProcessing: true,
              attemptCount: attempt,
              videoReadyState: v.readyState,
              videoDimensions: { width: v.videoWidth, height: v.videoHeight },
            },
            attempt % 5 === 1,
          );

          try {
            if (activeEngine === "native" && nativeDetector) {
              try {
                const results = await nativeDetector.detect(v);
                nativeConsecutiveErrors = 0;
                const hit = results.find((r) => normalizeBarcode(r.rawValue ?? "").length > 0);
                if (hit?.rawValue) {
                  await processRef.current(
                    hit.rawValue,
                    true,
                    hit.format ?? "native",
                    "native",
                    "native-detect",
                  );
                }
              } catch (err) {
                nativeConsecutiveErrors += 1;
                const msg = err instanceof Error ? err.message : String(err);
                logScannerDev("native-detect-error", { count: nativeConsecutiveErrors, msg });
                patchDiag({ lastDecodeError: `native: ${msg}` });
                if (nativeConsecutiveErrors >= MAX_NATIVE_CONSECUTIVE_ERRORS) {
                  const ok = await ensureZxing();
                  if (!stopped && ok) {
                    activeEngine = "zxing";
                    nativeDetector = null;
                    setDecoderName("zxing");
                    patchDiag({ activeEngine: "zxing" });
                    logScannerDev("fallback-to-zxing", { reason: msg });
                  }
                }
              }
            } else if (zxingMod && zxingReader && pool) {
              const decoded = zxingMod.decodeSourceWithZxing(zxingReader, v, pool, attempt);
              if (decoded) {
                await processRef.current(
                  decoded.value,
                  true,
                  decoded.format,
                  "zxing",
                  decoded.pass,
                );
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            logScannerDev("decode-loop-error", { msg });
            patchDiag({ lastDecodeError: msg });
          } finally {
            patchDiag({ frameProcessing: false }, false);
            if (!stopped) {
              loopTimer = setTimeout(tick, DECODE_INTERVAL_MS);
            }
          }
        };

        void tick();
      } catch (err) {
        if (stopped) return;
        const name = err instanceof Error ? err.name : "";
        const denied =
          name === "NotAllowedError" ||
          name === "PermissionDeniedError" ||
          name === "SecurityError";
        setState(denied ? "denied" : "unavailable");
        const msg = err instanceof Error ? err.message : String(err);
        patchDiag({
          permissionStatus: denied ? "denied" : "unavailable",
          streamStatus: "error",
          lastDecodeError: msg,
        });
        logScannerDev("camera-failed", { denied, name, msg });
      }
    })();

    return () => {
      stopped = true;
      if (loopTimer) clearTimeout(loopTimer);
      if (trackRef.current && torchOn) {
        trackRef.current
          .applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] })
          .catch(() => {});
      }
      trackRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
      if (videoEl) {
        videoEl.srcObject = null;
      }
      patchDiag({ streamStatus: "stopped", frameProcessing: false }, false);
    };
    // Re-open camera only on explicit facing switch or device cursor change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing, deviceCursor]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-foreground/95 text-background animate-rise">
      <div className="flex h-16 items-center justify-between px-4">
        <div className="flex items-center gap-2">
          <p className="font-semibold">{title}</p>
          <span className="rounded-full bg-background/15 px-2 py-0.5 text-[11px] font-medium opacity-80">
            {decoderName === "native" ? "Native live" : "ZXing live"}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {torchSupported && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-background hover:bg-background/10 hover:text-background"
              onClick={() => void toggleTorch()}
              aria-label="Toggle torch"
              aria-pressed={torchOn}
            >
              <Flashlight className={torchOn ? "size-4 text-[#d8b4fe]" : "size-4"} />
            </Button>
          )}
          {zoomSupported && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-background hover:bg-background/10 hover:text-background"
              onClick={() => void toggleZoom()}
              aria-label="Toggle camera zoom"
              aria-pressed={zoomed}
            >
              <ZoomIn className="size-4" />
              <span className="text-xs">{zoomed ? "2×" : "1×"}</span>
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-background hover:bg-background/10 hover:text-background"
            onClick={handleSwitchCamera}
            aria-label="Switch camera"
          >
            <RefreshCw className="size-4" />
            <span className="hidden sm:inline">{facing === "environment" ? "Rear" : "Front"}</span>
          </Button>
          <Button
            type="button"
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

      <div className="flex flex-1 flex-col items-center justify-center gap-5 px-5 pb-6 overflow-y-auto">
        {state === "denied" || state === "unavailable" ? (
          <div className="max-w-xs text-center">
            <CameraOff className="mx-auto size-10 opacity-70" />
            <p className="mt-3 font-semibold">
              {state === "denied" ? "Camera permission denied" : "Camera not available"}
            </p>
            <p className="mt-1 text-sm opacity-70">
              {state === "denied"
                ? "Allow camera access in browser settings, use a USB scanner, or type the barcode below."
                : "No working camera detected. Use a USB scanner or type the barcode below."}
            </p>
          </div>
        ) : (
          <div className="relative aspect-[4/3] w-full max-w-md overflow-hidden rounded-2xl bg-background/10">
            <video ref={videoRef} className="size-full object-cover" playsInline muted autoPlay />
            <div className="pointer-events-none absolute inset-x-10 top-1/2 h-0.5 -translate-y-1/2 rounded-full bg-[#d8b4fe]/75 shadow-[0_0_12px_rgba(216,180,254,0.65)]" />
            {state === "starting" && (
              <p className="absolute inset-0 grid place-items-center text-sm opacity-75">
                Starting camera…
              </p>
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
                  inputMode="text"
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
          {import.meta.env.DEV && (
            <div className="pt-1 border-t border-border/60">
              <button
                type="button"
                onClick={() => setShowDiag((v) => !v)}
                className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                {showDiag ? "Hide scanner diagnostics" : "Show scanner diagnostics (dev)"}
              </button>
              {showDiag && (
                <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-secondary/70 p-2 text-[10px] leading-relaxed font-mono">
                  {JSON.stringify(diag, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

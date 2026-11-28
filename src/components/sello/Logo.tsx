import { cn } from "@/lib/utils";

/**
 * PettiPOS Exact Real Brand Logo Asset:
 * Renders `/pettipos-logo.png` cleanly without redrawing or reinterpreting.
 */
export function LogoMark({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <img
      src="/pettipos-logo.png"
      alt="PettiPOS"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn(
        "shrink-0 select-none object-contain pointer-events-none drop-shadow-[0_4px_14px_rgba(22,2,46,0.32)]",
        className,
      )}
    />
  );
}

/**
 * Signature PettiPOS Launch Logo Animation:
 * 1. Dark canvas + ambient violet glow
 * 2. White lower smile draws itself (~1350ms) with rounded caps
 * 3. Upper lavender receipt-fold arch draws smoothly (~1100ms)
 * 4. Exact supplied `/pettipos-logo.png` asset settles smoothly (~1050ms, finished at 3400ms)
 */
export function AnimatedLogoMark({ size = 88, className }: { size?: number; className?: string }) {
  return (
    <div
      className={cn("relative flex items-center justify-center select-none", className)}
      style={{ width: size, height: size }}
    >
      {/* Stage 1: Restrained ambient violet glow */}
      <div
        className="absolute -inset-4 rounded-full bg-[#6302D1]/30 blur-2xl pointer-events-none"
        style={{ animation: "soft-pulse 3.6s ease-in-out infinite" }}
      />

      {/* Stage 2 & 3: SVG Stroke Draw-In matching exact PettiPOS geometry */}
      <svg
        viewBox="0 0 100 100"
        className="absolute inset-0 w-full h-full pointer-events-none"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Rounded container subtle outline */}
        <rect
          x="6"
          y="6"
          width="88"
          height="88"
          rx="24"
          fill="#6302D1"
          fillOpacity="0.22"
          stroke="#c084fc"
          strokeOpacity="0.3"
          strokeWidth="1.5"
        />

        {/* Stage 2: White lower smile draws itself (250ms -> 1600ms) */}
        <path
          d="M 27 54 C 31 74, 69 74, 73 54"
          stroke="#ffffff"
          strokeWidth="9.5"
          strokeLinecap="round"
          strokeDasharray="90"
          strokeDashoffset="90"
          style={{
            animation: "draw-path 1350ms cubic-bezier(0.22, 1, 0.36, 1) 250ms forwards",
          }}
        />

        {/* Stage 3: Upper lavender receipt-fold arch reveals (1400ms -> 2500ms) */}
        <path
          d="M 32 45 L 32 34 C 32 27, 37 23, 45 23 L 58 23 L 68 34 L 68 45"
          stroke="#d8b4fe"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="110"
          strokeDashoffset="110"
          style={{
            filter: "drop-shadow(0 0 6px rgba(216, 180, 254, 0.45))",
            animation: "draw-path 1100ms cubic-bezier(0.22, 1, 0.36, 1) 1400ms forwards",
          }}
        />
      </svg>

      {/* Stage 4: Exact supplied PettiPOS raster logo settles smoothly (2350ms -> 3400ms) */}
      <img
        src="/pettipos-logo.png"
        alt="PettiPOS"
        width={size}
        height={size}
        className="relative z-10 w-full h-full object-contain pointer-events-none drop-shadow-[0_10px_28px_rgba(99,2,209,0.35)]"
        style={{
          opacity: 0,
          animation: "logo-settle 1050ms cubic-bezier(0.22, 1, 0.36, 1) 2350ms forwards",
        }}
      />
    </div>
  );
}

export function Logo({
  className,
  markSize = 36,
  textSize = "text-xl",
  theme = "light",
}: {
  className?: string;
  markSize?: number;
  textSize?: string;
  theme?: "dark" | "light";
}) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <LogoMark size={markSize} />
      <span
        className={cn(
          "font-bold tracking-tight",
          textSize,
          theme === "light" ? "text-slate-900" : "text-white",
        )}
      >
        Petti
        <span
          className={cn("font-extrabold", theme === "light" ? "text-[#6302D1]" : "text-[#d8b4fe]")}
        >
          POS
        </span>
      </span>
    </div>
  );
}

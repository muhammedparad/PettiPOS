import { cn } from "@/lib/utils";

/**
 * Exact supplied PettiPOS logo asset (`/pettipos-logo.png`).
 * Never redrawn, approximated, or wrapped in redundant boxes.
 */
export function LogoMark({
  className,
  size = 40,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <img
      src="/pettipos-logo.png"
      alt="PettiPOS"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={cn("shrink-0 select-none object-contain pointer-events-none", className)}
    />
  );
}

/**
 * Signature PettiPOS Launch Logo Animation using ONLY the exact `/pettipos-logo.png` asset:
 * - Stage 1: Dark canvas + subtle emerald ambient glow fades in
 * - Stage 2 (150ms–900ms): Lower white smile region reveals smoothly left-to-right via clip-path
 * - Stage 3 (750ms–1200ms): Upper lime symbol region reveals smoothly with subtle lime glow
 * - Stage 4 (1100ms–1500ms): Full rounded-square badge settles (0.92 -> 1.0) as glow softens
 */
export function AnimatedLogoMark({
  size = 96,
  onComplete,
  className,
}: {
  size?: number;
  onComplete?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn("relative flex items-center justify-center select-none", className)}
      style={{ width: size, height: size }}
    >
      {/* Stage 1 & 4: Restrained ambient green glow */}
      <div
        className="absolute -inset-3 rounded-[32%] bg-emerald-500/30 blur-xl pointer-events-none"
        style={{ animation: "glow-settle 1600ms cubic-bezier(0.22, 1, 0.36, 1) forwards" }}
      />

      {/* Stage 4: Full exact badge settles (0.92 -> 1.0) */}
      <img
        src="/pettipos-logo.png"
        alt="PettiPOS"
        width={size}
        height={size}
        onAnimationEnd={onComplete}
        className="relative z-10 w-full h-full object-contain pointer-events-none drop-shadow-[0_10px_28px_rgba(6,40,22,0.55)]"
        style={{
          animation: "logo-settle 450ms cubic-bezier(0.22, 1, 0.36, 1) 1050ms both",
        }}
      />

      {/* Stage 2: Exact lower smile region revealed left-to-right before badge settles */}
      <img
        src="/pettipos-logo.png"
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        className="absolute inset-0 z-20 w-full h-full object-contain pointer-events-none"
        style={{
          clipPath: "inset(48% 18% 20% 18%)",
          animation: "mask-reveal-x 780ms cubic-bezier(0.4, 0, 0.2, 1) 150ms both",
        }}
      />

      {/* Stage 3: Exact upper lime symbol region revealed smoothly */}
      <img
        src="/pettipos-logo.png"
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        className="absolute inset-0 z-20 w-full h-full object-contain pointer-events-none drop-shadow-[0_0_8px_rgba(163,230,53,0.45)]"
        style={{
          clipPath: "inset(18% 20% 52% 20%)",
          animation: "mask-reveal-x 480ms cubic-bezier(0.22, 1, 0.36, 1) 720ms both",
        }}
      />
    </div>
  );
}

export function Logo({
  className,
  markSize = 34,
  textSize = "text-xl",
  theme = "dark",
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
          theme === "light" ? "text-slate-900" : "text-white"
        )}
      >
        Petti<span className="text-[#a3e635] font-extrabold">POS</span>
      </span>
    </div>
  );
}

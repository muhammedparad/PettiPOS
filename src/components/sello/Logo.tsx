import { cn } from "@/lib/utils";

/**
 * PettiPOS Exact Real Brand Logo Asset:
 * Uses the exact real logo image `/pettipos-logo.png` (transparent background)
 * without reinterpreting, redrawing, or approximating any part.
 */

export function LogoMark({
  className,
  size = 40,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <div
      className={cn(
        "relative flex items-center justify-center shrink-0 select-none overflow-hidden rounded-[24%]",
        className
      )}
      style={{ width: size, height: size }}
    >
      <img
        src="/pettipos-logo.png"
        alt="PettiPOS Logo"
        width={size}
        height={size}
        className="w-full h-full object-contain pointer-events-none drop-shadow-md"
      />
    </div>
  );
}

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
      className={cn(
        "relative flex items-center justify-center select-none",
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* Ambient glow behind logo */}
      <div className="absolute inset-0 rounded-[28%] bg-emerald-500/25 blur-xl pointer-events-none animate-pulse" />

      {/* Exact Real Logo Image with smooth scale-and-settle pop */}
      <img
        src="/pettipos-logo.png"
        alt="PettiPOS Logo"
        width={size}
        height={size}
        onAnimationEnd={onComplete}
        className="relative z-10 w-full h-full object-contain pointer-events-none animate-pop drop-shadow-[0_12px_28px_rgba(16,185,129,0.35)]"
      />
    </div>
  );
}

export function Logo({
  className,
  markSize = 36,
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
        Petti<span className="text-emerald-400 font-extrabold">POS</span>
      </span>
    </div>
  );
}

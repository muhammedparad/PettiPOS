import { cn } from "@/lib/utils";

/**
 * PettiPOS Brand Colors & Geometry:
 * - Badge: Rounded square with deep forest green gradient & emerald subtle rim glow
 * - Top Arc: Bright lime (#a3e635) curved cap
 * - Bottom Smile: Pure white (#ffffff) friendly upward smile
 */

export function LogoMark({ className, size = 36 }: { className?: string; size?: number }) {
  return (
    <div
      className={cn(
        "relative flex items-center justify-center rounded-[26%] bg-gradient-to-b from-[#0e3b22] to-[#062013] border border-emerald-500/25 shadow-[0_4px_20px_rgba(10,50,28,0.4)] transition-transform duration-200",
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* Ambient glow */}
      <div className="absolute inset-0 rounded-[26%] bg-emerald-400/10 blur-[2px] pointer-events-none" />
      <svg
        viewBox="0 0 64 64"
        className="w-[62%] h-[62%] relative z-10"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Top Lime Arc */}
        <path
          d="M 18 27 C 22 17, 42 17, 46 27"
          stroke="#a3e635"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Bottom White Smile */}
        <path
          d="M 18 37 C 22 47, 42 47, 46 37"
          stroke="#ffffff"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export function AnimatedLogoMark({
  size = 72,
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
        "relative flex items-center justify-center rounded-[28%] bg-gradient-to-b from-[#0f4226] to-[#051c11] border border-emerald-400/30 shadow-[0_12px_40px_rgba(74,222,128,0.25)] animate-pop",
        className
      )}
      style={{ width: size, height: size }}
    >
      {/* Outer subtle glow ring */}
      <div className="absolute -inset-1 rounded-[30%] bg-emerald-500/20 blur-md pointer-events-none animate-pulse" />

      <svg
        viewBox="0 0 64 64"
        className="w-[62%] h-[62%] relative z-10"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Step 1: Bottom Smile draws in first */}
        <path
          d="M 18 37 C 22 47, 42 47, 46 37"
          stroke="#ffffff"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="60"
          strokeDashoffset="60"
          style={{
            animation: "draw-stroke 650ms cubic-bezier(0.2, 0.8, 0.2, 1) 150ms forwards",
          }}
        />
        {/* Step 2: Top lime arc unfolds */}
        <path
          d="M 18 27 C 22 17, 42 17, 46 27"
          stroke="#a3e635"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="60"
          strokeDashoffset="60"
          style={{
            animation: "draw-stroke 650ms cubic-bezier(0.2, 0.8, 0.2, 1) 450ms forwards",
          }}
          onAnimationEnd={onComplete}
        />
      </svg>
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

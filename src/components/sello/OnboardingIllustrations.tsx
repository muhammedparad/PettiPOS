import { CreditCard, Package, Store, Tag, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Compact, artistic SVG + Lucide compositions for PettiPOS onboarding.
 * Restrained dimensions, layered organic waves, and sequential micro-animations.
 */

export function ShopfrontComposition({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative w-[220px] h-[190px] sm:w-[250px] sm:h-[210px] flex items-center justify-center select-none",
        className
      )}
    >
      {/* Subtle ambient glow */}
      <div className="absolute inset-4 rounded-full bg-emerald-500/15 blur-2xl pointer-events-none" />

      {/* Organic wave backdrop */}
      <svg
        viewBox="0 0 240 200"
        className="w-full h-full relative z-10 overflow-visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Layered organic waves */}
        <path
          d="M 10 155 Q 70 120 130 148 T 230 135 L 230 185 L 10 185 Z"
          fill="#0d4a2b"
          fillOpacity="0.65"
          className="animate-wave-drift"
        />
        <path
          d="M 15 168 Q 90 142 155 164 T 230 156 L 230 190 L 15 190 Z"
          fill="#15803d"
          fillOpacity="0.45"
        />

        {/* Compact storefront card */}
        <g style={{ animation: "logo-settle 500ms cubic-bezier(0.22, 1, 0.36, 1) both" }}>
          <rect
            x="56"
            y="42"
            width="128"
            height="112"
            rx="22"
            fill="#072b1a"
            stroke="#34d399"
            strokeOpacity="0.35"
            strokeWidth="1.5"
          />
          {/* Minimalist awning */}
          <path
            d="M 68 58 L 172 58 L 168 74 C 165 78, 158 78, 155 74 C 151 78, 144 78, 140 74 C 136 78, 129 78, 125 74 C 121 78, 114 78, 110 74 C 106 78, 99 78, 95 74 C 91 78, 84 78, 80 74 C 77 78, 70 78, 68 74 Z"
            fill="#a3e635"
            fillOpacity="0.9"
          />
          {/* Store counter lines */}
          <rect x="76" y="92" width="88" height="10" rx="5" fill="#10b981" fillOpacity="0.25" />
          <rect x="76" y="110" width="56" height="8" rx="4" fill="#34d399" fillOpacity="0.2" />
        </g>

        {/* Subtle lime accent dot */}
        <circle cx="42" cy="52" r="4" fill="#a3e635" className="animate-soft-pulse" />
        <circle cx="196" cy="46" r="2.5" fill="#6ee7b7" className="animate-soft-pulse" />
      </svg>

      {/* Center Lucide Store badge */}
      <div
        className="absolute z-20 flex size-12 items-center justify-center rounded-2xl bg-[#0e5733] border border-lime-400/35 text-[#bef264] shadow-lg"
        style={{ top: "48%", left: "50%", transform: "translate(-50%, -20%)" }}
      >
        <Store className="size-5" strokeWidth={2} />
      </div>

      {/* Floating mini product cards */}
      <div
        className="absolute z-20 left-1 top-12 flex items-center gap-1.5 rounded-xl bg-[#0a3c23]/95 border border-emerald-400/25 px-2.5 py-1.5 shadow-lg animate-float"
        style={{ animationDelay: "150ms" }}
      >
        <Package className="size-3.5 text-[#a3e635]" />
        <span className="text-[11px] font-medium text-emerald-50">Stock</span>
      </div>

      <div
        className="absolute z-20 right-1 bottom-10 flex items-center gap-1.5 rounded-xl bg-[#0a3c23]/95 border border-lime-400/30 px-2.5 py-1.5 shadow-lg animate-float"
        style={{ animationDelay: "450ms" }}
      >
        <Tag className="size-3.5 text-[#a3e635]" />
        <span className="text-[11px] font-medium text-emerald-50">Ready</span>
      </div>
    </div>
  );
}

export function BillingComposition({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative w-[220px] h-[190px] sm:w-[250px] sm:h-[210px] flex items-center justify-center select-none",
        className
      )}
    >
      <div className="absolute inset-4 rounded-full bg-emerald-500/15 blur-2xl pointer-events-none" />

      <svg
        viewBox="0 0 240 200"
        className="w-full h-full relative z-10 overflow-visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Minimal green wave */}
        <path
          d="M 10 158 Q 80 128 150 152 T 230 140 L 230 185 L 10 185 Z"
          fill="#0d4a2b"
          fillOpacity="0.6"
          className="animate-wave-drift"
        />

        {/* Compact minimal receipt */}
        <g style={{ animation: "rise 420ms cubic-bezier(0.22, 1, 0.36, 1) both" }}>
          <path
            d="M 74 28 C 74 22, 79 18, 84 18 L 156 18 C 161 18, 166 22, 166 28 L 166 154 L 158 147 L 150 154 L 142 147 L 134 154 L 126 147 L 118 154 L 110 147 L 102 154 L 94 147 L 86 154 L 74 147 Z"
            fill="#f8fafc"
          />
          {/* Sequential receipt lines */}
          <rect
            x="90"
            y="42"
            width="60"
            height="6"
            rx="3"
            fill="#064e3b"
            fillOpacity="0.22"
            style={{ animation: "rise 320ms ease 120ms both" }}
          />
          <rect
            x="90"
            y="58"
            width="44"
            height="5"
            rx="2.5"
            fill="#94a3b8"
            fillOpacity="0.45"
            style={{ animation: "rise 320ms ease 220ms both" }}
          />
          <rect
            x="90"
            y="71"
            width="54"
            height="5"
            rx="2.5"
            fill="#94a3b8"
            fillOpacity="0.35"
            style={{ animation: "rise 320ms ease 300ms both" }}
          />
          <line
            x1="90"
            y1="92"
            x2="150"
            y2="92"
            stroke="#cbd5e1"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <rect x="90" y="106" width="28" height="6" rx="3" fill="#065f46" fillOpacity="0.4" />
          <rect x="130" y="105" width="20" height="8" rx="4" fill="#065f46" />
        </g>

        {/* Self-drawing lime checkmark badge */}
        <g transform="translate(142, 108)">
          <circle cx="22" cy="22" r="22" fill="#a3e635" className="animate-soft-pulse" />
          <path
            d="M 13 22 L 19 28 L 31 16"
            stroke="#051c11"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="36"
            strokeDashoffset="36"
            style={{ animation: "draw-path 480ms cubic-bezier(0.22, 1, 0.36, 1) 340ms forwards" }}
          />
        </g>
      </svg>

      {/* Subtle payment card accent */}
      <div
        className="absolute z-20 left-2 bottom-10 flex items-center gap-1.5 rounded-xl bg-[#0a3c23]/95 border border-emerald-400/25 px-2.5 py-1.5 shadow-lg animate-float"
        style={{ animationDelay: "250ms" }}
      >
        <CreditCard className="size-3.5 text-[#a3e635]" />
        <span className="text-[11px] font-medium text-emerald-50">Paid</span>
      </div>
    </div>
  );
}

export function AnalyticsComposition({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "relative w-[220px] h-[190px] sm:w-[250px] sm:h-[210px] flex items-center justify-center select-none",
        className
      )}
    >
      <div className="absolute inset-4 rounded-full bg-emerald-500/15 blur-2xl pointer-events-none" />

      <svg
        viewBox="0 0 240 200"
        className="w-full h-full relative z-10 overflow-visible"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Organic wave */}
        <path
          d="M 10 156 Q 75 124 140 150 T 230 138 L 230 185 L 10 185 Z"
          fill="#0d4a2b"
          fillOpacity="0.6"
          className="animate-wave-drift"
        />

        {/* Compact analytics panel */}
        <rect
          x="52"
          y="34"
          width="138"
          height="112"
          rx="20"
          fill="#072b1a"
          stroke="#34d399"
          strokeOpacity="0.32"
          strokeWidth="1.5"
        />

        {/* Progressive bar chart */}
        <rect
          x="74"
          y="94"
          width="16"
          height="32"
          rx="5"
          fill="#15803d"
          style={{ transformOrigin: "82px 126px", animation: "bar-grow 420ms ease 100ms both" }}
        />
        <rect
          x="102"
          y="78"
          width="16"
          height="48"
          rx="5"
          fill="#22c55e"
          style={{ transformOrigin: "110px 126px", animation: "bar-grow 420ms ease 220ms both" }}
        />
        <rect
          x="130"
          y="60"
          width="16"
          height="66"
          rx="5"
          fill="#a3e635"
          style={{ transformOrigin: "138px 126px", animation: "bar-grow 420ms ease 340ms both" }}
        />
        <rect
          x="158"
          y="48"
          width="16"
          height="78"
          rx="5"
          fill="#bef264"
          style={{ transformOrigin: "166px 126px", animation: "bar-grow 420ms ease 460ms both" }}
        />

        {/* Self-drawing upward trend line */}
        <path
          d="M 74 82 L 108 66 L 136 52 L 168 38"
          stroke="#ffffff"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="130"
          strokeDashoffset="130"
          style={{ animation: "draw-path 650ms cubic-bezier(0.22, 1, 0.36, 1) 400ms forwards" }}
        />
      </svg>

      {/* Staggered inventory & trend mini-badges */}
      <div
        className="absolute z-20 left-2 bottom-9 flex items-center gap-1.5 rounded-xl bg-[#0a3c23]/95 border border-emerald-400/25 px-2.5 py-1.5 shadow-lg animate-float"
        style={{ animationDelay: "180ms" }}
      >
        <Package className="size-3.5 text-[#a3e635]" />
        <span className="text-[11px] font-medium text-emerald-50">In Stock</span>
      </div>

      <div
        className="absolute z-20 right-1 top-6 flex items-center gap-1 rounded-xl bg-[#0a3c23]/95 border border-lime-400/30 px-2.5 py-1.5 shadow-lg animate-float"
        style={{ animationDelay: "400ms" }}
      >
        <TrendingUp className="size-3.5 text-[#a3e635]" />
        <span className="text-[11px] font-semibold text-[#bef264]">+24%</span>
      </div>
    </div>
  );
}

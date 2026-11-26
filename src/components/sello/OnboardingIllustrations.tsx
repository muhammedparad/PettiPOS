import { cn } from "@/lib/utils";

/**
 * Compact, minimal, artistic SVG compositions for PettiPOS Onboarding.
 * Restrained palette: deep forest green (#051c11), emerald (#10b981 / #0f5132),
 * bright lime (#a3e635 / #bef264), and crisp off-white (#f8fafc).
 * Consistent 2px stroke weight and ~220x170 compact viewport.
 */

/**
 * Slide 1 — Run Your Store Effortlessly
 * Miniature storefront awning, counter, sequential merchandise cards, and organic wave.
 */
export function ShopkeeperIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[230px] h-[175px] flex items-center justify-center select-none", className)}>
      <div className="absolute inset-4 rounded-full bg-emerald-500/12 blur-2xl pointer-events-none" />
      <svg viewBox="0 0 240 180" fill="none" className="w-full h-full relative z-10" xmlns="http://www.w3.org/2000/svg">
        {/* Layered Organic Waves */}
        <path
          d="M16 146 Q72 126 128 142 T224 134 L224 168 L16 168 Z"
          fill="#0b3b24"
          className="animate-wave-drift"
        />
        <path
          d="M16 156 Q96 142 160 156 T224 148 L224 168 L16 168 Z"
          fill="#135d39"
          opacity="0.7"
        />

        {/* Compact Storefront Structure */}
        <g style={{ animation: "logo-settle 480ms cubic-bezier(0.22, 1, 0.36, 1) 60ms both" }}>
          {/* Shop Body */}
          <rect x="64" y="64" width="112" height="82" rx="12" fill="#072e1c" stroke="#34d399" strokeOpacity="0.45" strokeWidth="2" />
          {/* Striped Awning */}
          <path d="M56 54 C56 46 62 42 70 42 H170 C178 42 184 46 184 54 L188 70 C188 76 181 80 175 76 C170 72 164 76 159 76 C153 76 148 72 142 76 C136 76 130 72 124 76 C118 76 112 72 106 76 C100 76 94 72 88 76 C82 76 76 72 70 76 C64 80 52 76 52 70 Z" fill="#106b3f" stroke="#a3e635" strokeOpacity="0.5" strokeWidth="1.8" />
          <path d="M84 42 L80 74 M120 42 V74 M156 42 L160 74" stroke="#a3e635" strokeWidth="2" strokeLinecap="round" opacity="0.65" />

          {/* Minimal Window & Counter */}
          <rect x="80" y="90" width="44" height="30" rx="6" fill="#0b3f27" stroke="#6ee7b7" strokeOpacity="0.4" strokeWidth="1.6" />
          <line x1="88" y1="100" x2="104" y2="100" stroke="#a3e635" strokeWidth="2" strokeLinecap="round" />
          <line x1="88" y1="108" x2="114" y2="108" stroke="#6ee7b7" strokeOpacity="0.5" strokeWidth="2" strokeLinecap="round" />

          {/* Shop Door */}
          <rect x="136" y="90" width="24" height="56" rx="5" fill="#0d4a2d" stroke="#a3e635" strokeOpacity="0.6" strokeWidth="1.6" />
          <circle cx="154" cy="118" r="2" fill="#bef264" />
        </g>

        {/* Floating Merchandise Card (left) */}
        <g className="animate-float" style={{ animationDelay: "180ms" }}>
          <rect x="30" y="96" width="42" height="34" rx="8" fill="#0d472b" stroke="#a3e635" strokeWidth="1.8" />
          <circle cx="43" cy="108" r="4" fill="#a3e635" />
          <line x1="38" y1="119" x2="62" y2="119" stroke="#f8fafc" strokeOpacity="0.75" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* Floating Lime Tag Accent (top right) */}
        <g style={{ animation: "rise 420ms cubic-bezier(0.22, 1, 0.36, 1) 240ms both" }}>
          <circle cx="196" cy="96" r="14" fill="#a3e635" fillOpacity="0.16" stroke="#a3e635" strokeWidth="1.8" />
          <path d="M191 96 L195 100 L202 92" stroke="#bef264" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    </div>
  );
}

/**
 * Slide 2 — Faster Sales & Billing
 * Minimal unfolding receipt, sequential lines, self-drawing lime checkmark, and subtle pulse.
 */
export function ReceiptIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[230px] h-[175px] flex items-center justify-center select-none", className)}>
      <div className="absolute inset-4 rounded-full bg-emerald-500/12 blur-2xl pointer-events-none" />
      <svg viewBox="0 0 240 180" fill="none" className="w-full h-full relative z-10" xmlns="http://www.w3.org/2000/svg">
        {/* Layered Organic Wave */}
        <path
          d="M16 146 Q84 128 142 144 T224 136 L224 168 L16 168 Z"
          fill="#0b3b24"
          className="animate-wave-drift"
        />

        {/* Subtle Payment Card Behind Receipt */}
        <g style={{ animation: "rise 420ms cubic-bezier(0.22, 1, 0.36, 1) 80ms both" }}>
          <rect x="44" y="64" width="66" height="44" rx="8" fill="#0d4a2d" stroke="#34d399" strokeOpacity="0.5" strokeWidth="1.8" transform="rotate(-8 44 64)" />
          <line x1="50" y1="78" x2="96" y2="71" stroke="#a3e635" strokeOpacity="0.6" strokeWidth="2.5" strokeLinecap="round" />
        </g>

        {/* Minimal Unfolding Receipt */}
        <g style={{ animation: "logo-settle 460ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both" }}>
          <path
            d="M84 30 C84 24 89 20 95 20 H153 C159 20 164 24 164 30 V136 L156 130 L148 136 L140 130 L132 136 L124 130 L116 136 L108 130 L100 136 L92 130 L84 136 Z"
            fill="#f8fafc"
            stroke="#d1fae5"
            strokeWidth="1.5"
          />
          {/* Receipt Header Mark */}
          <rect x="112" y="32" width="24" height="6" rx="3" fill="#0b462a" />

          {/* Sequential Receipt Lines */}
          <line
            x1="98" y1="54" x2="150" y2="54"
            stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round"
            strokeDasharray="60"
            style={{ animation: "draw-stroke 420ms ease-out 220ms both" }}
          />
          <line
            x1="98" y1="68" x2="138" y2="68"
            stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round"
            strokeDasharray="60"
            style={{ animation: "draw-stroke 420ms ease-out 320ms both" }}
          />
          <line
            x1="98" y1="82" x2="144" y2="82"
            stroke="#cbd5e1" strokeWidth="2.5" strokeLinecap="round"
            strokeDasharray="60"
            style={{ animation: "draw-stroke 420ms ease-out 420ms both" }}
          />
          <line x1="98" y1="98" x2="150" y2="98" stroke="#e2e8f0" strokeDasharray="3 3" strokeWidth="1.5" />
          <rect x="98" y="108" width="24" height="6" rx="3" fill="#0b462a" />
          <rect x="134" y="108" width="16" height="6" rx="3" fill="#10b981" />
        </g>

        {/* Self-Drawing Lime Checkmark Badge with Gentle Pulse */}
        <g transform="translate(144, 88)">
          <circle cx="20" cy="20" r="20" fill="#a3e635" fillOpacity="0.2" className="animate-soft-pulse" />
          <circle cx="20" cy="20" r="16" fill="#a3e635" />
          <path
            d="M13 20 L18 25 L27 15"
            stroke="#051c11"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="36"
            style={{ animation: "draw-stroke 480ms cubic-bezier(0.22, 1, 0.36, 1) 460ms both" }}
          />
        </g>
      </svg>
    </div>
  );
}

/**
 * Slide 3 — Stay in Control
 * Staggered inventory boxes, progressive bar chart, and self-drawing upward trend line.
 */
export function AnalyticsIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[230px] h-[175px] flex items-center justify-center select-none", className)}>
      <div className="absolute inset-4 rounded-full bg-emerald-500/12 blur-2xl pointer-events-none" />
      <svg viewBox="0 0 240 180" fill="none" className="w-full h-full relative z-10" xmlns="http://www.w3.org/2000/svg">
        {/* Organic Wave Base */}
        <path
          d="M16 146 Q78 124 140 144 T224 134 L224 168 L16 168 Z"
          fill="#0b3b24"
          className="animate-wave-drift"
        />

        {/* Staggered Inventory Boxes (Left) */}
        <g style={{ animation: "rise 380ms cubic-bezier(0.22, 1, 0.36, 1) 100ms both" }}>
          <rect x="36" y="102" width="34" height="32" rx="6" fill="#0d4a2d" stroke="#34d399" strokeOpacity="0.6" strokeWidth="1.8" />
          <line x1="48" y1="102" x2="58" y2="102" stroke="#a3e635" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g style={{ animation: "rise 380ms cubic-bezier(0.22, 1, 0.36, 1) 200ms both" }}>
          <rect x="74" y="108" width="30" height="26" rx="6" fill="#093821" stroke="#34d399" strokeOpacity="0.5" strokeWidth="1.8" />
          <line x1="84" y1="108" x2="94" y2="108" stroke="#a3e635" strokeWidth="3" strokeLinecap="round" />
        </g>
        <g style={{ animation: "rise 380ms cubic-bezier(0.22, 1, 0.36, 1) 300ms both" }}>
          <rect x="52" y="70" width="32" height="28" rx="6" fill="#115c38" stroke="#a3e635" strokeOpacity="0.7" strokeWidth="1.8" />
          <line x1="63" y1="70" x2="73" y2="70" stroke="#bef264" strokeWidth="3" strokeLinecap="round" />
        </g>

        {/* Minimal Analytics Card (Right) */}
        <g style={{ animation: "logo-settle 440ms cubic-bezier(0.22, 1, 0.36, 1) 160ms both" }}>
          <rect x="118" y="42" width="88" height="86" rx="14" fill="#072e1c" stroke="#34d399" strokeOpacity="0.5" strokeWidth="1.8" />

          {/* Progressive Bars */}
          <rect
            x="134" y="92" width="12" height="22" rx="4" fill="#15803d"
            style={{ transformOrigin: "140px 114px", animation: "bar-grow 380ms ease-out 280ms both" }}
          />
          <rect
            x="154" y="78" width="12" height="36" rx="4" fill="#22c55e"
            style={{ transformOrigin: "160px 114px", animation: "bar-grow 380ms ease-out 380ms both" }}
          />
          <rect
            x="174" y="62" width="12" height="52" rx="4" fill="#a3e635"
            style={{ transformOrigin: "180px 114px", animation: "bar-grow 380ms ease-out 480ms both" }}
          />

          {/* Self-Drawing Upward Trend Line */}
          <path
            d="M132 82 C148 76 164 66 184 52"
            stroke="#bef264"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray="80"
            style={{ animation: "draw-stroke 520ms cubic-bezier(0.22, 1, 0.36, 1) 520ms both" }}
          />
          <path
            d="M176 51 L185 51 L184 60"
            stroke="#bef264"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray="30"
            style={{ animation: "draw-stroke 260ms ease-out 820ms both" }}
          />
        </g>
      </svg>
    </div>
  );
}

import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import { LogoMark } from "./Logo";

interface AuthLayoutProps {
  title: string;
  subtitle?: string | undefined;
  panelTitle?: string | undefined;
  panelSubtitle?: string | undefined;
  panelActionLabel?: string | undefined;
  panelActionTo?: "/signin" | "/signup" | undefined;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Cohesive Responsive Auth Layout (Separate Mobile, Tablet & Desktop compositions)
 * - Mobile (< 768px): Deep forest green artistic header + subtle slow organic wave into clean white form card
 * - Tablet & Desktop (>= 768px): Widescreen split-screen with deep green brand panel, organic SVG wave divider, and crisp white form panel
 */
export function AuthLayout({
  title,
  subtitle,
  panelTitle = "Welcome Back",
  panelSubtitle = "Sign in to manage your counter, inventory, and daily sales in seconds.",
  panelActionLabel,
  panelActionTo,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="relative min-h-[100dvh] w-full bg-white flex flex-col md:grid md:grid-cols-12 overflow-x-hidden select-none">
      {/* ===================================================================
          MOBILE HEADER (< 768px): Deep green header + taller organic wave
      =================================================================== */}
      <header className="relative md:hidden w-full bg-[#16022e] pt-16 pb-32 px-6 flex flex-col items-center justify-center text-center overflow-hidden shrink-0">
        {/* Subtle restrained ambient glow */}
        <div className="absolute -top-12 right-0 w-56 h-56 rounded-full bg-[#6302D1]/25 blur-2xl pointer-events-none" />
        <div className="absolute bottom-6 -left-10 w-48 h-48 rounded-full bg-[#d8b4fe]/15 blur-2xl pointer-events-none" />

        {/* Subtle slow contour lines */}
        <svg
          className="absolute inset-0 w-full h-full opacity-20 pointer-events-none animate-wave-drift"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path d="M-40,40 Q120,15 280,60 T580,30" fill="none" stroke="#d8b4fe" strokeWidth="1.2" />
          <path
            d="M-40,95 Q160,55 340,115 T620,80"
            fill="none"
            stroke="#9333ea"
            strokeWidth="1.2"
          />
          <path
            d="M-40,150 Q140,115 320,165 T600,135"
            fill="none"
            stroke="#6302D1"
            strokeWidth="1.2"
          />
        </svg>

        <Link
          to="/"
          className="relative z-10 flex flex-col items-center gap-3 active:scale-95 transition-transform"
        >
          <LogoMark size={64} />
          <span className="text-2xl font-extrabold tracking-tight text-white">
            Petti<span className="text-[#d8b4fe]">POS</span>
          </span>
        </Link>

        {/* Deeper artistic wave transition bringing the top shape down */}
        <div className="absolute -bottom-px inset-x-0 w-full leading-none pointer-events-none">
          <svg
            viewBox="0 0 1440 140"
            preserveAspectRatio="none"
            className="w-full h-20 text-white"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M0,35 C300,145 580,5 900,70 C1140,115 1310,30 1440,55 L1440,140 L0,140 Z"
              fill="#d8b4fe"
              fillOpacity="0.18"
            />
            <path
              d="M0,55 C320,150 560,15 860,72 C1120,120 1290,38 1440,65 L1440,140 L0,140 Z"
              fill="#ffffff"
            />
          </svg>
        </div>
      </header>

      {/* ===================================================================
          TABLET & DESKTOP LEFT PANEL (>= 768px): Split-screen brand panel
      =================================================================== */}
      <aside className="hidden md:flex md:col-span-5 lg:col-span-6 relative flex-col justify-between bg-gradient-to-br from-[#16022e] via-[#26044f] to-[#43078a] text-white px-10 lg:px-16 py-12 overflow-hidden">
        {/* Ambient glows */}
        <div className="absolute -top-24 -left-24 w-80 h-80 rounded-full bg-[#6302D1]/25 blur-3xl pointer-events-none" />
        <div className="absolute bottom-12 left-1/3 w-72 h-72 rounded-full bg-[#d8b4fe]/15 blur-3xl pointer-events-none" />

        {/* Subtle slow contour pattern */}
        <svg
          className="absolute inset-0 w-full h-full opacity-20 pointer-events-none animate-wave-drift"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M-50,140 Q180,60 400,160 T850,120"
            fill="none"
            stroke="#d8b4fe"
            strokeWidth="1.2"
          />
          <path
            d="M-50,240 Q200,150 450,260 T900,210"
            fill="none"
            stroke="#9333ea"
            strokeWidth="1.2"
          />
          <path
            d="M-50,350 Q160,280 420,380 T850,320"
            fill="none"
            stroke="#6302D1"
            strokeWidth="1.2"
          />
        </svg>

        {/* Top Brand Mark — Exact PettiPOS logo at full scale */}
        <div className="relative z-10">
          <Link
            to="/"
            className="inline-flex items-center gap-3 group active:scale-95 transition-transform"
          >
            <LogoMark size={44} />
            <span className="text-xl font-extrabold tracking-tight text-white">
              Petti<span className="text-[#d8b4fe]">POS</span>
            </span>
          </Link>
        </div>

        {/* Middle Editorial Value Prop */}
        <div className="relative z-10 max-w-md space-y-5 my-auto py-8 animate-rise">
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-950/70 border border-purple-400/30 px-3.5 py-1 text-xs font-medium text-[#e9d5ff]">
            <span>Smart Retail POS</span>
          </div>

          <h2 className="text-3xl lg:text-4xl font-extrabold tracking-tight text-white leading-tight">
            {panelTitle}
          </h2>
          <p className="text-sm lg:text-base leading-relaxed text-purple-100/80">{panelSubtitle}</p>

          <ul className="space-y-2.5 pt-2 text-sm text-purple-100/85">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="size-4 text-[#d8b4fe] shrink-0" />
              <span>Fast counter checkout & digital receipts</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="size-4 text-[#d8b4fe] shrink-0" />
              <span>Real-time stock & multi-shop sync</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="size-4 text-[#d8b4fe] shrink-0" />
              <span>Works reliably even offline</span>
            </li>
          </ul>

          {panelActionLabel && panelActionTo && (
            <div className="pt-3">
              <Link
                to={panelActionTo}
                className="inline-flex items-center justify-center rounded-full border border-purple-300/40 px-7 py-2.5 text-xs font-semibold uppercase tracking-widest text-white hover:bg-white/10 active:scale-95 transition-all"
              >
                {panelActionLabel}
              </Link>
            </div>
          )}
        </div>

        <p className="relative z-10 text-xs text-purple-200/50">
          PettiPOS • Built for small-shop owners
        </p>

        {/* Smooth organic vertical wave on the right edge transitioning to white */}
        <svg
          viewBox="0 0 80 800"
          preserveAspectRatio="none"
          className="absolute top-0 -right-px h-full w-10 lg:w-14 text-white pointer-events-none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M45,0 C10,180 75,320 35,500 C5,640 60,730 40,800 L80,800 L80,0 Z"
            fill="#ffffff"
          />
        </svg>
      </aside>

      {/* ===================================================================
          FORM SECTION (Clean white card on Mobile, Tablet & Desktop)
      =================================================================== */}
      <main className="relative md:col-span-7 lg:col-span-6 flex-1 flex flex-col items-center justify-start pt-3 pb-10 md:justify-center md:py-8 px-6 sm:px-10 lg:px-16 bg-white">
        <div className="w-full max-w-[360px] animate-rise">
          <div className="text-left mb-7">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {title}
            </h1>
            <div className="h-1 w-12 bg-[#6302D1] rounded-full mt-2" />
            {subtitle && <p className="mt-2.5 text-sm text-slate-500">{subtitle}</p>}
          </div>

          <div>{children}</div>

          {footer && <div className="mt-7 text-center text-sm text-slate-500">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label?: string | undefined;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-left">
      {label && <span className="text-xs font-semibold text-slate-700">{label}</span>}
      {children}
      {error ? (
        <span className="block text-xs font-medium text-rose-600 animate-rise">{error}</span>
      ) : hint ? (
        <span className="block text-xs text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}

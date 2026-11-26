import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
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
 * Cohesive Authentication Layout matching PettiPOS onboarding:
 * - Deep forest green header with exact PettiPOS logo (no outer wrapper box)
 * - Subtle slow-drifting organic wave transition into crisp white form card
 */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#03190e] sm:p-6 select-none">
      <div className="relative flex min-h-[100dvh] sm:min-h-[740px] sm:max-h-[90vh] w-full max-w-[410px] flex-col overflow-hidden bg-white sm:rounded-[36px] sm:border sm:border-emerald-500/15 shadow-[0_24px_80px_rgba(0,0,0,0.5)]">
        {/* Deep Green Header */}
        <header className="relative w-full bg-gradient-to-b from-[#041d11] via-[#062919] to-[#083822] pt-10 pb-12 px-6 flex flex-col items-center justify-center text-center overflow-hidden shrink-0">
          {/* Restrained ambient contour lines */}
          <svg
            className="absolute inset-0 w-full h-full opacity-20 pointer-events-none animate-wave-drift"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path d="M-40,36 Q120,10 280,48 T560,24" fill="none" stroke="#a3e635" strokeWidth="1.2" />
            <path d="M-40,78 Q160,44 340,90 T600,62" fill="none" stroke="#10b981" strokeWidth="1.2" />
          </svg>

          {/* Exact PettiPOS Logo — no extra outer box */}
          <Link
            to="/"
            className="relative z-10 flex flex-col items-center active:scale-95 transition-transform"
          >
            <LogoMark size={64} className="drop-shadow-[0_8px_22px_rgba(6,40,22,0.5)]" />
            <span className="mt-3 text-2xl font-extrabold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </Link>

          {/* Minimal Organic Wave Transition into White Form */}
          <div className="absolute -bottom-px inset-x-0 w-full leading-none z-10 pointer-events-none">
            <svg
              viewBox="0 0 410 44"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-full h-9 block"
              preserveAspectRatio="none"
            >
              <path
                d="M0,22 C95,46 165,4 255,22 C330,36 375,14 410,18 L410,44 L0,44 Z"
                fill="#ffffff"
              />
            </svg>
          </div>
        </header>

        {/* Clean White Form Section */}
        <main className="relative z-20 flex-1 bg-white text-slate-900 px-7 pt-2 pb-8 flex flex-col justify-between">
          <div className="w-full animate-rise">
            <div className="text-left mb-6">
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                {title}
              </h1>
              <div className="h-1 w-11 bg-[#a3e635] rounded-full mt-1.5" />
              {subtitle && (
                <p className="mt-2 text-xs sm:text-sm text-slate-500">{subtitle}</p>
              )}
            </div>

            <div>{children}</div>
          </div>

          {footer && (
            <div className="mt-6 pt-2 text-center text-xs sm:text-sm text-slate-500">
              {footer}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5 text-left">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      {children}
      {error ? (
        <span className="block text-xs font-medium text-rose-600 animate-rise">
          {error}
        </span>
      ) : hint ? (
        <span className="block text-xs text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}

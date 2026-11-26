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
 * Responsive Authentication Layout inspired by Reference Images 4, 5, and 6
 * adapted strictly to the PettiPOS deep forest green, emerald, lime, and off-white palette:
 * - Mobile: Top organic green dome with logo + white lower card with bottom-left green curve accent
 * - Desktop/Tablet: Split-screen with curved green left panel + clean white right form panel with top-right green curve accent
 */
export function AuthLayout({
  title,
  subtitle,
  panelTitle = "Welcome Back!",
  panelSubtitle = "To stay connected with us please login with your personal info",
  panelActionLabel = "Sign In",
  panelActionTo = "/signin",
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="relative min-h-screen w-full bg-white flex flex-col md:flex-row overflow-x-hidden select-none">
      {/* ===================================================================
          MOBILE HEADER: Organic curved deep green dome (References 4 & 5)
      =================================================================== */}
      <div className="relative md:hidden w-full bg-gradient-to-br from-[#063822] via-[#0a5c38] to-[#08492d] pt-10 pb-14 px-6 flex flex-col items-center justify-center text-center rounded-b-[48%]">
        <Link to="/" className="flex flex-col items-center gap-2.5 active:scale-95 transition-transform">
          <div className="p-2 rounded-full bg-white/10 backdrop-blur-xs border border-white/15 shadow-lg">
            <LogoMark size={58} />
          </div>
          <span className="text-xl font-extrabold tracking-tight text-white">
            Petti<span className="text-[#a3e635]">POS</span>
          </span>
        </Link>
      </div>

      {/* ===================================================================
          DESKTOP / TABLET LEFT PANEL: Curved organic green welcome panel (Reference 6)
      =================================================================== */}
      <aside className="hidden md:flex md:w-[46%] lg:w-[44%] relative flex-col items-center justify-between bg-gradient-to-br from-[#052919] via-[#095333] to-[#0b6840] text-white px-10 py-12 rounded-r-[48%] shadow-[12px_0_40px_rgba(5,41,25,0.16)] z-10">
        <div className="w-full flex justify-center pt-4">
          <Link to="/" className="flex flex-col items-center gap-3 group active:scale-95 transition-transform">
            <div className="p-2.5 rounded-3xl bg-white/10 border border-white/15 shadow-xl">
              <LogoMark size={64} />
            </div>
            <span className="text-2xl font-extrabold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </Link>
        </div>

        <div className="max-w-xs text-center space-y-4 my-auto py-8 animate-rise">
          <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-white">
            {panelTitle}
          </h2>
          <p className="text-sm leading-relaxed text-emerald-100/85">
            {panelSubtitle}
          </p>
          <div className="pt-4">
            <Link
              to={panelActionTo}
              className="inline-flex items-center justify-center rounded-full border border-white/75 px-10 py-3 text-xs font-semibold uppercase tracking-widest text-white hover:bg-white/10 active:scale-95 transition-all"
            >
              {panelActionLabel}
            </Link>
          </div>
        </div>

        <p className="text-[11px] tracking-widest uppercase text-emerald-200/60">
          PettiPOS • Smart Point of Sale
        </p>
      </aside>

      {/* ===================================================================
          FORM PANEL (Mobile body / Desktop right panel)
      =================================================================== */}
      <main className="relative flex-1 flex flex-col items-center justify-center px-6 py-8 sm:px-10 md:px-12 bg-white">
        {/* Desktop top-right decorative green organic corner curve (Reference 6) */}
        <div className="hidden md:block pointer-events-none absolute top-0 right-0 w-28 h-28 bg-gradient-to-bl from-[#0b6840] to-[#063822] rounded-bl-[100%]" />

        {/* Mobile bottom-left decorative green organic corner curve (Reference 5) */}
        <div className="md:hidden pointer-events-none fixed bottom-0 left-0 w-20 h-20 bg-gradient-to-tr from-[#08492d] to-[#107a4b] rounded-tr-[100%] z-0" />

        <div className="relative z-10 w-full max-w-[340px] animate-rise">
          <div className="text-center mb-7">
            <h1 className="text-3xl font-extrabold tracking-tight text-[#085c37]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
            )}
          </div>

          <div>{children}</div>

          {footer && (
            <div className="mt-6 text-center text-sm text-slate-500">
              {footer}
            </div>
          )}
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
    <label className="block space-y-1 text-left">
      {label && <span className="sr-only">{label}</span>}
      {children}
      {error ? (
        <span className="block pl-4 text-xs font-medium text-rose-600 animate-rise">
          {error}
        </span>
      ) : hint ? (
        <span className="block pl-4 text-xs text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}

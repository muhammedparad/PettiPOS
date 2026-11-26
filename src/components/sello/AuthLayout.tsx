import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LogoMark } from "./Logo";

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string | undefined;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="relative min-h-screen w-full flex flex-col justify-between overflow-x-hidden bg-gradient-to-b from-[#051c11] via-[#082b1b] to-[#04160d]">
      {/* ---------------- Top Section: Deep Forest Green with Contour Lines & Logo ---------------- */}
      <div className="relative pt-10 pb-6 px-6 flex flex-col items-center justify-center text-center">
        {/* Ambient Glows */}
        <div className="absolute -top-20 -left-20 w-64 h-64 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
        <div className="absolute top-10 right-0 w-52 h-52 rounded-full bg-lime-400/10 blur-3xl pointer-events-none" />

        {/* Contour Map Wave Pattern Overlay */}
        <svg
          className="absolute inset-0 w-full h-full opacity-20 pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M-20,40 Q150,15 320,60 T650,30"
            fill="none"
            stroke="#a3e635"
            strokeWidth="1.2"
          />
          <path
            d="M-20,80 Q200,45 420,100 T750,70"
            fill="none"
            stroke="#10b981"
            strokeWidth="1.2"
          />
          <path
            d="M-20,130 Q160,95 380,140 T700,110"
            fill="none"
            stroke="#047857"
            strokeWidth="1.2"
          />
        </svg>

        {/* Logo Badge & Brand Name */}
        <Link to="/" className="relative z-10 flex flex-col items-center group transition-transform active:scale-95">
          <LogoMark size={64} className="shadow-[0_8px_30px_rgba(16,185,129,0.3)]" />
          <span className="mt-3 text-2xl font-extrabold tracking-tight text-white">
            Petti<span className="text-emerald-400">POS</span>
          </span>
        </Link>
      </div>

      {/* ---------------- Organic Wave Divider (Screen 5 Reference Transition) ---------------- */}
      <div className="relative w-full leading-none z-10 -mb-1">
        <svg
          viewBox="0 0 1440 90"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-12 sm:h-16 text-white preserve-3d"
        >
          <path
            d="M0,45 C280,95 480,10 720,45 C960,80 1200,15 1440,40 L1440,90 L0,90 Z"
            fill="#ffffff"
          />
        </svg>
      </div>

      {/* ---------------- Lower Panel: Clean White Card ---------------- */}
      <div className="relative z-20 flex-1 bg-white text-slate-900 px-6 pt-2 pb-12 sm:px-8 flex flex-col items-center">
        <div className="w-full max-w-sm">
          {/* Title & Subtitle */}
          <div className="text-left mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
            {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          </div>

          {/* Form Content */}
          <div>{children}</div>

          {/* Footer Text */}
          {footer && <div className="mt-7 text-center text-sm text-slate-500">{footer}</div>}
        </div>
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
      <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">{label}</span>
      {children}
      {error ? (
        <span className="block text-xs font-medium text-rose-600 animate-rise">{error}</span>
      ) : hint ? (
        <span className="block text-xs text-slate-400">{hint}</span>
      ) : null}
    </label>
  );
}

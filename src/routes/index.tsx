import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  CreditCard,
  Menu,
  Package,
  QrCode,
  Receipt,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Users,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedLogoMark, Logo } from "@/components/sello/Logo";
import { markLaunchIntroPlayed } from "@/components/sello/LaunchIntro";
import { useAccountContext, usePublicPlans, useSession } from "@/lib/hooks/queries";
import type { Plan } from "@/lib/domain/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PettiPOS — Your shop. Your sales. Simplified." },
      {
        name: "description",
        content:
          "PettiPOS helps small businesses manage daily sales, products, customers, loyalty, and shop operations without unnecessary complexity.",
      },
      { property: "og:title", content: "PettiPOS — Your shop. Your sales. Simplified." },
      {
        property: "og:description",
        content:
          "Fast billing, barcode scanning, inventory, customers, and digital receipts for small retail shops.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const FEATURES = [
  {
    icon: Zap,
    title: "Fast counter checkout",
    description:
      "Tap products, scan barcodes, apply discounts, and calculate cash change in seconds.",
    tag: "Billing",
  },
  {
    icon: ScanLine,
    title: "Camera & USB barcode scan",
    description:
      "Scan EAN-13, UPC-A, and Code 128 right from your phone camera or any USB/Bluetooth scanner.",
    tag: "Hardware-ready",
  },
  {
    icon: Package,
    title: "Inventory & stock alerts",
    description:
      "Organize categories, variants, and automatic stock tracking with low-stock warnings.",
    tag: "Catalog",
  },
  {
    icon: Users,
    title: "Two-way customer balances",
    description:
      "Track customer dues and shop-owed change with instant phone-number lookup at checkout.",
    tag: "Credit & Dues",
  },
  {
    icon: Sparkles,
    title: "Loyalty & promotional offers",
    description: "Reward repeat shoppers with points, automatic tier segments, and custom offers.",
    tag: "Business",
  },
  {
    icon: QrCode,
    title: "Digital QR & PDF receipts",
    description:
      "Share tamper-proof receipt links via WhatsApp, QR code, thermal print, or PDF download.",
    tag: "Receipts",
  },
];

const SHOWCASE_TABS = [
  {
    id: "sell",
    label: "Sell Counter",
    icon: ScanLine,
    headline: "Built for fast, zero-friction counter checkout",
    points: [
      "Recent scanned items panel with instant +/− quantity controls",
      "Cash tendered & change calculation with two-way balance tracking",
      "Cash, UPI, Card, and Credit payment recording",
    ],
    previewTitle: "Counter · Sale #1042",
    previewItems: [
      { name: "Filter Coffee 250g", qty: "2 × ₹180", total: "₹360" },
      { name: "Organic Honey 500g", qty: "1 × ₹320", total: "₹320" },
    ],
    previewTotal: "₹680.00",
  },
  {
    id: "products",
    label: "Products & Scan",
    icon: Package,
    headline: "Scan-to-add inventory & clean catalog control",
    points: [
      "Scan a barcode to inspect existing items or add new ones in one flow",
      "Categories, size/color variants, and optional stock tracking",
      "Bulk CSV import and export with formula-injection protection",
    ],
    previewTitle: "Catalog · 48 Active SKUs",
    previewItems: [
      { name: "EAN-13: 8901030875236", qty: "Matched", total: "In Stock (24)" },
      { name: "New Scan: 4006381333931", qty: "Pre-filled", total: "Ready to Save" },
    ],
    previewTotal: "0 Duplicates",
  },
  {
    id: "customers",
    label: "Loyalty & Credit",
    icon: Users,
    headline: "Know every regular customer by phone number",
    points: [
      "Instant partial phone/name suggestions during checkout",
      "Automatic loyalty points earn, redeem, and refund reversal",
      "Clear customer segments: Regulars, High-value, Inactive, New",
    ],
    previewTitle: "Customer · Amina (+120 pts)",
    previewItems: [
      { name: "Outstanding Credit", qty: "Due", total: "₹250.00" },
      { name: "Loyalty Reward", qty: "Redeemable", total: "₹120.00 off" },
    ],
    previewTotal: "High-value",
  },
  {
    id: "analytics",
    label: "Analytics",
    icon: BarChart3,
    headline: "Real margins, trends, and daily shop summaries",
    points: [
      "Revenue, gross profit, and cost-coverage visibility",
      "Best-selling & slow-moving SKU breakdowns",
      "Shop-local daily summaries separated by Cash, UPI, Card & Credit",
    ],
    previewTitle: "Today's Summary",
    previewItems: [
      { name: "34 Completed Sales", qty: "UPI + Cash", total: "₹18,450" },
      { name: "Estimated Margin", qty: "92% costed", total: "+28.4%" },
    ],
    previewTotal: "Live Sync",
  },
];

const TESTIMONIALS = [
  {
    quote:
      "We switched from paper registers in 10 minutes. Scanning items with a phone camera at the counter saved us hours every week.",
    author: "Fathima K.",
    role: "Owner, GreenBasket Mart",
  },
  {
    quote:
      "Tracking customer dues and unreturned change used to cause arguments. Now everything is clear on one screen by phone number.",
    author: "Rahul M.",
    role: "Founder, Urban Threads",
  },
  {
    quote:
      "Loyalty points and profit analytics gave us real visibility into what actually sells and brings regulars back.",
    author: "Sandeep V.",
    role: "Manager, CarePlus Pharmacy",
  },
];

const FAQS = [
  {
    q: "How does the Starter Free plan work?",
    a: "Starter Free (₹0) runs 100% locally in your browser/device storage (IndexedDB) for up to 10 products, so you can test billing and receipts with zero setup cost.",
  },
  {
    q: "Can I upgrade from Free to Pro or Business later?",
    a: "Yes. When you upgrade to Pro or Business, you can migrate your local products and customers to encrypted cloud storage in one click from the Subscription page.",
  },
  {
    q: "Do I need special hardware to scan barcodes?",
    a: "No. PettiPOS works with your phone or laptop camera out of the box, and also supports USB and Bluetooth keyboard-wedge barcode scanners.",
  },
  {
    q: "Is my shop data private and isolated?",
    a: "Yes. Every cloud shop is isolated with PostgreSQL Row-Level Security, httpOnly cookie sessions, and server-verified permissions.",
  },
];

function Index() {
  const { status } = useSession();
  const { data: ctx } = useAccountContext(status !== "signedOut" && status !== "loading");
  const {
    data: plans,
    isLoading: plansLoading,
    isError: plansError,
    refetch: refetchPlans,
  } = usePublicPlans();
  const navigate = useNavigate();

  const [mobileMenu, setMobileMenu] = useState(false);
  const [activeTab, setActiveTab] = useState(SHOWCASE_TABS[0]!.id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFade, setSplashFade] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setSplashFade(true), 2200);
    const hideTimer = setTimeout(() => {
      setShowSplash(false);
      markLaunchIntroPlayed();
    }, 2800);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  const currentTab = SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0]!;

  const goToApp = () => {
    if (ctx?.profile.isSuperAdmin && !ctx.membership) {
      void navigate({ to: "/admin" });
    } else if (ctx?.profile.approvalStatus === "pending" && !ctx.profile.isSuperAdmin) {
      void navigate({ to: "/pending" });
    } else if (!ctx?.membership) {
      void navigate({ to: "/setup" });
    } else {
      void navigate({ to: "/sell" });
    }
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col selection:bg-[#d8b4fe]/40 selection:text-[#16022e]">
      {/* Splash Overlay */}
      {showSplash && (
        <div
          className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#16022e] text-white transition-opacity duration-500 ${
            splashFade ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
        >
          <div className="flex flex-col items-center gap-4">
            <AnimatedLogoMark size={76} />
            <div className="text-center animate-rise">
              <p className="text-2xl font-extrabold tracking-tight text-white">PettiPOS</p>
              <p className="text-xs font-medium tracking-widest uppercase text-[#d8b4fe]/80 mt-1">
                Your shop. Your sales. Simplified.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
          1. STICKY GLASSMORPHIC HEADER
      =================================================================== */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#16022e]/90 backdrop-blur-xl text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 transition-transform hover:scale-[1.02]">
            <Logo theme="dark" markSize={32} textSize="text-lg" />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-purple-100/80">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#showcase" className="hover:text-white transition-colors">
              Showcase
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </a>
            <a href="#about" className="hover:text-white transition-colors">
              FAQ
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            {status !== "signedOut" && status !== "loading" ? (
              <Button
                onClick={goToApp}
                className="rounded-full bg-[#6302D1] hover:bg-[#7514e6] text-white shadow-lg shadow-[#6302D1]/30 transition-all hover:scale-[1.02]"
              >
                Open POS <ArrowRight className="size-4 ml-1" />
              </Button>
            ) : (
              <>
                <Button
                  asChild
                  variant="ghost"
                  className="text-purple-100 hover:text-white hover:bg-white/10"
                >
                  <Link to="/signin">Sign In</Link>
                </Button>
                <Button
                  asChild
                  className="rounded-full bg-[#d8b4fe] hover:bg-[#e9d5ff] text-[#16022e] font-semibold px-5 shadow-lg shadow-[#6302D1]/25 transition-all hover:scale-[1.03]"
                >
                  <Link to="/signup">Start Free</Link>
                </Button>
              </>
            )}
          </div>

          <button
            type="button"
            className="md:hidden p-2 rounded-lg text-purple-100 hover:bg-white/10"
            aria-label="Toggle menu"
            onClick={() => setMobileMenu((v) => !v)}
          >
            {mobileMenu ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>

        {mobileMenu && (
          <div className="md:hidden border-t border-white/10 bg-[#16022e] px-4 py-4 space-y-3 animate-rise">
            <a
              href="#features"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-sm text-purple-100"
            >
              Features
            </a>
            <a
              href="#showcase"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-sm text-purple-100"
            >
              Showcase
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-sm text-purple-100"
            >
              Pricing
            </a>
            <a
              href="#about"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-sm text-purple-100"
            >
              FAQ
            </a>
            <div className="pt-2 flex flex-col gap-2">
              {status !== "signedOut" && status !== "loading" ? (
                <Button onClick={goToApp} className="w-full bg-[#6302D1] text-white">
                  Open POS
                </Button>
              ) : (
                <>
                  <Button
                    asChild
                    variant="outline"
                    className="w-full border-purple-400/30 text-white bg-transparent"
                  >
                    <Link to="/signin">Sign In</Link>
                  </Button>
                  <Button asChild className="w-full bg-[#d8b4fe] text-[#16022e] font-semibold">
                    <Link to="/signup">Start Free</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* ===================================================================
          2. FESTIE-INSPIRED HERO SECTION WITH GLOW & LIVE COUNTER PREVIEW
      =================================================================== */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#16022e] via-[#210342] to-[#26044f] text-white pt-14 pb-20 sm:pt-20 sm:pb-28">
        {/* Ambient animated gradient orbs */}
        <div className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 size-[520px] rounded-full bg-[#6302D1]/30 blur-[120px] animate-pulse" />
        <div className="pointer-events-none absolute -bottom-24 right-0 size-[340px] rounded-full bg-[#d8b4fe]/15 blur-[100px]" />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 grid gap-12 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6 text-center lg:text-left animate-rise">
            <div className="inline-flex items-center gap-2 rounded-full border border-purple-400/30 bg-white/5 backdrop-blur-md px-3.5 py-1.5 text-xs font-medium text-[#d8b4fe]">
              <span className="size-2 rounded-full bg-emerald-400 animate-ping" />
              <span>Modern Retail Point of Sale Operating System</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.08]">
              Your shop. Your sales.{" "}
              <span className="bg-gradient-to-r from-[#d8b4fe] via-white to-[#a855f7] bg-clip-text text-transparent">
                Simplified.
              </span>
            </h1>

            <p className="mx-auto lg:mx-0 max-w-xl text-base sm:text-lg text-purple-100/80 leading-relaxed">
              Bill customers in seconds, scan barcodes with any camera or USB scanner, track stock &
              customer balances, and grow repeat sales with built-in loyalty.
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3.5 pt-2">
              <Button
                asChild
                size="xl"
                className="rounded-full bg-[#d8b4fe] hover:bg-[#e9d5ff] text-[#16022e] font-bold px-7 shadow-xl shadow-[#6302D1]/35 transition-all hover:-translate-y-0.5"
              >
                <Link to="/signup">
                  Start Free in 60s <ArrowRight className="size-4 ml-1" />
                </Link>
              </Button>
              <Button
                asChild
                size="xl"
                variant="outline"
                className="rounded-full border-purple-300/30 bg-white/5 hover:bg-white/10 text-white px-7 backdrop-blur-md transition-all"
              >
                <a href="#pricing">Compare Plans</a>
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/10 max-w-lg mx-auto lg:mx-0">
              <div>
                <p className="text-xl sm:text-2xl font-extrabold text-white">₹0</p>
                <p className="text-xs text-purple-200/70">Starter Free local POS</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-extrabold text-white">&lt; 2 min</p>
                <p className="text-xs text-purple-200/70">Setup & first sale</p>
              </div>
              <div>
                <p className="text-xl sm:text-2xl font-extrabold text-white">100%</p>
                <p className="text-xs text-purple-200/70">RLS shop isolation</p>
              </div>
            </div>
          </div>

          {/* Interactive-style floating POS counter preview */}
          <div className="lg:col-span-5 animate-rise" style={{ animationDelay: "120ms" }}>
            <div className="rounded-3xl border border-purple-400/25 bg-[#1b0438]/90 backdrop-blur-xl p-5 shadow-2xl shadow-black/40 transition-transform duration-500 hover:-translate-y-1">
              <div className="flex items-center justify-between pb-4 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="grid size-9 place-items-center rounded-xl bg-[#6302D1] text-white">
                    <Store className="size-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">Counter #1 · Live Checkout</p>
                    <p className="text-[11px] text-purple-200/70">Recent scanned items</p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  Scanner Ready
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {[
                  { name: "Arabica Coffee 250g", price: "₹240", qty: 2, sub: "₹480" },
                  { name: "Butter Cookies Tin", price: "₹150", qty: 1, sub: "₹150" },
                ].map((item, idx) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between rounded-2xl bg-white/5 border border-white/10 px-3.5 py-2.5 transition-colors hover:bg-white/10"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white">{item.name}</p>
                      <p className="text-xs text-purple-200/70">
                        {item.price} × {item.qty}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-lg bg-white/10 px-2 py-0.5 text-xs font-medium text-purple-100">
                        {idx === 0 ? "Newest" : "Recent"}
                      </span>
                      <span className="text-sm font-bold tabular-nums text-[#d8b4fe]">
                        {item.sub}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 rounded-2xl bg-[#2a0757] border border-purple-400/20 p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-purple-200/70">Total payable (Cash / UPI / Card)</p>
                  <p className="text-xl font-extrabold tabular-nums text-white">₹630.00</p>
                </div>
                <Link
                  to="/signup"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#d8b4fe] px-4 py-2 text-xs font-bold text-[#16022e] hover:bg-[#e9d5ff] transition-colors"
                >
                  Checkout <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          3. BENTO FEATURES GRID
      =================================================================== */}
      <section id="features" className="py-20 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#6302D1]">
              Everything You Need
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
              Built for speed at the counter
            </h2>
            <p className="text-slate-600 text-sm sm:text-base">
              Clean workflows engineered for kirana stores, clothing boutiques, pharmacies, and
              retail counters.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, idx) => (
              <div
                key={f.title}
                className="group relative rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#6302D1]/40 hover:shadow-xl hover:shadow-[#6302D1]/10"
                style={{ animationDelay: `${idx * 60}ms` }}
              >
                <div className="flex items-center justify-between mb-4">
                  <div className="grid size-11 place-items-center rounded-2xl bg-[#f3e8ff] text-[#6302D1] transition-transform duration-300 group-hover:scale-110">
                    <f.icon className="size-5" />
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                    {f.tag}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{f.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================
          4. INTERACTIVE PRODUCT SHOWCASE
      =================================================================== */}
      <section id="showcase" className="py-20 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#6302D1]">
                Interactive Preview
              </p>
              <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
                One workspace from scan to insight
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {SHOWCASE_TABS.map((t) => {
                const active = t.id === activeTab;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                      active
                        ? "bg-[#16022e] text-white shadow-md shadow-[#16022e]/20"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    <t.icon className="size-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            key={currentTab.id}
            className="grid gap-8 lg:grid-cols-12 items-center rounded-3xl border border-purple-100 bg-gradient-to-br from-[#faf5ff] to-white p-6 sm:p-10 shadow-sm animate-rise"
          >
            <div className="lg:col-span-6 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#f3e8ff] px-3 py-1 text-xs font-semibold text-[#6302D1]">
                <currentTab.icon className="size-3.5" />
                {currentTab.label}
              </div>
              <h3 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                {currentTab.headline}
              </h3>
              <ul className="space-y-3">
                {currentTab.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <Check className="size-4 shrink-0 text-[#6302D1] mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-purple-200/70 bg-white p-5 shadow-lg shadow-purple-900/5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <span className="text-sm font-bold text-slate-900">
                    {currentTab.previewTitle}
                  </span>
                  <CreditCard className="size-4 text-[#6302D1]" />
                </div>
                <div className="mt-4 space-y-2.5">
                  {currentTab.previewItems.map((row) => (
                    <div
                      key={row.name}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{row.name}</p>
                        <p className="text-xs text-slate-500">{row.qty}</p>
                      </div>
                      <span className="font-bold text-[#6302D1]">{row.total}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Status</span>
                  <span className="text-base font-extrabold text-slate-900">
                    {currentTab.previewTotal}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          5. DYNAMIC PRICING & PLANS (FROM SUPABASE)
      =================================================================== */}
      <section id="pricing" className="py-20 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#6302D1]">
              Plans & Pricing
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
              Simple, transparent plans
            </h2>
            <p className="text-slate-600 text-sm sm:text-base">
              Start free locally on your device, or scale with cloud backup, inventory alerts, and
              loyalty.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3 items-stretch">
            {plansLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[420px] rounded-3xl border border-slate-200 bg-white animate-pulse p-7"
                />
              ))
            ) : plansError || !plans?.length ? (
              <div className="md:col-span-3 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                <p className="text-base font-semibold text-slate-900">
                  Couldn&apos;t load subscription plans right now
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Live plans are loaded directly from the backend database. Please try again.
                </p>
                <Button variant="outline" className="mt-4" onClick={() => void refetchPlans()}>
                  Try again
                </Button>
              </div>
            ) : (
              plans
                .slice()
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((plan: Plan) => {
                  const popular = plan.slug === "pro";
                  return (
                    <div
                      key={plan.id}
                      className={`relative rounded-3xl p-7 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1 ${
                        popular
                          ? "bg-[#16022e] text-white border-2 border-[#6302D1] shadow-2xl shadow-[#6302D1]/20"
                          : "bg-white text-slate-900 border border-slate-200 shadow-sm hover:shadow-lg"
                      }`}
                    >
                      {popular && (
                        <span className="absolute -top-3.5 right-6 rounded-full bg-[#d8b4fe] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#16022e]">
                          Most Popular
                        </span>
                      )}
                      <div>
                        <h3
                          className={`text-lg font-bold ${popular ? "text-white" : "text-slate-900"}`}
                        >
                          {plan.name}
                        </h3>
                        <p
                          className={`mt-1 text-xs ${popular ? "text-purple-200/80" : "text-slate-500"}`}
                        >
                          {plan.description}
                        </p>
                        <div className="mt-5 flex items-baseline gap-1">
                          <span className="text-4xl font-extrabold tabular-nums">
                            {plan.priceAmount === 0 ? "₹0" : `₹${plan.priceAmount}`}
                          </span>
                          <span
                            className={`text-xs ${popular ? "text-purple-200/70" : "text-slate-500"}`}
                          >
                            {plan.priceAmount === 0 ? "/ forever" : `/ ${plan.billingCycle}`}
                          </span>
                        </div>
                        <ul className="mt-6 space-y-2.5">
                          {(plan.features ?? []).map((feat) => (
                            <li key={feat} className="flex items-start gap-2.5 text-sm">
                              <Check
                                className={`size-4 shrink-0 mt-0.5 ${popular ? "text-[#d8b4fe]" : "text-[#6302D1]"}`}
                              />
                              <span className={popular ? "text-purple-100/90" : "text-slate-700"}>
                                {feat}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <Button
                        asChild
                        size="lg"
                        className={`mt-8 w-full rounded-full font-bold transition-transform hover:scale-[1.02] ${
                          popular
                            ? "bg-[#d8b4fe] hover:bg-[#e9d5ff] text-[#16022e]"
                            : "bg-[#6302D1] hover:bg-[#5102ad] text-white"
                        }`}
                      >
                        <Link to="/signup" search={{ plan: plan.slug }}>
                          {plan.priceAmount === 0 ? "Start Free" : `Choose ${plan.name}`}
                        </Link>
                      </Button>
                    </div>
                  );
                })
            )}
          </div>
        </div>
      </section>

      {/* ===================================================================
          6. TESTIMONIALS, SECURITY & FAQ
      =================================================================== */}
      <section id="about" className="py-20 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-16">
          <div className="grid gap-5 md:grid-cols-3">
            {TESTIMONIALS.map((t) => (
              <div
                key={t.author}
                className="rounded-3xl border border-slate-200 bg-slate-50/60 p-6 flex flex-col justify-between"
              >
                <p className="text-sm text-slate-700 leading-relaxed">&ldquo;{t.quote}&rdquo;</p>
                <div className="mt-5 pt-4 border-t border-slate-200/70">
                  <p className="text-sm font-bold text-slate-900">{t.author}</p>
                  <p className="text-xs text-slate-500">{t.role}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mx-auto max-w-4xl">
            <div className="rounded-3xl bg-purple-50/70 border border-purple-100 p-8 mb-14 flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#6302D1] text-white">
                <ShieldCheck className="size-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Built with security &amp; reliability first
                </h3>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                  Every shop on PettiPOS is isolated with database-level Row-Level Security,
                  server-verified sessions, and audited transactions.
                </p>
              </div>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 text-center">
              Frequently asked questions
            </h2>
            <div className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
              {FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div key={item.q} className="py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="flex w-full items-center justify-between text-left font-semibold text-slate-900 cursor-pointer"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`size-4 text-slate-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
                      />
                    </button>
                    {open && (
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          7. FINAL CTA & FOOTER
      =================================================================== */}
      <section className="py-16 bg-gradient-to-r from-[#16022e] via-[#26044f] to-[#16022e] text-white text-center">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 space-y-5">
          <Smartphone className="size-9 text-[#d8b4fe] mx-auto" />
          <h2 className="text-3xl font-extrabold tracking-tight">
            Ready to simplify your counter?
          </h2>
          <p className="text-purple-100/80 text-sm sm:text-base">
            Create your PettiPOS account today and manage your shop from any phone, tablet, or
            desktop.
          </p>
          <Button
            asChild
            size="xl"
            className="rounded-full bg-[#d8b4fe] hover:bg-[#e9d5ff] text-[#16022e] font-bold px-8 shadow-lg shadow-[#6302D1]/30 transition-transform hover:scale-[1.03]"
          >
            <Link to="/signup">Create Your Shop</Link>
          </Button>
        </div>
      </section>

      <footer className="bg-[#16022e] text-purple-100/70 py-10 border-t border-purple-900/60">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-6">
          <Logo theme="dark" markSize={28} textSize="text-base" />
          <div className="flex flex-wrap items-center justify-center gap-6 text-xs font-medium">
            <a href="#features" className="hover:text-white">
              Features
            </a>
            <a href="#showcase" className="hover:text-white">
              Showcase
            </a>
            <a href="#pricing" className="hover:text-white">
              Pricing
            </a>
            <a href="#about" className="hover:text-white">
              FAQ
            </a>
            <a href="mailto:support@pettipos.app" className="hover:text-white">
              Support
            </a>
            <Link to="/signin" className="hover:text-white">
              Sign In
            </Link>
          </div>
          <p className="text-xs text-purple-200/40">© {new Date().getFullYear()} PettiPOS</p>
        </div>
      </footer>
    </div>
  );
}

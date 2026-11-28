import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Menu,
  Minus,
  Package,
  Plus,
  QrCode,
  Receipt,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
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
          "PettiPOS helps retail shops run billing, barcode scanning, inventory, customer balances, loyalty, and receipts from any device.",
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

type FeatureItem = {
  id: string;
  badge: string;
  title: string;
  shortTitle: string;
  description: string;
  icon: typeof ScanLine;
};

const FEATURE_ITEMS: FeatureItem[] = [
  {
    id: "fast-checkout",
    badge: "COUNTER CHECKOUT",
    title: "Tap, Scan, Done in Seconds",
    shortTitle: "Tap, Scan, Done",
    description:
      "Complete cash, UPI, card, and credit bills effortlessly. Cash change is calculated live with automatic customer balance tracking.",
    icon: Zap,
  },
  {
    id: "camera-scan",
    badge: "BARCODE ENGINE",
    title: "Scan With Any Phone or USB",
    shortTitle: "Camera & USB Scan",
    description:
      "Reads EAN-13, EAN-8, UPC-A, UPC-E, and Code 128 right in your browser camera or via any USB/Bluetooth keyboard-wedge scanner.",
    icon: ScanLine,
  },
  {
    id: "recent-panel",
    badge: "RECENT ITEMS PANEL",
    title: "Adjust Quantities Without Leaving Sell",
    shortTitle: "Recent Scanned Panel",
    description:
      "See your 2 most recently scanned products pinned right at the counter with instant +, −, remove, and direct Checkout.",
    icon: Receipt,
  },
  {
    id: "scan-to-add",
    badge: "SMART CATALOG",
    title: "Scan Barcode to Inspect or Add SKU",
    shortTitle: "Scan-to-Add SKUs",
    description:
      "Scan any product barcode in Inventory: edit existing items without duplicates, or add new SKUs with pre-filled barcodes.",
    icon: Package,
  },
  {
    id: "balances",
    badge: "TWO-WAY BALANCES",
    title: "Customer Dues & Change Owed",
    shortTitle: "Two-Way Balances",
    description:
      "Search customers live by partial phone number at checkout. Keep unreturned change as shop credit or collect dues FIFO.",
    icon: Users,
  },
  {
    id: "loyalty",
    badge: "BUSINESS LOYALTY",
    title: "Points, Rewards & Segments",
    shortTitle: "Loyalty & Segments",
    description:
      "Reward regulars with automatic points on every bill, instant checkout redemption, and refund-safe point reversals.",
    icon: Sparkles,
  },
  {
    id: "receipts",
    badge: "DIGITAL RECEIPTS",
    title: "QR Links, WhatsApp & Real PDF",
    shortTitle: "QR & PDF Receipts",
    description:
      "Generate tamper-proof expiring receipt links, share to WhatsApp in one tap, or download crisp PDFs supporting Indic scripts.",
    icon: QrCode,
  },
  {
    id: "analytics",
    badge: "PROFIT & INSIGHTS",
    title: "Real Margins & Stock Intelligence",
    shortTitle: "Profit & Analytics",
    description:
      "Track gross profit, cost coverage, best-sellers, slow movers, and shop-local daily breakdowns by payment method.",
    icon: TrendingUp,
  },
  {
    id: "security",
    badge: "ISOLATED ARCHITECTURE",
    title: "Row-Level Security & Server Math",
    shortTitle: "RLS & Server Auth",
    description:
      "Prices, totals, and stock run inside PostgreSQL transactions with httpOnly cookie sessions and strict shop isolation.",
    icon: ShieldCheck,
  },
];

const SHOP_TYPES = [
  "Kirana & Grocery",
  "Clothing & Boutiques",
  "Pharmacy Counters",
  "Electronics & Mobile",
  "Footwear Stores",
  "Stationery & Books",
  "Bakery & Cafes",
  "Hardware & Tools",
  "Beauty & Cosmetics",
];

const CAPABILITY_ROWS = [
  [
    { label: "Camera Barcode Scan", solid: true },
    { label: "USB & Bluetooth Wedge", solid: false },
    { label: "Cash Change Calculator", solid: true },
    { label: "Two-Way Customer Balances", solid: false },
    { label: "QR Receipt Links", solid: true },
    { label: "WhatsApp Share", solid: false },
  ],
  [
    { label: "Scan-to-Add Products", solid: false },
    { label: "Loyalty Points & Offers", solid: true },
    { label: "Low-Stock Alerts", solid: false },
    { label: "CSV Bulk Import", solid: true },
    { label: "PDF Invoices", solid: false },
    { label: "Offline Queue Sync", solid: true },
  ],
  [
    { label: "Free Local Device Mode", solid: true },
    { label: "Pro Cloud Sync", solid: false },
    { label: "Profit & Margin Insights", solid: true },
    { label: "Customer Segmentation", solid: false },
    { label: "Atomic Refunds & Voids", solid: true },
    { label: "RLS Multi-Tenant Isolation", solid: false },
  ],
];

type Review = {
  quote: string;
  fullQuote: string;
  author: string;
  shop: string;
  date: string;
};

const REVIEWS: Review[] = [
  {
    quote:
      "We moved from paper registers to PettiPOS in under 10 minutes. Camera scanning right on the counter phone doubled our checkout speed.",
    fullQuote:
      "We moved from paper registers to PettiPOS in under 10 minutes. Camera scanning right on the counter phone doubled our checkout speed during evening rush hours, and the recent scanned items bar lets staff fix quantities in one tap.",
    author: "Fathima K.",
    shop: "GreenBasket Mart · Kozhikode",
    date: "Oct 2026",
  },
  {
    quote:
      "Tracking customer dues and unreturned change used to cause confusion every week. Now searching by phone number shows everything clearly.",
    fullQuote:
      "Tracking customer dues and unreturned change used to cause confusion every week. Now typing 4 digits of a customer's phone number at checkout shows their exact balance, shop credit, and loyalty points immediately.",
    author: "Rahul M.",
    shop: "Urban Threads · Bengaluru",
    date: "Nov 2026",
  },
  {
    quote:
      "Loyalty points, promotional offers, and profit analytics gave us clarity on fast-moving SKUs without paying for bulky desktop POS hardware.",
    fullQuote:
      "Loyalty points, promotional offers, and profit analytics gave us clarity on fast-moving SKUs without paying for bulky desktop POS hardware. Every bill syncs cleanly across phone and tablet.",
    author: "Sandeep V.",
    shop: "CarePlus Pharmacy · Kochi",
    date: "Nov 2026",
  },
  {
    quote:
      "Starting on Starter Free on one phone and upgrading to Pro cloud backup took one click. Zero data lost during migration.",
    fullQuote:
      "Starting on Starter Free on one phone and upgrading to Pro cloud backup took one click. All our products and customer records migrated automatically into cloud storage.",
    author: "Amina R.",
    shop: "Spice & Co · Chennai",
    date: "Oct 2026",
  },
];

const FAQS = [
  {
    q: "How does the Starter Free plan work?",
    a: "Starter Free (₹0) runs 100% locally in your browser/device storage (IndexedDB) for up to 10 products, so you can test billing, barcode scanning, and receipts with zero setup cost.",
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
    q: "How do two-way customer balances work at checkout?",
    a: "If a customer pays less than the bill, the remaining balance is recorded as customer due. If you cannot hand back exact cash change, you can store the remaining change as shop-owed credit for their next visit.",
  },
  {
    q: "Is my shop data isolated and secure?",
    a: "Yes. Every cloud shop is strictly isolated with PostgreSQL Row-Level Security, httpOnly cookie sessions, server-calculated totals/stock, and audited transactions.",
  },
];

function useCountUp(target: number, active: boolean, durationMs = 1100) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, active, durationMs]);
  return val;
}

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
  const [activeFeatureId, setActiveFeatureId] = useState(FEATURE_ITEMS[0]!.id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeReview, setActiveReview] = useState<Review | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [splashFade, setSplashFade] = useState(false);

  // Pointer-reactive hero waves & subtle parallax
  const [pointer, setPointer] = useState({ x: 50, y: 50 });
  const statsRef = useRef<HTMLDivElement>(null);
  const [statsVisible, setStatsVisible] = useState(false);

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

  useEffect(() => {
    const el = statsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setStatsVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setStatsVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const statSkus = useCountUp(2500, statsVisible);
  const statSetup = useCountUp(60, statsVisible);
  const statPlans = useCountUp(3, statsVisible);
  const statRls = useCountUp(100, statsVisible);

  const activeFeature = FEATURE_ITEMS.find((f) => f.id === activeFeatureId) ?? FEATURE_ITEMS[0]!;

  // Split 9 features across 3 vertical marquee columns
  const col1 = [FEATURE_ITEMS[0]!, FEATURE_ITEMS[3]!, FEATURE_ITEMS[6]!];
  const col2 = [FEATURE_ITEMS[1]!, FEATURE_ITEMS[4]!, FEATURE_ITEMS[7]!];
  const col3 = [FEATURE_ITEMS[2]!, FEATURE_ITEMS[5]!, FEATURE_ITEMS[8]!];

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
    <div className="min-h-screen overflow-x-clip bg-[#6302D1] text-slate-900 flex flex-col selection:bg-[#d8b4fe]/40 selection:text-[#16022e]">
      {/* Splash Overlay */}
      {showSplash && (
        <div
          className={`fixed inset-0 z-[2000] flex flex-col items-center justify-center bg-[#16022e] text-white transition-opacity duration-500 ${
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
          TOP CANVAS: HEADER + HERO + STATS + MARQUEES (PettiPOS Violet Theme)
      =================================================================== */}
      <div
        className="relative bg-gradient-to-b from-[#6302D1] via-[#4f02a8] to-[#320270] text-white"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
          const y = Math.round(((e.clientY - rect.top) / Math.min(rect.height, 900)) * 100);
          setPointer({ x, y });
        }}
      >
        {/* Interactive Contour SVG Waves (Festie-inspired wave field in PettiPOS lavender) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[760px] overflow-hidden opacity-45">
          <svg
            viewBox="0 0 1440 720"
            preserveAspectRatio="none"
            className="h-full w-full transition-transform duration-700 ease-out"
            style={{
              transform: `translate3d(${(pointer.x - 50) * -0.18}px, ${(pointer.y - 50) * -0.12}px, 0) scale(1.04)`,
            }}
          >
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <path
                key={i}
                fill="none"
                stroke="rgba(216, 180, 254, 0.32)"
                strokeWidth="1.5"
                d={`M-80,${110 + i * 95} C320,${40 + i * 65} 680,${260 + i * 75} 1520,${95 + i * 88}`}
              />
            ))}
          </svg>
          <div
            className="absolute inset-0"
            style={{
              background: `radial-gradient(650px circle at ${pointer.x}% ${Math.min(pointer.y, 70)}%, rgba(216,180,254,0.22), transparent 70%)`,
            }}
          />
          <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#5802bd] to-transparent" />
        </div>

        {/* 1. HEADER */}
        <header className="relative z-[1000] w-full">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between px-6 py-4 md:px-[58px] lg:px-[100px] md:py-[24px]">
            <Link to="/" className="flex items-center gap-2 transition-transform hover:scale-105">
              <Logo theme="dark" markSize={32} textSize="text-xl tracking-tight" />
            </Link>

            <nav className="hidden md:flex items-center gap-8 text-base font-medium text-white/90">
              <a href="#features" className="transition-transform hover:scale-105 hover:text-white">
                Features
              </a>
              <a href="#pricing" className="transition-transform hover:scale-105 hover:text-white">
                Pricing
              </a>
              <a href="#faq" className="transition-transform hover:scale-105 hover:text-white">
                FAQ
              </a>
            </nav>

            <div className="hidden md:flex items-center gap-3">
              {status !== "signedOut" && status !== "loading" ? (
                <button
                  type="button"
                  onClick={goToApp}
                  className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#16022e] shadow-md transition-all hover:scale-105 active:scale-95 cursor-pointer"
                >
                  Open POS
                </button>
              ) : (
                <>
                  <Link
                    to="/signin"
                    className="px-4 py-2 text-sm font-semibold text-white/90 hover:text-white transition-colors"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/signup"
                    className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#16022e] shadow-md transition-all hover:scale-105 active:scale-95"
                  >
                    Start Free Trial
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              className="md:hidden rounded-full bg-white/15 p-2.5 text-white backdrop-blur-md"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileMenu((v) => !v)}
            >
              {mobileMenu ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>

          {mobileMenu && (
            <div className="md:hidden mx-4 mb-4 rounded-3xl border border-white/20 bg-[#16022e]/95 p-5 backdrop-blur-xl space-y-3 animate-rise">
              <a
                href="#features"
                onClick={() => setMobileMenu(false)}
                className="block py-1.5 text-sm font-medium"
              >
                Features
              </a>
              <a
                href="#pricing"
                onClick={() => setMobileMenu(false)}
                className="block py-1.5 text-sm font-medium"
              >
                Pricing
              </a>
              <a
                href="#faq"
                onClick={() => setMobileMenu(false)}
                className="block py-1.5 text-sm font-medium"
              >
                FAQ
              </a>
              <div className="pt-2 flex flex-col gap-2">
                <Link
                  to="/signin"
                  className="w-full rounded-full border border-white/25 py-2.5 text-center text-sm font-semibold text-white"
                >
                  Sign In
                </Link>
                <Link
                  to="/signup"
                  className="w-full rounded-full bg-white py-2.5 text-center text-sm font-bold text-[#16022e]"
                >
                  Start Free Trial
                </Link>
              </div>
            </div>
          )}
        </header>

        {/* 2. HERO (Giant Stacked Headline + Dual Pills + Floating Parallax Props) */}
        <section className="relative z-10 flex min-h-[calc(100vh-88px)] flex-col items-center justify-center px-4 pt-6 pb-16 text-center">
          {/* Left Floating 3D-style POS Scanner Card */}
          <div
            className="pointer-events-none hidden lg:block absolute left-8 xl:left-16 top-[22%] z-20 animate-float"
            style={{
              transform: `translate3d(${(pointer.x - 50) * 0.25}px, ${(pointer.y - 50) * 0.25}px, 0) rotate(-6deg)`,
            }}
          >
            <div className="w-56 rounded-3xl border border-white/25 bg-[#16022e]/80 p-4 text-left backdrop-blur-xl shadow-2xl">
              <div className="flex items-center justify-between text-xs text-[#d8b4fe] font-semibold">
                <span className="flex items-center gap-1.5">
                  <ScanLine className="size-4" /> LIVE SCAN
                </span>
                <span>EAN-13</span>
              </div>
              <p className="mt-2.5 text-sm font-bold text-white">Filter Coffee 250g</p>
              <p className="text-xs text-purple-200/75 mt-0.5">Added to cart · ₹180.00</p>
            </div>
          </div>

          {/* Right Floating 3D-style Receipt / Loyalty Card */}
          <div
            className="pointer-events-none hidden lg:block absolute right-8 xl:right-16 bottom-[20%] z-20 animate-float"
            style={{
              animationDelay: "1.4s",
              transform: `translate3d(${(pointer.x - 50) * -0.25}px, ${(pointer.y - 50) * -0.22}px, 0) rotate(6deg)`,
            }}
          >
            <div className="w-56 rounded-3xl border border-white/25 bg-white/95 p-4 text-left text-[#16022e] shadow-2xl">
              <div className="flex items-center justify-between text-xs font-bold text-[#6302D1]">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="size-4" /> LOYALTY
                </span>
                <span>+45 PTS</span>
              </div>
              <p className="mt-2 text-sm font-extrabold">Sale #1042 Paid</p>
              <p className="text-xs text-slate-500 mt-0.5">Change returned: ₹320.00</p>
            </div>
          </div>

          {/* Giant Stacked Display Headline */}
          <div className="relative z-30 mx-auto max-w-6xl animate-rise">
            <h1 className="font-black uppercase leading-[0.84] tracking-[-0.04em] select-none">
              <span className="block text-[clamp(56px,13vw,164px)]">
                <span className="text-[#16022e]">MAKE </span>
                <span className="text-[#d8b4fe]">YOUR</span>
              </span>
              <span className="block text-[clamp(56px,13vw,164px)] text-white drop-shadow-[0_6px_28px_rgba(22,2,46,0.35)]">
                SHOP ALIVE
              </span>
            </h1>

            <p className="mx-auto mt-7 max-w-xl text-lg sm:text-xl leading-7 text-white/95 font-medium">
              Built for modern retail shops to run billing, barcode scanning, inventory, and loyalty
              without counter chaos.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                to="/signup"
                className="rounded-full bg-[#16022e] px-8 py-3.5 text-base sm:text-lg font-bold text-white shadow-xl transition-all hover:scale-105 active:scale-95"
              >
                Start Free Trial
              </Link>
              <a
                href="#pricing"
                className="rounded-full border border-white/30 bg-white px-8 py-3.5 text-base sm:text-lg font-bold text-[#16022e] shadow-xl transition-all hover:scale-105 active:scale-95"
              >
                View Pricing
              </a>
            </div>
          </div>
        </section>

        {/* 3. MISSION + CENTER COUNTER SHOWCASE + ANIMATED COUNT-UP STATS */}
        <section
          ref={statsRef}
          className="relative z-10 mx-auto max-w-[1440px] px-6 py-14 md:px-[58px] lg:px-[100px]"
        >
          <div className="grid items-center gap-10 md:grid-cols-[280px_1fr] lg:grid-cols-[310px_1.8fr_250px]">
            {/* Left Mission */}
            <div className="space-y-4">
              <h2 className="text-3xl sm:text-4xl font-extrabold leading-[1.05] text-white">
                Sell in seconds.
                <br />
                <span className="text-[#d8b4fe]">Skip the sweat.</span>
              </h2>
              <p className="text-sm sm:text-base leading-relaxed text-white/90">
                No clunky desktop hardware or bloated menus. Open PettiPOS on any phone, tablet, or
                counter PC and ring up sales in under a minute.
              </p>
              <div className="flex items-center gap-3 pt-2">
                <div className="flex items-center">
                  {["FK", "RM", "SV"].map((init, i) => (
                    <span
                      key={init}
                      className={`grid size-10 place-items-center rounded-full border-2 border-white bg-[#16022e] text-xs font-bold text-[#d8b4fe] ${
                        i > 0 ? "-ml-3" : ""
                      }`}
                    >
                      {init}
                    </span>
                  ))}
                </div>
                <div className="text-xs leading-tight">
                  <p className="font-bold text-white">Hear from shop owners</p>
                  <a href="#reviews" className="text-purple-200 underline hover:text-white">
                    Read merchant reviews
                  </a>
                </div>
              </div>
            </div>

            {/* Center Dashboard / Counter Showcase */}
            <div className="rounded-[32px] border border-white/25 bg-[#16022e]/90 p-5 sm:p-6 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="grid size-9 place-items-center rounded-xl bg-[#6302D1] text-white">
                    <Store className="size-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">PettiPOS Counter OS</p>
                    <p className="text-[11px] text-purple-200/75">
                      Recent Scanned &amp; Instant Checkout
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#d8b4fe]/20 px-3 py-1 text-[11px] font-bold text-[#d8b4fe]">
                  Live Sync
                </span>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-purple-200/70">
                    Recent Scanned #1
                  </p>
                  <p className="mt-1 font-bold text-white">Arabica Coffee 250g</p>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-purple-200/80">₹240 × 2</span>
                    <span className="font-extrabold text-[#d8b4fe]">₹480</span>
                  </div>
                </div>
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                  <p className="text-[11px] uppercase tracking-wider text-purple-200/70">
                    Customer Linked
                  </p>
                  <p className="mt-1 font-bold text-white">Amina · 98765 43210</p>
                  <div className="mt-2 flex items-center justify-between text-xs">
                    <span className="text-emerald-300 font-semibold">+120 pts</span>
                    <span className="text-purple-200/80">Change: ₹320</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Animated Count-Up Metrics */}
            <div className="space-y-4">
              <div>
                <p className="text-5xl sm:text-6xl font-black leading-none text-white tabular-nums">
                  {statRls}%
                </p>
                <p className="mt-1 text-xs sm:text-sm font-semibold text-purple-100/85">
                  Shop Data RLS Isolated
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 border-t border-dashed border-white/30 pt-4">
                <div>
                  <p className="text-2xl font-extrabold text-white tabular-nums">
                    {statSkus.toLocaleString()}+
                  </p>
                  <p className="text-xs text-purple-100/75">Pro SKU Capacity</p>
                </div>
                <div>
                  <p className="text-2xl font-extrabold text-white tabular-nums">
                    &lt;{statSetup}s
                  </p>
                  <p className="text-xs text-purple-100/75">Account Setup</p>
                </div>
                <div>
                  <p className="text-2xl font-extrabold text-white tabular-nums">{statPlans}</p>
                  <p className="text-xs text-purple-100/75">Flexible Plans</p>
                </div>
                <div>
                  <p className="text-2xl font-extrabold text-white tabular-nums">₹0</p>
                  <p className="text-xs text-purple-100/75">To Start Free</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. ROUNDED WHITE RETAIL CATEGORY MARQUEE STRIP */}
        <section className="relative z-10 py-6">
          <div className="relative mx-0 md:mx-8 overflow-hidden rounded-none md:rounded-[28px] border border-zinc-100 bg-white py-8 md:py-10 shadow-sm">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 md:w-28 bg-gradient-to-r from-white to-transparent" />
            <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 md:w-28 bg-gradient-to-l from-white to-transparent" />
            <div className="flex w-max animate-slide-scroll items-center gap-10 hover:[animation-play-state:paused]">
              {[...SHOP_TYPES, ...SHOP_TYPES].map((label, i) => (
                <div
                  key={`${label}-${i}`}
                  className="flex items-center gap-3 px-4 text-slate-800 opacity-85 hover:opacity-100 transition-opacity"
                >
                  <span className="grid size-10 place-items-center rounded-2xl bg-[#f3e8ff] text-[#6302D1]">
                    <Store className="size-5" />
                  </span>
                  <span className="whitespace-nowrap text-base md:text-lg font-extrabold tracking-tight">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. INTERACTIVE FEATURE SHOWCASE + 3-COLUMN VERTICAL MARQUEE */}
        <section
          id="features"
          className="relative z-10 mx-auto max-w-[1440px] px-6 py-16 md:px-[58px] lg:px-[100px]"
        >
          <div className="flex flex-col lg:flex-row lg:items-center gap-12">
            {/* Left Dynamic Showcase */}
            <div className="lg:w-[46%] space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white backdrop-blur-md shadow-sm">
                <activeFeature.icon className="size-3.5 text-[#d8b4fe]" />
                <span>{activeFeature.badge}</span>
              </div>

              <h2
                key={activeFeature.id}
                className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold leading-[1.06] tracking-tight text-white animate-rise"
              >
                {activeFeature.title}
              </h2>

              <p className="text-base sm:text-lg leading-relaxed text-white/90 min-h-[84px]">
                {activeFeature.description}
              </p>

              <div>
                <Link
                  to="/signup"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-base font-extrabold text-[#6302D1] shadow-xl transition-all hover:scale-105 active:scale-95"
                >
                  Create my shop <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>

            {/* Right 3-Column Vertical Marquee (Click any card to switch feature!) */}
            <div className="lg:w-[54%]">
              <div className="marquee-container mask-fade-y grid h-[430px] sm:h-[470px] grid-cols-3 gap-2.5 sm:gap-3.5 overflow-hidden px-1">
                {[
                  { items: col1, cls: "animate-marquee-col-down" },
                  { items: col2, cls: "animate-marquee-col-up" },
                  { items: col3, cls: "animate-marquee-col-down" },
                ].map((col, colIdx) => (
                  <div key={colIdx} className="relative overflow-hidden">
                    <div className={`marquee-track flex flex-col gap-3 ${col.cls}`}>
                      {[...col.items, ...col.items].map((feat, idx) => {
                        const active = feat.id === activeFeature.id;
                        return (
                          <button
                            key={`${feat.id}-${idx}`}
                            type="button"
                            onClick={() => setActiveFeatureId(feat.id)}
                            className={`text-left rounded-[18px] sm:rounded-[24px] p-3.5 sm:p-5 backdrop-blur-md transition-all duration-300 cursor-pointer ${
                              active
                                ? "bg-white/90 text-[#16022e] scale-[1.03] shadow-xl z-20"
                                : "bg-white/15 border border-white/15 text-white hover:bg-white/25"
                            }`}
                          >
                            <feat.icon
                              className={`size-5 mb-2.5 ${active ? "text-[#6302D1]" : "text-[#d8b4fe]"}`}
                            />
                            <p className="text-xs sm:text-sm font-bold leading-snug">
                              {feat.shortTitle}
                            </p>
                            <p
                              className={`mt-1 text-[10px] sm:text-[11px] uppercase tracking-wider font-semibold ${
                                active ? "text-[#6302D1]" : "text-purple-200/75"
                              }`}
                            >
                              {feat.badge}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 6. 3-ROW HORIZONTAL CAPABILITY PILL MARQUEE */}
        <section className="relative z-10 pb-20 pt-4">
          <div className="mask-fade-x flex flex-col gap-3.5 sm:gap-5 overflow-hidden">
            {CAPABILITY_ROWS.map((row, rowIdx) => {
              const anim =
                rowIdx === 0
                  ? "animate-tag-left-slow"
                  : rowIdx === 1
                    ? "animate-tag-right"
                    : "animate-tag-left";
              return (
                <div
                  key={rowIdx}
                  className={`flex w-max items-center gap-3.5 sm:gap-5 ${anim} hover:[animation-play-state:paused]`}
                >
                  {[...row, ...row].map((pill, i) => (
                    <span
                      key={`${pill.label}-${i}`}
                      className={`whitespace-nowrap rounded-[20px] sm:rounded-[30px] border sm:border-2 border-white px-4 py-2 sm:px-6 sm:py-2.5 text-xs sm:text-sm font-bold shadow-[0_2px_10px_rgba(255,255,255,0.28)] transition-transform hover:scale-105 ${
                        pill.solid ? "bg-white text-[#16022e]" : "bg-transparent text-white"
                      }`}
                    >
                      {pill.label}
                    </span>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* ===================================================================
          7. ROUNDED-TOP WHITE SHEET: LIVE PRICING + REVIEWS MARQUEE + FAQ + CTA
      =================================================================== */}
      <div className="relative z-20 -mt-10 rounded-t-[40px] md:rounded-t-[50px] bg-white pt-16 md:pt-24 pb-20">
        {/* LIVE PLANS (Connected to Supabase get_public_plans) */}
        <section id="pricing" className="mx-auto max-w-6xl px-4 sm:px-6 pb-20">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="inline-block rounded-full bg-[#f3e8ff] px-3.5 py-1 text-xs font-extrabold uppercase tracking-widest text-[#6302D1]">
              Plans &amp; Pricing
            </span>
            <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#040404]">
              Simple, transparent plans
            </h2>
            <p className="text-slate-600 text-sm sm:text-base">
              Start free locally on your device, or scale with Pro cloud backup and Business
              loyalty.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3 items-stretch">
            {plansLoading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-[420px] rounded-[28px] border border-slate-200 bg-slate-50 animate-pulse p-7"
                />
              ))
            ) : plansError || !plans?.length ? (
              <div className="md:col-span-3 rounded-[28px] border border-slate-200 bg-slate-50 p-8 text-center">
                <p className="text-base font-semibold text-slate-900">
                  Couldn&apos;t load subscription plans right now
                </p>
                <p className="mt-1 text-sm text-slate-500">
                  Live plans are loaded directly from the backend database. Please try again.
                </p>
                <Button
                  variant="outline"
                  className="mt-4 rounded-full"
                  onClick={() => void refetchPlans()}
                >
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
                      className={`relative rounded-[28px] p-7 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5 ${
                        popular
                          ? "bg-[#16022e] text-white border-2 border-[#6302D1] shadow-2xl shadow-[#6302D1]/20"
                          : "bg-[#f8f7fa] text-slate-900 border border-slate-200/80 shadow-xs hover:shadow-lg"
                      }`}
                    >
                      {popular && (
                        <span className="absolute -top-3.5 right-6 rounded-full bg-[#d8b4fe] px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#16022e]">
                          Most Popular
                        </span>
                      )}
                      <div>
                        <h3
                          className={`text-xl font-extrabold ${popular ? "text-white" : "text-slate-900"}`}
                        >
                          {plan.name}
                        </h3>
                        <p
                          className={`mt-1 text-xs ${popular ? "text-purple-200/80" : "text-slate-500"}`}
                        >
                          {plan.description}
                        </p>
                        <div className="mt-5 flex items-baseline gap-1">
                          <span className="text-4xl font-black tabular-nums">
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
        </section>

        {/* TESTIMONIALS HORIZONTAL MARQUEE */}
        <section id="reviews" className="py-10 overflow-hidden">
          <div className="mx-auto max-w-4xl px-4 text-center mb-12">
            <h2 className="text-4xl sm:text-5xl md:text-[64px] font-normal leading-[1.05] tracking-tight text-[#040404]">
              It&apos;s not about saving time.
            </h2>
            <p className="mt-3 text-base sm:text-lg text-zinc-600">
              It&apos;s about running a calm, fast, trustworthy counter every single day.
            </p>
          </div>

          <div className="mask-fade-x overflow-hidden py-2">
            <div className="flex w-max animate-tag-left gap-5 px-4 hover:[animation-play-state:paused]">
              {[...REVIEWS, ...REVIEWS].map((rev, i) => (
                <article
                  key={`${rev.author}-${i}`}
                  className="w-[300px] sm:w-[340px] shrink-0 rounded-[28px] border border-[#e7e5e0] bg-[#f8f7f5] p-6 shadow-xs transition-all duration-300 hover:-translate-y-1 hover:shadow-md flex flex-col justify-between"
                >
                  <div>
                    <p className="text-sm text-zinc-700 leading-[1.6] min-h-[82px]">
                      &ldquo;{rev.quote}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveReview(rev)}
                      className="mt-3 text-xs font-semibold underline text-zinc-700 hover:text-[#6302D1] cursor-pointer"
                    >
                      Read full review
                    </button>
                  </div>
                  <div className="mt-5 pt-4 border-t border-[#e7e5e0] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">{rev.author}</p>
                      <p className="text-xs text-zinc-500 truncate">{rev.shop}</p>
                    </div>
                    <span className="shrink-0 rounded-[4px] bg-[#00c07f] px-2 py-0.5 text-[10px] font-bold tracking-widest text-white">
                      ★★★★★
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* STICKY LEFT / ACCORDION RIGHT FAQ */}
        <section id="faq" className="mx-auto max-w-[1200px] px-4 sm:px-6 pt-20">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.15fr] items-start">
            <div className="lg:sticky lg:top-28 space-y-3">
              <h2 className="text-4xl sm:text-6xl xl:text-[72px] leading-[0.95] tracking-tight">
                <span className="block font-semibold text-[#111827]">Frequently asked</span>
                <span className="block font-medium text-[#6302D1]">questions</span>
              </h2>
              <p className="text-sm sm:text-base text-[#6b7280] max-w-sm">
                Everything you need to know about plans, barcode hardware, offline storage, and data
                security.
              </p>
            </div>

            <div className="space-y-3.5">
              {FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <article
                    key={item.q}
                    className={`rounded-2xl p-5 sm:p-6 transition-all duration-300 ${
                      open
                        ? "border border-[#d8b4fe] bg-[#faf5ff] shadow-[0_4px_20px_-4px_rgba(99,2,209,0.12)]"
                        : "bg-[#f8f7fa] border border-transparent shadow-xs"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left font-bold text-slate-900 cursor-pointer"
                    >
                      <span className="text-base">{item.q}</span>
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#6302D1] text-white">
                        {open ? <Minus className="size-4" /> : <Plus className="size-4" />}
                      </span>
                    </button>
                    {open && (
                      <p className="mt-3 text-sm text-slate-600 leading-relaxed animate-rise">
                        {item.a}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* BOTTOM GIANT CTA */}
        <section className="mx-auto max-w-4xl px-4 pt-24 text-center space-y-6">
          <h2 className="text-4xl sm:text-6xl lg:text-[76px] font-semibold leading-[0.96] tracking-tight text-[#040404]">
            Ready to run your next sale?
          </h2>
          <p className="text-base sm:text-lg text-zinc-600 max-w-lg mx-auto">
            Launch your PettiPOS counter in under a minute — free to start, built to grow.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <Link
              to="/signup"
              className="rounded-full bg-[#16022e] px-8 py-3.5 text-base sm:text-lg font-bold text-white shadow-lg transition-all hover:scale-105 active:scale-95"
            >
              Start Free Trial
            </Link>
            <Link
              to="/signin"
              className="rounded-full bg-[#6302D1] px-8 py-3.5 text-base sm:text-lg font-bold text-white shadow-lg transition-all hover:scale-105 active:scale-95"
            >
              Sign In
            </Link>
          </div>
        </section>
      </div>

      {/* ===================================================================
          8. BLACK FOOTER + OVERSIZED EDGE-TO-EDGE PETTIPOS WORDMARK
      =================================================================== */}
      <footer className="bg-black text-white border-t border-white/10 pt-14 overflow-hidden">
        <div className="mx-auto max-w-[1440px] px-6 md:px-12 grid gap-10 lg:grid-cols-12 pb-12">
          <div className="lg:col-span-4 space-y-4">
            <Logo theme="dark" markSize={32} textSize="text-xl" />
            <p className="text-sm text-[#7c839b] max-w-xs leading-relaxed">
              Modern point of sale for retail shops — fast counter checkout, barcode scanning,
              inventory, customer balances, and loyalty.
            </p>
            <a
              href="mailto:support@pettipos.app"
              className="inline-block text-sm text-[#d8b4fe] hover:underline"
            >
              support@pettipos.app
            </a>
          </div>

          <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-8 text-sm">
            <div className="space-y-3">
              <p className="font-bold text-white">Product</p>
              <ul className="space-y-2 text-[#7c839b]">
                <li>
                  <a href="#features" className="hover:text-white">
                    Features
                  </a>
                </li>
                <li>
                  <a href="#pricing" className="hover:text-white">
                    Pricing
                  </a>
                </li>
                <li>
                  <a href="#faq" className="hover:text-white">
                    FAQ
                  </a>
                </li>
              </ul>
            </div>
            <div className="space-y-3">
              <p className="font-bold text-white">Capabilities</p>
              <ul className="space-y-2 text-[#7c839b]">
                <li>Barcode Camera Scan</li>
                <li>Two-Way Balances</li>
                <li>Business Loyalty</li>
              </ul>
            </div>
            <div className="space-y-3">
              <p className="font-bold text-white">Account</p>
              <ul className="space-y-2 text-[#7c839b]">
                <li>
                  <Link to="/signup" className="hover:text-white">
                    Create Shop
                  </Link>
                </li>
                <li>
                  <Link to="/signin" className="hover:text-white">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/install" className="hover:text-white">
                    Install App
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-[1440px] px-6 md:px-12 border-t border-white/10 py-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#7c839b]">
          <p>© {new Date().getFullYear()} PettiPOS. All rights reserved.</p>
          <p>Isolated multi-tenant POS backed by PostgreSQL RLS</p>
        </div>

        {/* Oversized Wordmark */}
        <div className="select-none text-center overflow-hidden pt-2">
          <p className="text-[clamp(64px,19vw,280px)] font-black leading-[0.82] tracking-[-0.05em] bg-gradient-to-b from-white via-[#d8b4fe]/70 to-[#6302D1]/20 bg-clip-text text-transparent">
            PETTIPOS
          </p>
        </div>
      </footer>

      {/* Review Modal */}
      {activeReview && (
        <div
          className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => setActiveReview(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-white p-7 text-slate-900 shadow-2xl animate-rise"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="inline-block rounded-[4px] bg-[#00c07f] px-2 py-0.5 text-[10px] font-bold tracking-widest text-white">
                  ★★★★★
                </span>
                <h3 className="mt-2 text-lg font-extrabold">{activeReview.author}</h3>
                <p className="text-xs text-slate-500">
                  {activeReview.shop} · {activeReview.date}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close review"
                onClick={() => setActiveReview(null)}
                className="rounded-full bg-slate-100 p-2 text-slate-600 hover:bg-slate-200 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-slate-700">
              &ldquo;{activeReview.fullQuote}&rdquo;
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

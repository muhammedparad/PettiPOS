import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Menu,
  Minus,
  Package,
  Plus,
  QrCode,
  Receipt,
  ScanLine,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  TrendingUp,
  Users,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AnimatedLogoMark, Logo } from "@/components/sello/Logo";
import { markLaunchIntroPlayed } from "@/components/sello/LaunchIntro";
import { useAccountContext, usePublicPlans, useSession } from "@/lib/hooks/queries";
import type { Plan } from "@/lib/domain/types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PettiPOS — Sell. Smile. Repeat." },
      {
        name: "description",
        content:
          "PettiPOS helps retail shops run billing, barcode scanning, inventory, customer balances, loyalty, and receipts from any device.",
      },
      { property: "og:title", content: "PettiPOS — Sell. Smile. Repeat." },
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

const revealUp = {
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.18 },
  transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
};

function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true || nav.standalone === true
  );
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

  const [isPwa] = useState(() => isStandalonePwa());
  const [mobileMenu, setMobileMenu] = useState(false);
  const [activeFeatureId, setActiveFeatureId] = useState(FEATURE_ITEMS[0]!.id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [activeReview, setActiveReview] = useState<Review | null>(null);
  const [showSplash, setShowSplash] = useState(() => !isStandalonePwa());
  const [pointer, setPointer] = useState({ x: 50, y: 50 });

  useEffect(() => {
    if (!isPwa || status === "loading") return;
    if (status === "signedOut") {
      void navigate({ to: "/signin", replace: true });
      return;
    }
    if (ctx?.profile.isSuperAdmin && !ctx.membership) {
      void navigate({ to: "/admin", replace: true });
    } else if (ctx?.profile.approvalStatus === "pending" && !ctx.profile.isSuperAdmin) {
      void navigate({ to: "/pending", replace: true });
    } else if (status === "needsShop" || (ctx && !ctx.membership)) {
      void navigate({ to: "/setup", replace: true });
    } else if (status === "ready") {
      void navigate({ to: "/dashboard", replace: true });
    }
  }, [isPwa, status, ctx, navigate]);

  useEffect(() => {
    if (isPwa) return;
    const hideTimer = setTimeout(() => {
      setShowSplash(false);
      markLaunchIntroPlayed();
    }, 2400);
    return () => clearTimeout(hideTimer);
  }, [isPwa]);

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

  if (isPwa) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#16022e] text-white">
        <AnimatedLogoMark size={64} />
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen overflow-x-clip bg-[#6302D1] text-slate-900 flex flex-col selection:bg-[#d8b4fe]/40 selection:text-[#16022e]">
        {/* Splash Overlay */}
        <AnimatePresence>
          {showSplash && (
            <motion.div
              initial={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className="fixed inset-0 z-[2000] flex flex-col items-center justify-center bg-[#16022e] text-white"
            >
              <motion.div
                initial={{ scale: 0.92, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 220, damping: 22 }}
                className="flex flex-col items-center gap-4"
              >
                <AnimatedLogoMark size={76} />
                <div className="text-center">
                  <p className="text-2xl font-extrabold tracking-tight text-white">PettiPOS</p>
                  <p className="text-xs font-medium tracking-widest uppercase text-[#d8b4fe]/80 mt-1">
                    Sell. Smile. Repeat.
                  </p>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ===================================================================
            TOP CANVAS: HEADER + HERO (FLOATING UI) + MARQUEES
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
          {/* Interactive Contour SVG Waves */}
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
            <div className="mx-auto flex max-w-[1440px] items-center justify-between px-5 py-4 md:px-[58px] lg:px-[100px] md:py-[24px]">
              <Link to="/" className="flex items-center gap-2 transition-transform hover:scale-105">
                <Logo theme="dark" markSize={32} textSize="text-xl tracking-tight" />
              </Link>

              <nav className="hidden md:flex items-center gap-8 text-base font-medium text-white/90">
                <a
                  href="#features"
                  className="transition-transform hover:scale-105 hover:text-white"
                >
                  Features
                </a>
                <a
                  href="#pricing"
                  className="transition-transform hover:scale-105 hover:text-white"
                >
                  Pricing
                </a>
                <a href="#faq" className="transition-transform hover:scale-105 hover:text-white">
                  FAQ
                </a>
              </nav>

              <div className="hidden md:flex items-center gap-3">
                {status !== "signedOut" && status !== "loading" ? (
                  <motion.button
                    whileHover={{ scale: 1.04 }}
                    whileTap={{ scale: 0.96 }}
                    type="button"
                    onClick={goToApp}
                    className="rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#16022e] shadow-md cursor-pointer"
                  >
                    Open POS
                  </motion.button>
                ) : (
                  <>
                    <Link
                      to="/signin"
                      className="px-4 py-2 text-sm font-semibold text-white/90 hover:text-white transition-colors"
                    >
                      Sign In
                    </Link>
                    <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
                      <Link
                        to="/signup"
                        className="inline-block rounded-full bg-white px-6 py-2.5 text-sm font-bold text-[#16022e] shadow-md"
                      >
                        Start Free
                      </Link>
                    </motion.div>
                  </>
                )}
              </div>

              <button
                type="button"
                className="md:hidden rounded-full bg-white/15 p-2.5 text-white backdrop-blur-md border border-white/20"
                aria-label="Toggle navigation menu"
                onClick={() => setMobileMenu((v) => !v)}
              >
                {mobileMenu ? <X className="size-5" /> : <Menu className="size-5" />}
              </button>
            </div>

            <AnimatePresence>
              {mobileMenu && (
                <motion.div
                  initial={{ opacity: 0, y: -12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.22 }}
                  className="md:hidden mx-4 mb-4 rounded-3xl border border-white/20 bg-[#16022e]/95 p-5 backdrop-blur-xl space-y-3"
                >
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
                      Start Free
                    </Link>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </header>

          {/* 2. HERO (Minimal Tagline + Dual Pills + Floating New Sale Card + 3 Feature Icons) */}
          <section className="relative z-10 flex flex-col items-center justify-center px-4 pt-6 pb-14 text-center">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
              className="relative z-30 mx-auto max-w-4xl"
            >
              <h1 className="font-black uppercase leading-[0.88] tracking-[-0.04em] select-none">
                <span className="block text-[clamp(44px,11vw,124px)]">
                  <span className="text-[#16022e]">SELL. </span>
                  <span className="text-[#d8b4fe]">SMILE.</span>
                </span>
                <span className="block text-[clamp(44px,11vw,124px)] text-white drop-shadow-[0_6px_28px_rgba(22,2,46,0.3)]">
                  REPEAT.
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-md text-sm sm:text-lg leading-relaxed text-white/90 font-medium">
                Fast billing, barcode scanning, and loyalty for modern retail shops.
              </p>

              <div className="mt-7 flex items-center justify-center gap-3.5">
                <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
                  <Link
                    to="/signup"
                    className="inline-block rounded-full bg-[#16022e] px-7 py-3 text-sm sm:text-base font-bold text-white shadow-xl"
                  >
                    Start Free
                  </Link>
                </motion.div>
                <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
                  <a
                    href="#pricing"
                    className="inline-block rounded-full bg-white px-7 py-3 text-sm sm:text-base font-bold text-[#16022e] shadow-xl"
                  >
                    View Pricing
                  </a>
                </motion.div>
              </div>
            </motion.div>

            {/* Floating Tilted "New Sale" POS UI Card (Mobile + Desktop) */}
            <motion.div
              initial={{ opacity: 0, y: 40, rotate: -4 }}
              animate={{ opacity: 1, y: 0, rotate: -2 }}
              transition={{ type: "spring", stiffness: 120, damping: 16, delay: 0.18 }}
              className="relative z-20 mt-12 w-full max-w-[330px] sm:max-w-[360px]"
            >
              {/* Playful corner sparkle ticks */}
              <div className="pointer-events-none absolute -top-6 -right-3 flex gap-1 text-white/90">
                <span className="h-3.5 w-0.5 rotate-[-20deg] rounded-full bg-white" />
                <span className="h-4 w-0.5 rotate-[12deg] rounded-full bg-white" />
                <span className="h-3 w-0.5 rotate-[38deg] rounded-full bg-white" />
              </div>

              {/* Layered shadow card behind */}
              <div className="absolute inset-0 translate-y-3 translate-x-2 rotate-[4deg] rounded-[28px] bg-[#16022e]/25 backdrop-blur-sm" />

              {/* Main Floating New Sale Card */}
              <motion.div
                animate={{ y: [0, -7, 0] }}
                transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                className="relative rounded-[28px] bg-white p-5 text-left text-[#16022e] shadow-2xl"
              >
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <ShoppingCart className="size-4 text-[#6302D1]" />
                    <span>New Sale</span>
                  </div>
                  <ScanLine className="size-4 text-[#6302D1]" />
                </div>

                <div className="mt-3.5 space-y-2.5">
                  <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5">
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-slate-900">
                        Filter Coffee 250g
                      </p>
                      <p className="text-[11px] text-slate-500">×1</p>
                    </div>
                    <span className="text-xs sm:text-sm font-bold tabular-nums">₹180.00</span>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5">
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-slate-900">Milk 1 L</p>
                      <p className="text-[11px] text-slate-500">×2</p>
                    </div>
                    <span className="text-xs sm:text-sm font-bold tabular-nums">₹110.00</span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between pt-2">
                  <span className="text-sm font-bold text-slate-700">Total</span>
                  <span className="text-lg font-black tabular-nums text-[#16022e]">₹290.00</span>
                </div>

                <Link
                  to="/signup"
                  className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6302D1] py-3 text-xs sm:text-sm font-bold text-white shadow-md shadow-[#6302D1]/30 transition-colors hover:bg-[#5102ad]"
                >
                  <CheckCircle2 className="size-4" />
                  <span>Complete Sale</span>
                </Link>
              </motion.div>
            </motion.div>

            {/* Bottom 3-Icon Quick Capabilities Strip */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.35 }}
              className="mt-10 grid grid-cols-3 items-center gap-4 sm:gap-10 max-w-md w-full"
            >
              {[
                { icon: Zap, label: "Billing" },
                { icon: Package, label: "Inventory" },
                { icon: Users, label: "Loyalty" },
              ].map((item, idx) => (
                <div
                  key={item.label}
                  className={`flex flex-col items-center gap-2 ${
                    idx > 0 ? "border-l border-white/20" : ""
                  }`}
                >
                  <span className="grid size-10 place-items-center rounded-xl bg-white/15 backdrop-blur-md text-white">
                    <item.icon className="size-4" />
                  </span>
                  <span className="text-xs font-semibold text-white/90">{item.label}</span>
                </div>
              ))}
            </motion.div>
          </section>

          {/* 3. ROUNDED WHITE RETAIL CATEGORY MARQUEE STRIP */}
          <motion.section {...revealUp} className="relative z-10 py-6">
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
          </motion.section>

          {/* 4. INTERACTIVE FEATURE SHOWCASE + 3-COLUMN VERTICAL MARQUEE */}
          <motion.section
            {...revealUp}
            id="features"
            className="relative z-10 mx-auto max-w-[1440px] px-6 py-16 md:px-[58px] lg:px-[100px]"
          >
            <div className="flex flex-col lg:flex-row lg:items-center gap-12">
              {/* Left Dynamic Showcase with AnimatePresence */}
              <div className="lg:w-[46%] space-y-6">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeFeature.id}
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -12 }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                    className="space-y-5"
                  >
                    <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white backdrop-blur-md shadow-sm">
                      <activeFeature.icon className="size-3.5 text-[#d8b4fe]" />
                      <span>{activeFeature.badge}</span>
                    </div>

                    <h2 className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold leading-[1.06] tracking-tight text-white">
                      {activeFeature.title}
                    </h2>

                    <p className="text-base sm:text-lg leading-relaxed text-white/90 min-h-[84px]">
                      {activeFeature.description}
                    </p>
                  </motion.div>
                </AnimatePresence>

                <motion.div
                  whileHover={{ scale: 1.04 }}
                  whileTap={{ scale: 0.96 }}
                  className="inline-block"
                >
                  <Link
                    to="/signup"
                    className="inline-flex items-center gap-2 rounded-full bg-white px-8 py-3.5 text-base font-extrabold text-[#6302D1] shadow-xl"
                  >
                    Create my shop <ArrowRight className="size-4" />
                  </Link>
                </motion.div>
              </div>

              {/* Right 3-Column Vertical Marquee */}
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
          </motion.section>
        </div>

        {/* ===================================================================
            ROUNDED-TOP WHITE SHEET: LIVE PRICING + REVIEWS + FAQ + CTA
        =================================================================== */}
        <div className="relative z-20 -mt-8 rounded-t-[40px] md:rounded-t-[50px] bg-white pt-16 md:pt-24 pb-20">
          {/* LIVE PLANS (With Skeleton Loading States) */}
          <section id="pricing" className="mx-auto max-w-6xl px-4 sm:px-6 pb-20">
            <motion.div {...revealUp} className="text-center max-w-2xl mx-auto space-y-3">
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
            </motion.div>

            <div className="mt-12 grid gap-6 md:grid-cols-3 items-stretch">
              {plansLoading ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="rounded-[28px] border border-slate-200/80 bg-[#f8f7fa] p-7 flex flex-col justify-between space-y-6"
                  >
                    <div className="space-y-3">
                      <Skeleton className="h-6 w-28" />
                      <Skeleton className="h-4 w-48" />
                      <Skeleton className="h-10 w-32 mt-4" />
                      <div className="space-y-2.5 pt-4">
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-4 w-5/6" />
                        <Skeleton className="h-4 w-4/5" />
                        <Skeleton className="h-4 w-3/4" />
                      </div>
                    </div>
                    <Skeleton className="h-11 w-full rounded-full" />
                  </div>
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
                  .map((plan: Plan, idx: number) => {
                    const popular = plan.slug === "pro";
                    return (
                      <motion.div
                        key={plan.id}
                        initial={{ opacity: 0, y: 28 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{ duration: 0.5, delay: idx * 0.08, ease: [0.22, 1, 0.36, 1] }}
                        whileHover={{ y: -6 }}
                        className={`relative rounded-[28px] p-7 flex flex-col justify-between transition-shadow duration-300 ${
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
                      </motion.div>
                    );
                  })
              )}
            </div>
          </section>

          {/* TESTIMONIALS HORIZONTAL MARQUEE */}
          <motion.section {...revealUp} id="reviews" className="py-10 overflow-hidden">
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
          </motion.section>

          {/* STICKY LEFT / ACCORDION RIGHT FAQ */}
          <motion.section
            {...revealUp}
            id="faq"
            className="mx-auto max-w-[1200px] px-4 sm:px-6 pt-20"
          >
            <div className="grid gap-10 lg:grid-cols-[1fr_1.15fr] items-start">
              <div className="lg:sticky lg:top-28 space-y-3">
                <h2 className="text-4xl sm:text-6xl xl:text-[72px] leading-[0.95] tracking-tight">
                  <span className="block font-semibold text-[#111827]">Frequently asked</span>
                  <span className="block font-medium text-[#6302D1]">questions</span>
                </h2>
                <p className="text-sm sm:text-base text-[#6b7280] max-w-sm">
                  Everything you need to know about plans, barcode hardware, offline storage, and
                  data security.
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
                      <AnimatePresence initial={false}>
                        {open && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.25, ease: "easeInOut" }}
                            className="overflow-hidden"
                          >
                            <p className="mt-3 text-sm text-slate-600 leading-relaxed">{item.a}</p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </article>
                  );
                })}
              </div>
            </div>
          </motion.section>

          {/* BOTTOM GIANT CTA */}
          <motion.section
            {...revealUp}
            className="mx-auto max-w-4xl px-4 pt-24 text-center space-y-6"
          >
            <h2 className="text-4xl sm:text-6xl lg:text-[76px] font-semibold leading-[0.96] tracking-tight text-[#040404]">
              Ready to run your next sale?
            </h2>
            <p className="text-base sm:text-lg text-zinc-600 max-w-lg mx-auto">
              Launch your PettiPOS counter in under a minute — free to start, built to grow.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
                <Link
                  to="/signup"
                  className="inline-block rounded-full bg-[#16022e] px-8 py-3.5 text-base sm:text-lg font-bold text-white shadow-lg"
                >
                  Start Free Trial
                </Link>
              </motion.div>
              <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
                <Link
                  to="/signin"
                  className="inline-block rounded-full bg-[#6302D1] px-8 py-3.5 text-base sm:text-lg font-bold text-white shadow-lg"
                >
                  Sign In
                </Link>
              </motion.div>
            </div>
          </motion.section>
        </div>

        {/* ===================================================================
            BLACK FOOTER + OVERSIZED EDGE-TO-EDGE PETTIPOS WORDMARK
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

        {/* Review Modal with AnimatePresence */}
        <AnimatePresence>
          {activeReview && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[2100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
              onClick={() => setActiveReview(null)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 12 }}
                transition={{ type: "spring", stiffness: 260, damping: 24 }}
                className="w-full max-w-lg rounded-3xl bg-white p-7 text-slate-900 shadow-2xl"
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
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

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
  Receipt,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
  X,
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
          "PettiPOS helps small businesses manage daily sales, products, customers, and shop operations without unnecessary complexity.",
      },
      { property: "og:title", content: "PettiPOS — Your shop. Your sales. Simplified." },
      {
        property: "og:description",
        content: "Fast billing, inventory, customers, and digital receipts for small retail shops.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const FEATURES = [
  {
    icon: ScanLine,
    title: "Fast billing & checkout",
    description: "Tap products, scan barcodes, apply discounts, and complete sales in seconds.",
  },
  {
    icon: Package,
    title: "Product & inventory management",
    description:
      "Organize categories, variants, and optional stock tracking with automatic updates.",
  },
  {
    icon: Receipt,
    title: "Sales history & refunds",
    description: "Look up any past bill, inspect line items, and process clean, audited refunds.",
  },
  {
    icon: Users,
    title: "Customer management",
    description: "Keep customer profiles, purchase history, and outstanding balances in one place.",
  },
  {
    icon: CreditCard,
    title: "Payment recording",
    description:
      "Accept cash, UPI, card, or store credit and record partial payments effortlessly.",
  },
  {
    icon: BarChart3,
    title: "Digital receipts & insights",
    description: "Share instant digital receipt links via QR and review daily sales summaries.",
  },
];

const SHOWCASE_TABS = [
  {
    id: "sell",
    label: "Sell Counter",
    icon: ScanLine,
    headline: "Built for fast counter checkout",
    points: [
      "Quick product grid with instant search & barcode scan",
      "Slide-out cart with quantity controls & discount support",
      "Cash, UPI, Card, and Credit payment recording",
    ],
  },
  {
    id: "products",
    label: "Products",
    icon: Package,
    headline: "Clean catalog & stock control",
    points: [
      "Categories, variants, and barcode support",
      "Optional per-product stock tracking",
      "Bulk CSV import and export",
    ],
  },
  {
    id: "sales",
    label: "Sales History",
    icon: Receipt,
    headline: "Every bill searchable & auditable",
    points: [
      "Filter by date, payment status, or customer",
      "One-tap digital receipt sharing & 80mm thermal print",
      "Controlled refunds with optional restock",
    ],
  },
  {
    id: "customers",
    label: "Customers",
    icon: Users,
    headline: "Know your regular buyers",
    points: [
      "Track total spent, visit count, and credit balances",
      "Record repayments directly against customer accounts",
      "Attach customers to any sale in one tap",
    ],
  },
] as const;

const FAQS = [
  {
    q: "How do I get started with PettiPOS?",
    a: "Choose a plan, create your account, and wait for Super Admin verification. Once approved, a quick 3-step setup configures your shop and currency so you can start selling right away.",
  },
  {
    q: "What types of shops does PettiPOS support?",
    a: "PettiPOS is built for small retail shops including grocery, clothing, electronics, pharmacy, stationery, footwear, and general retail counters.",
  },
  {
    q: "Can I install PettiPOS as an app on my phone or PC?",
    a: "Yes. After shop setup, you can install PettiPOS directly as a Progressive Web App (PWA) on Android, iOS, or desktop, or continue using it in your browser.",
  },
  {
    q: "How do pricing and trials work?",
    a: "Plans are managed transparently. Free plans let you start immediately with core limits, while paid plans include their configured trial period before billing is required.",
  },
  {
    q: "Is my shop data safe if my plan expires or I cancel?",
    a: "Yes. Your products, sales history, and customer records are safely preserved and isolated per shop with Postgres Row-Level Security.",
  },
];

function formatPrice(plan: Plan) {
  if (plan.billingCycle === "free" || plan.priceAmount === 0) return "Free";
  const sym = plan.currency === "INR" ? "₹" : plan.currency === "USD" ? "$" : `${plan.currency} `;
  return `${sym}${plan.priceAmount}`;
}

function Index() {
  const { status } = useSession();
  const signedIn = status !== "signedOut" && status !== "loading";
  const { data: ctx } = useAccountContext(signedIn);
  const {
    data: plans,
    isLoading: plansLoading,
    isError: plansError,
    refetch: refetchPlans,
  } = usePublicPlans();
  const navigate = useNavigate();

  const [mobileMenu, setMobileMenu] = useState(false);
  const [activeTab, setActiveTab] = useState<(typeof SHOWCASE_TABS)[number]["id"]>("sell");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Returning / authorized users never see the marketing page:
  // App Launch -> Session Validation -> Access Validation -> Logo Intro -> POS
  useEffect(() => {
    if (!signedIn || !ctx) return undefined;
    const ap = ctx.profile.approvalStatus;
    if (ctx.profile.isSuperAdmin && !ctx.membership) {
      navigate({ to: "/admin" });
      return undefined;
    }
    if (ap === "pending" && !ctx.profile.isSuperAdmin) {
      navigate({ to: "/pending" });
      return undefined;
    } else if (ap === "rejected" || ap === "suspended") {
      navigate({ to: "/account-status" });
      return undefined;
    } else if (!ctx.membership) {
      navigate({ to: "/setup" });
      return undefined;
    } else if (
      ctx.subscription &&
      ["expired", "suspended", "cancelled"].includes(ctx.subscription.status)
    ) {
      navigate({ to: "/account-status" });
      return undefined;
    } else {
      const t = setTimeout(() => {
        markLaunchIntroPlayed();
        navigate({ to: "/sell" });
      }, 4400);
      return () => clearTimeout(t);
    }
  }, [signedIn, ctx, navigate]);

  // Persistent Logo Intro for authenticated users on entry
  if (signedIn) {
    return (
      <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[#16022e] text-white select-none">
        <AnimatedLogoMark size={96} />
        <div
          className="mt-6 flex items-baseline tracking-tight"
          style={{
            opacity: 0,
            animation: "rise 850ms cubic-bezier(0.22, 1, 0.36, 1) 1950ms forwards",
          }}
        >
          <span className="text-3xl font-extrabold tracking-tight text-white">
            Petti<span className="text-[#d8b4fe]">POS</span>
          </span>
        </div>
      </div>
    );
  }

  const currentTab = SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0];

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* ===================================================================
          1. NAVIGATION
      =================================================================== */}
      <header className="sticky top-0 z-40 border-b border-purple-950/15 bg-[#16022e]/95 text-white backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center">
            <Logo theme="dark" markSize={34} textSize="text-lg" />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-purple-100/80">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </a>
            <a href="#about" className="hover:text-white transition-colors">
              About
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <Button
              asChild
              variant="ghost"
              className="text-purple-100 hover:text-white hover:bg-white/10"
            >
              <Link to="/signin">Sign In</Link>
            </Button>
            <Button
              asChild
              className="rounded-full bg-[#d8b4fe] hover:bg-[#e9d5ff] text-[#16022e] font-semibold px-5"
            >
              <Link to="/signup">Start Free</Link>
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenu((v) => !v)}
            aria-label="Toggle menu"
            className="md:hidden p-2 rounded-lg text-purple-100 hover:bg-white/10"
          >
            {mobileMenu ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>

        {mobileMenu && (
          <div className="md:hidden border-t border-purple-800/60 bg-[#16022e] px-4 py-4 space-y-3 text-sm">
            <a
              href="#features"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-purple-100"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-purple-100"
            >
              How It Works
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-purple-100"
            >
              Pricing
            </a>
            <a
              href="#about"
              onClick={() => setMobileMenu(false)}
              className="block py-1.5 text-purple-100"
            >
              About
            </a>
            <div className="pt-2 flex gap-2">
              <Button
                asChild
                variant="outline"
                className="flex-1 border-purple-700 bg-transparent text-white"
              >
                <Link to="/signin">Sign In</Link>
              </Button>
              <Button asChild className="flex-1 bg-[#d8b4fe] text-[#16022e] font-semibold">
                <Link to="/signup">Start Free</Link>
              </Button>
            </div>
          </div>
        )}
      </header>

      {/* ===================================================================
          2. HERO SECTION
      =================================================================== */}
      <section className="relative overflow-hidden bg-gradient-to-b from-[#16022e] via-[#26044f] to-[#43078a] text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-purple-950/70 border border-purple-400/30 px-3.5 py-1 text-xs font-semibold text-[#e9d5ff]">
              <Store className="size-3.5" />
              <span>Built for modern small retail shops</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight leading-[1.08]">
              Your shop. Your sales. <span className="text-[#d8b4fe]">Simplified.</span>
            </h1>

            <p className="text-base sm:text-lg text-purple-100/80 leading-relaxed max-w-xl">
              PettiPOS helps small businesses manage daily sales, products, customers, and shop
              operations without unnecessary complexity.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button
                asChild
                size="xl"
                className="rounded-full bg-[#d8b4fe] hover:bg-[#e9d5ff] text-[#16022e] font-bold px-8"
              >
                <Link to="/signup">
                  Start Free
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button
                asChild
                size="xl"
                variant="outline"
                className="rounded-full border-purple-400/60 bg-transparent text-white hover:bg-white/10 px-7"
              >
                <a href="#features">Explore Features</a>
              </Button>
            </div>
          </div>

          {/* Live POS Architecture Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-purple-400/25 bg-[#1b033b]/90 p-5 sm:p-6 shadow-2xl">
              <div className="flex items-center justify-between border-b border-purple-800/60 pb-3.5 mb-4">
                <Logo theme="dark" markSize={26} textSize="text-sm" />
                <span className="text-xs font-medium text-[#d8b4fe] bg-purple-950 px-2.5 py-1 rounded-full">
                  Counter Ready
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { name: "Cotton T-Shirt", price: "₹499" },
                  { name: "Running Shoes", price: "₹1,499" },
                  { name: "Denim Jacket", price: "₹1,899" },
                  { name: "Canvas Cap", price: "₹299" },
                  { name: "Leather Belt", price: "₹650" },
                  { name: "Socks Pack", price: "₹199" },
                ].map((item) => (
                  <div
                    key={item.name}
                    className="rounded-xl bg-[#2e0461] border border-purple-700/40 p-3"
                  >
                    <p className="text-xs font-medium text-purple-100 truncate">{item.name}</p>
                    <p className="mt-1 text-sm font-bold text-[#d8b4fe] tabular">{item.price}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl bg-[#d8b4fe] px-4 py-3 text-[#16022e]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider opacity-75">
                    Current Bill
                  </p>
                  <p className="text-base font-extrabold tabular">3 items · ₹2,197</p>
                </div>
                <span className="rounded-full bg-[#16022e] text-[#d8b4fe] px-3.5 py-1.5 text-xs font-bold">
                  Charge →
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          3. FEATURES
      =================================================================== */}
      <section id="features" className="py-20 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-widest text-[#6302D1]">
              Capabilities
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
              Everything your shop counter needs
            </h2>
            <p className="mt-3 text-slate-600">
              Practical, fast tools designed for daily retail operations — zero clutter.
            </p>
          </div>

          <div className="mt-12 grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
                >
                  <div className="grid size-11 place-items-center rounded-xl bg-purple-100 text-[#6302D1]">
                    <Icon className="size-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-slate-900">{f.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================
          4. HOW IT WORKS
      =================================================================== */}
      <section id="how-it-works" className="py-20 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-bold uppercase tracking-widest text-[#6302D1]">
              How It Works
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
              From signup to your first sale in minutes
            </h2>
          </div>

          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {[
              {
                step: "01",
                title: "Create your shop",
                desc: "Register, get verified, and set your shop name, currency, and preferences.",
              },
              {
                step: "02",
                title: "Add your products",
                desc: "Add items manually or import via CSV with optional stock and barcode tracking.",
              },
              {
                step: "03",
                title: "Start selling & tracking",
                desc: "Bill customers in seconds, share digital receipts, and monitor daily insights.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-purple-100 bg-purple-50/40 p-6"
              >
                <span className="inline-flex rounded-full bg-[#6302D1] px-3 py-1 text-xs font-bold text-white">
                  Step {item.step}
                </span>
                <h3 className="mt-4 text-lg font-bold text-slate-900">{item.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================
          5. PRODUCT SHOWCASE
      =================================================================== */}
      <section className="py-20 bg-[#16022e] text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#d8b4fe]">
                Product Tour
              </span>
              <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight">
                Built for speed at the counter
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              {SHOWCASE_TABS.map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      activeTab === t.id
                        ? "bg-[#d8b4fe] text-[#16022e]"
                        : "bg-purple-950 text-purple-100/80 border border-purple-800/60 hover:text-white"
                    }`}
                  >
                    <Icon className="size-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-10 rounded-3xl border border-purple-800/60 bg-[#23034a] p-8 grid md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-7 space-y-4">
              <h3 className="text-2xl font-bold text-white">{currentTab.headline}</h3>
              <ul className="space-y-3">
                {currentTab.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5 text-sm text-purple-100/85">
                    <Check className="size-4 text-[#d8b4fe] shrink-0 mt-0.5" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="md:col-span-5 flex items-center justify-center">
              <div className="w-full rounded-2xl bg-[#16022e] border border-purple-700/40 p-6 text-center">
                <currentTab.icon className="size-10 text-[#d8b4fe] mx-auto" />
                <p className="mt-3 text-sm font-semibold text-white">{currentTab.label} Module</p>
                <p className="mt-1 text-xs text-purple-200/70">
                  Included in PettiPOS web & installable PWA
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================
          6. PRICING (Sourced directly from backend plans table)
      =================================================================== */}
      <section id="pricing" className="py-20 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs font-bold uppercase tracking-widest text-[#6302D1]">
              Plans & Pricing
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
              Simple, transparent plans
            </h2>
            <p className="mt-3 text-slate-600">
              Select a plan to begin registration. Plans and limits are enforced directly by your
              shop subscription.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {plansLoading ? (
              [1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-80 rounded-3xl border border-slate-200 bg-white animate-pulse p-6"
                />
              ))
            ) : plansError || !plans?.length ? (
              <div className="md:col-span-3 rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-3">
                <p className="text-base font-semibold text-slate-900">
                  Couldn&apos;t load subscription plans right now
                </p>
                <p className="text-sm text-slate-600">
                  Live plans are loaded directly from the backend database. Please try again.
                </p>
                <Button type="button" variant="outline" onClick={() => void refetchPlans()}>
                  Try again
                </Button>
              </div>
            ) : (
              plans.map((plan) => {
                const featured = plan.slug === "pro";
                const tierLabel =
                  plan.slug === "starter-free"
                    ? "Local-only · Max 10 products"
                    : plan.slug === "business"
                      ? "Loyalty + Profit Analytics"
                      : "Cloud Sync & Operations";
                return (
                  <div
                    key={plan.id}
                    className={`rounded-3xl p-7 flex flex-col justify-between transition-shadow ${
                      featured
                        ? "bg-[#16022e] text-white border-2 border-[#d8b4fe] shadow-xl"
                        : "bg-white text-slate-900 border border-slate-200 shadow-xs"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-lg font-bold">{plan.name}</h3>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            featured
                              ? "bg-[#d8b4fe] text-[#16022e]"
                              : "bg-purple-100 text-[#6302D1]"
                          }`}
                        >
                          {tierLabel}
                        </span>
                      </div>

                      <p
                        className={`mt-2 text-sm ${featured ? "text-purple-100/75" : "text-slate-500"}`}
                      >
                        {plan.description}
                      </p>

                      <div className="mt-5 flex items-baseline gap-1.5">
                        <span className="text-4xl font-extrabold tabular">{formatPrice(plan)}</span>
                        {plan.billingCycle !== "free" && (
                          <span
                            className={`text-sm ${featured ? "text-purple-200/70" : "text-slate-500"}`}
                          >
                            / {plan.billingCycle}
                          </span>
                        )}
                      </div>

                      <ul className="mt-6 space-y-2.5 text-sm">
                        {(plan.features ?? []).map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5">
                            <Check
                              className={`size-4 shrink-0 mt-0.5 ${featured ? "text-[#d8b4fe]" : "text-[#6302D1]"}`}
                            />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <Button
                      asChild
                      size="xl"
                      className={`mt-8 w-full rounded-xl font-semibold ${
                        featured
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
          7. ABOUT & FAQ
      =================================================================== */}
      <section id="about" className="py-20 bg-white">
        <div className="mx-auto max-w-4xl px-4 sm:px-6">
          <div className="rounded-3xl bg-purple-50/70 border border-purple-100 p-8 mb-14 flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#6302D1] text-white">
              <ShieldCheck className="size-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Built with security & reliability first
              </h3>
              <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                Every shop on PettiPOS is strictly isolated with database-level Row-Level Security,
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
                      className={`size-4 text-slate-400 transition-transform ${open ? "rotate-180" : ""}`}
                    />
                  </button>
                  {open && <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.a}</p>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================
          8. FINAL CTA
      =================================================================== */}
      <section className="py-16 bg-[#26044f] text-white text-center">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 space-y-5">
          <Smartphone className="size-9 text-[#d8b4fe] mx-auto" />
          <h2 className="text-3xl font-extrabold tracking-tight">
            Ready to simplify your counter?
          </h2>
          <p className="text-purple-100/80 text-sm sm:text-base">
            Create your PettiPOS account today and manage your shop from any device.
          </p>
          <Button
            asChild
            size="xl"
            className="rounded-full bg-[#d8b4fe] hover:bg-[#e9d5ff] text-[#16022e] font-bold px-8"
          >
            <Link to="/signup">Create Your Shop</Link>
          </Button>
        </div>
      </section>

      {/* ===================================================================
          9. FOOTER
      =================================================================== */}
      <footer className="bg-[#16022e] text-purple-100/70 py-10 border-t border-purple-900/60">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-6">
          <Logo theme="dark" markSize={28} textSize="text-base" />
          <div className="flex flex-wrap items-center justify-center gap-6 text-xs font-medium">
            <a href="#about" className="hover:text-white">
              About
            </a>
            <a href="#pricing" className="hover:text-white">
              Pricing
            </a>
            <a href="#features" className="hover:text-white">
              Features
            </a>
            <a href="mailto:support@pettipos.app" className="hover:text-white">
              Contact / Support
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

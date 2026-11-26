import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { AnimatedLogoMark, LogoMark } from "@/components/sello/Logo";
import {
  ShopkeeperIllustration,
  ReceiptIllustration,
  AnalyticsIllustration,
} from "@/components/sello/OnboardingIllustrations";
import { useSession } from "@/lib/hooks/queries";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PettiPOS — Run Your Store Effortlessly" },
      {
        name: "description",
        content:
          "A simple and powerful POS to manage sales, inventory, and more.",
      },
      { property: "og:title", content: "PettiPOS" },
      { property: "og:description", content: "Sell in seconds. Stay in control." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

/**
 * EXACT 3 ONBOARDING SLIDES:
 * Slide 0: Run Your Store Effortlessly (Shopkeeper)
 * Slide 1: Faster Sales & Billing (Receipt Roll with Checkmark)
 * Slide 2: Stay in Control (Boxes & Rising Chart)
 */
const SLIDES = [
  {
    title: "Run Your\nStore Effortlessly",
    description: "A simple and powerful POS to manage sales, inventory, and more.",
    Illustration: ShopkeeperIllustration,
  },
  {
    title: "Faster Sales\n& Billing",
    description: "Create bills, accept payments, and keep your customers happy.",
    Illustration: ReceiptIllustration,
  },
  {
    title: "Stay in Control",
    description: "Track inventory, view reports, and grow your business with real insights.",
    Illustration: AnalyticsIllustration,
  },
] as const;

const ONBOARDED_KEY = "pettipos_has_onboarded";

function Index() {
  const { status } = useSession();
  const navigate = useNavigate();

  const [phase, setPhase] = useState<"splash" | "onboarding">("splash");
  const [slide, setSlide] = useState(0);

  const signedIn = status === "ready" || status === "needsShop";

  useEffect(() => {
    if (signedIn) {
      const timer = setTimeout(() => {
        navigate({ to: status === "ready" ? "/sell" : "/setup" });
      }, 1200);
      return () => clearTimeout(timer);
    }

    const seenOnboarding = typeof window !== "undefined" && localStorage.getItem(ONBOARDED_KEY) === "true";

    const splashTimer = setTimeout(() => {
      if (seenOnboarding) {
        navigate({ to: "/signin" });
      } else {
        setPhase("onboarding");
      }
    }, 1800);

    return () => clearTimeout(splashTimer);
  }, [signedIn, status, navigate]);

  const finishOnboarding = () => {
    try {
      localStorage.setItem(ONBOARDED_KEY, "true");
    } catch {
      // ignore
    }
    navigate({ to: "/signin" });
  };

  const handleNext = () => {
    if (slide < SLIDES.length - 1) {
      setSlide((s) => s + 1);
    } else {
      finishOnboarding();
    }
  };

  // ----------------------------------------------------
  // 1. SCREEN 1: LOGO SPLASH ANIMATION
  // ----------------------------------------------------
  if (phase === "splash") {
    return (
      <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#051c11] text-white">
        {/* Soft Ambient Contour Waves */}
        <div className="absolute inset-0 w-full h-full opacity-30 pointer-events-none bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900/40 via-transparent to-transparent" />

        <div className="relative z-10 flex flex-col items-center text-center">
          <AnimatedLogoMark size={110} />

          <div className="mt-7 flex items-baseline tracking-tight">
            <span className="text-3xl font-extrabold tracking-tight text-white drop-shadow-md">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // 2. SCREENS 2, 3, 4: 3-SLIDE ONBOARDING FLOW
  // ----------------------------------------------------
  const current = SLIDES[slide] || SLIDES[0]!;
  const CurrentIllustration = current.Illustration;

  return (
    <div className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-[#051c11] text-white select-none">
      {/* Top Header Bar: Status/Skip */}
      <header className="relative z-20 flex w-full items-center justify-between px-6 pt-6 sm:px-8 max-w-sm mx-auto">
        <div className="flex items-center gap-2">
          <LogoMark size={28} />
          <span className="text-sm font-bold tracking-tight text-white/95">
            Petti<span className="text-[#a3e635]">POS</span>
          </span>
        </div>

        <button
          type="button"
          onClick={finishOnboarding}
          className="text-sm font-medium text-white/80 hover:text-white transition-colors py-1 px-2.5 rounded-full hover:bg-white/10 active:scale-95"
        >
          Skip
        </button>
      </header>

      {/* Middle Carousel Slide Content */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-2 max-w-sm mx-auto w-full">
        {/* Artwork Canvas matching reference */}
        <div
          key={slide}
          className="w-full flex items-center justify-center py-2"
          style={{ minHeight: "270px" }}
        >
          <CurrentIllustration />
        </div>

        {/* Text Content matching reference typography */}
        <div className="w-full mt-4 text-left">
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight whitespace-pre-line">
            {current.title}
          </h2>
          <p className="mt-3 text-sm text-emerald-100/75 leading-relaxed">
            {current.description}
          </p>
        </div>
      </main>

      {/* Bottom Action Footer */}
      <footer className="relative z-20 flex items-center justify-between px-6 pb-10 sm:px-8 max-w-sm mx-auto w-full">
        {/* Animated 3-Dot Progress Indicator matching reference */}
        <div className="flex items-center gap-2" aria-label="Progress dots">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSlide(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={`h-2 transition-all duration-300 rounded-full ${
                i === slide
                  ? "w-7 bg-[#a3e635] shadow-[0_0_12px_rgba(163,230,53,0.6)]"
                  : "w-2 bg-emerald-800/80 hover:bg-emerald-700"
              }`}
            />
          ))}
        </div>

        {/* Circular Lime Next / Get Started Arrow Button with soft green glow */}
        <button
          type="button"
          onClick={handleNext}
          aria-label={slide === SLIDES.length - 1 ? "Get Started" : "Next Slide"}
          className="group relative flex size-14 items-center justify-center rounded-full bg-[#a3e635] text-[#051c11] font-bold shadow-[0_4px_24px_rgba(163,230,53,0.5)] transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-[#bef264]"
        >
          <ArrowRight className="size-6 transition-transform group-hover:translate-x-0.5" strokeWidth={2.8} />
        </button>
      </footer>
    </div>
  );
}

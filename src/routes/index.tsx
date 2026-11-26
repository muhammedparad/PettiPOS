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
          "The modern, friendly POS for small retail shops. Faster sales, smart inventory, and effortless store management.",
      },
      { property: "og:title", content: "PettiPOS" },
      { property: "og:description", content: "Sell in seconds. Stay in control." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const SLIDES = [
  {
    title: "Run Your\nStore Effortlessly",
    description:
      "A simple and powerful POS to manage sales, inventory, and more.",
    Illustration: ShopkeeperIllustration,
  },
  {
    title: "Faster Sales\n& Billing",
    description:
      "Create bills, accept payments, and keep your customers happy.",
    Illustration: ReceiptIllustration,
  },
  {
    title: "Stay in\nControl",
    description:
      "Track inventory, view reports, and grow your business with real insights.",
    Illustration: AnalyticsIllustration,
  },
] as const;

const ONBOARDED_KEY = "pettipos_has_onboarded";

function Index() {
  const { status } = useSession();
  const navigate = useNavigate();

  // Phase: "splash" -> ("onboarding" OR redirect directly if returning)
  const [phase, setPhase] = useState<"splash" | "onboarding">("splash");
  const [slide, setSlide] = useState(0);

  const signedIn = status === "ready" || status === "needsShop";

  useEffect(() => {
    // If user is already authenticated, jump straight to their destination after quick splash
    if (signedIn) {
      const timer = setTimeout(() => {
        navigate({ to: status === "ready" ? "/sell" : "/setup" });
      }, 1000);
      return () => clearTimeout(timer);
    }

    // Check if user has already seen onboarding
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
      // ignore local storage errors in private browsing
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
  // 1. SCREEN 1: LOGO SPLASH / LAUNCH ANIMATION
  // ----------------------------------------------------
  if (phase === "splash") {
    return (
      <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#051c11] via-[#072417] to-[#03130b] text-white">
        {/* Subtle Ambient Top-Right and Bottom-Left Curves / Glows */}
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-lime-400/10 blur-3xl pointer-events-none" />

        {/* Ambient Topo / Contour Graphic Lines */}
        <svg
          className="absolute inset-0 w-full h-full opacity-15 pointer-events-none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M-50,150 Q120,40 350,180 T750,120"
            fill="none"
            stroke="#a3e635"
            strokeWidth="1.2"
          />
          <path
            d="M-50,220 Q180,90 420,250 T800,180"
            fill="none"
            stroke="#10b981"
            strokeWidth="1.2"
          />
          <path
            d="M-50,300 Q150,190 480,320 T850,260"
            fill="none"
            stroke="#059669"
            strokeWidth="1.2"
          />
        </svg>

        {/* Center Logo Launch Element */}
        <div className="relative z-10 flex flex-col items-center text-center">
          <AnimatedLogoMark size={88} />

          <div className="mt-6 flex items-baseline tracking-tight">
            <span className="text-3xl font-extrabold tracking-tight text-white drop-shadow-md">
              Petti<span className="text-emerald-400">POS</span>
            </span>
          </div>

          <p className="mt-2 text-xs font-medium tracking-widest uppercase text-emerald-400/80 animate-pulse">
            Sell in seconds
          </p>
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
    <div className="relative flex min-h-screen w-full flex-col justify-between overflow-hidden bg-gradient-to-b from-[#051c11] via-[#072417] to-[#04160d] text-white">
      {/* Top Header Bar: Status/Skip */}
      <header className="relative z-20 flex w-full items-center justify-between px-6 pt-7 sm:px-8">
        <div className="flex items-center gap-2">
          <LogoMark size={28} />
          <span className="text-sm font-bold tracking-tight text-white/90">
            Petti<span className="text-emerald-400">POS</span>
          </span>
        </div>

        <button
          type="button"
          onClick={finishOnboarding}
          className="text-sm font-medium text-white/70 hover:text-white transition-colors py-1.5 px-3 rounded-full hover:bg-white/10 active:scale-95"
        >
          Skip
        </button>
      </header>

      {/* Middle Carousel Slide Content */}
      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-4 max-w-md mx-auto w-full">
        {/* Animated Artwork Canvas */}
        <div
          key={slide}
          className="w-full flex items-center justify-center animate-rise"
          style={{ minHeight: "260px" }}
        >
          <CurrentIllustration />
        </div>

        {/* Text Content */}
        <div className="w-full mt-4 text-left">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white leading-tight whitespace-pre-line">
            {current.title}
          </h2>
          <p className="mt-3 text-sm sm:text-base text-emerald-100/75 leading-relaxed">
            {current.description}
          </p>
        </div>
      </main>

      {/* Bottom Action Footer */}
      <footer className="relative z-20 flex items-center justify-between px-6 pb-10 sm:px-8 max-w-md mx-auto w-full">
        {/* Animated 3-Dot Progress Indicator */}
        <div className="flex items-center gap-2" aria-label="Progress dots">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSlide(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={`h-2 transition-all duration-300 rounded-full ${
                i === slide
                  ? "w-7 bg-lime-400 shadow-[0_0_10px_rgba(163,230,53,0.5)]"
                  : "w-2 bg-emerald-800/80 hover:bg-emerald-700"
              }`}
            />
          ))}
        </div>

        {/* Circular Lime Next / Get Started Arrow Button */}
        <button
          type="button"
          onClick={handleNext}
          aria-label={slide === SLIDES.length - 1 ? "Get Started" : "Next Slide"}
          className="group relative flex size-14 items-center justify-center rounded-full bg-[#a3e635] text-[#051c11] font-bold shadow-[0_4px_24px_rgba(163,230,53,0.4)] transition-all duration-200 hover:scale-105 active:scale-95 hover:bg-[#bef264]"
        >
          <ArrowRight className="size-6 transition-transform group-hover:translate-x-0.5" strokeWidth={2.6} />
        </button>
      </footer>
    </div>
  );
}

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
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
 * EXACT 3 SLIDES AS SHOWN IN THE MASTER REFERENCE BOARD:
 * Slide 0: Run Your Store Effortlessly (Phone 2)
 * Slide 1: Faster Sales & Billing (Phone 3)
 * Slide 2: Stay in Control (Phone 4)
 */
const SLIDES = [
  {
    screenImage: "/phone2_slide1_screen.png",
    title: "Run Your\nStore Effortlessly",
    description: "A simple and powerful POS to manage sales, inventory, and more.",
  },
  {
    screenImage: "/phone3_slide2_screen.png",
    title: "Faster Sales\n& Billing",
    description: "Create bills, accept payments, and keep your customers happy.",
  },
  {
    screenImage: "/phone4_slide3_screen.png",
    title: "Stay in Control",
    description: "Track inventory, view reports, and grow your business with real insights.",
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
  // 1. SCREEN 1: LOGO SPLASH / LAUNCH ANIMATION
  // ----------------------------------------------------
  if (phase === "splash") {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-[#032d23] p-0 sm:p-4 select-none">
        <div className="relative w-full max-w-[390px] h-[100dvh] sm:h-[820px] max-h-[844px] overflow-hidden sm:rounded-[44px] shadow-[0_24px_70px_rgba(0,0,0,0.5)] bg-[#051c11]">
          {/* Render the exact Screen 1 from the master reference board */}
          <img
            src="/phone1_splash_screen.png"
            alt="PettiPOS Splash"
            className="w-full h-full object-cover pointer-events-none animate-logo-in"
          />
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // 2. SCREENS 2, 3, 4: 3-SLIDE ONBOARDING FLOW
  // ----------------------------------------------------
  const current = SLIDES[slide] || SLIDES[0]!;

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#032d23] p-0 sm:p-4 select-none">
      {/* Device Frame matching 100% pixel-perfect iPhone 14/15 proportions */}
      <div className="relative w-full max-w-[390px] h-[100dvh] sm:h-[820px] max-h-[844px] overflow-hidden sm:rounded-[44px] shadow-[0_24px_70px_rgba(0,0,0,0.5)] bg-[#051c11]">
        {/* Exact Master Design Screen Render */}
        <img
          key={slide}
          src={current.screenImage}
          alt={current.title}
          className="w-full h-full object-cover pointer-events-none"
        />

        {/* Interactive Overlay Hotspots */}
        {/* Top-Right: Skip Button */}
        <button
          type="button"
          onClick={finishOnboarding}
          aria-label="Skip onboarding"
          className="absolute top-4 right-5 sm:top-5 sm:right-6 px-4 py-2 z-30 text-xs font-semibold text-white/90 hover:text-white rounded-full hover:bg-white/10 active:scale-95 transition-all"
        >
          Skip
        </button>

        {/* Bottom-Left: Interactive 3-Dot Progress Indicators */}
        <div className="absolute bottom-6 left-6 sm:bottom-7 sm:left-7 z-30 flex items-center gap-2">
          {SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSlide(i)}
              aria-label={`Go to slide ${i + 1}`}
              className={`h-2.5 transition-all duration-300 rounded-full ${
                i === slide
                  ? "w-8 bg-[#a3e635] shadow-[0_0_12px_rgba(163,230,53,0.7)]"
                  : "w-2.5 bg-emerald-800/80 hover:bg-emerald-700"
              }`}
            />
          ))}
        </div>

        {/* Bottom-Right: Circular Lime Action Button */}
        <button
          type="button"
          onClick={handleNext}
          aria-label={slide === SLIDES.length - 1 ? "Get Started" : "Next Slide"}
          className="absolute bottom-5 right-5 sm:bottom-6 sm:right-6 z-30 flex size-14 items-center justify-center rounded-full bg-[#a3e635] text-[#051c11] shadow-[0_4px_24px_rgba(163,230,53,0.6)] transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        >
          <ArrowRight className="size-6" strokeWidth={2.8} />
        </button>
      </div>
    </div>
  );
}

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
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

const SLIDES = [
  {
    title: "Run Your Store\nEffortlessly",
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
    title: "Stay in Control",
    description:
      "Track inventory, view reports, and grow your business with real insights.",
    Illustration: AnalyticsIllustration,
  },
] as const;

const ONBOARDED_KEY = "pettipos_has_onboarded";
const SPLASH_PLAYED_KEY = "pettipos_splash_played";

function Index() {
  const { status } = useSession();
  const navigate = useNavigate();

  const [phase, setPhase] = useState<"splash" | "onboarding">("splash");
  const [exiting, setExiting] = useState(false);
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState<"forward" | "backward">("forward");
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const signedIn = status === "ready" || status === "needsShop";

  useEffect(() => {
    if (signedIn) {
      const timer = setTimeout(() => {
        navigate({ to: status === "ready" ? "/sell" : "/setup" });
      }, 950);
      return () => clearTimeout(timer);
    }

    const seenOnboarding =
      typeof window !== "undefined" && localStorage.getItem(ONBOARDED_KEY) === "true";
    const splashAlreadyPlayed =
      typeof window !== "undefined" && sessionStorage.getItem(SPLASH_PLAYED_KEY) === "true";
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (splashAlreadyPlayed) {
      if (seenOnboarding) {
        navigate({ to: "/signin" });
      } else {
        setPhase("onboarding");
      }
      return;
    }

    // Stage 6: Smooth transition after signature logo reveal (~1950ms, or 400ms for reduced motion)
    const delay = reducedMotion ? 400 : 1950;
    const fadeTimer = setTimeout(() => setExiting(true), Math.max(0, delay - 320));
    const navTimer = setTimeout(() => {
      try {
        sessionStorage.setItem(SPLASH_PLAYED_KEY, "true");
      } catch {
        // ignore storage errors
      }
      if (seenOnboarding) {
        navigate({ to: "/signin" });
      } else {
        setExiting(false);
        setPhase("onboarding");
      }
    }, delay);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(navTimer);
    };
  }, [signedIn, status, navigate]);

  const finishOnboarding = () => {
    setExiting(true);
    try {
      localStorage.setItem(ONBOARDED_KEY, "true");
    } catch {
      // ignore storage errors
    }
    setTimeout(() => {
      navigate({ to: "/signin" });
    }, 280);
  };

  const goToSlide = (nextIdx: number) => {
    if (nextIdx === slide || nextIdx < 0 || nextIdx >= SLIDES.length) return;
    setDirection(nextIdx > slide ? "forward" : "backward");
    setSlide(nextIdx);
  };

  const handleNext = () => {
    if (slide < SLIDES.length - 1) {
      goToSlide(slide + 1);
    } else {
      finishOnboarding();
    }
  };

  const handlePrev = () => {
    if (slide > 0) goToSlide(slide - 1);
  };

  // Keyboard navigation
  useEffect(() => {
    if (phase !== "onboarding") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") handleNext();
      else if (e.key === "ArrowLeft") handlePrev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ----------------------------------------------------
  // STAGE 1–6: SIGNATURE PETTIPOS LOGO LAUNCH ANIMATION
  // ----------------------------------------------------
  if (phase === "splash") {
    return (
      <div
        className={`relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-[#041d11] text-white select-none transition-all duration-300 ${
          exiting ? "opacity-0 scale-[0.98]" : "opacity-100 scale-100"
        }`}
      >
        <div className="relative z-10 flex flex-col items-center text-center">
          <AnimatedLogoMark size={88} />

          {/* Stage 5: PettiPOS Wordmark soft reveal */}
          <div
            className="mt-5 flex items-baseline tracking-tight"
            style={{ animation: "rise 480ms cubic-bezier(0.22, 1, 0.36, 1) 1300ms both" }}
          >
            <span className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // 3 ARTISTIC, MINIMAL ONBOARDING SLIDES
  // ----------------------------------------------------
  const current = SLIDES[slide] ?? SLIDES[0];
  const CurrentIllustration = current.Illustration;
  const slideAnimClass = direction === "forward" ? "animate-slide-right" : "animate-slide-left";

  return (
    <div
      className={`flex min-h-screen w-full items-center justify-center bg-[#03190e] sm:p-6 select-none transition-opacity duration-300 ${
        exiting ? "opacity-0" : "opacity-100"
      }`}
    >
      <div
        className="relative flex h-[100dvh] sm:h-[780px] sm:max-h-[90vh] w-full max-w-[410px] flex-col justify-between overflow-hidden bg-gradient-to-b from-[#041d11] via-[#062818] to-[#041b10] text-white sm:rounded-[36px] sm:border sm:border-emerald-500/15 shadow-[0_24px_80px_rgba(0,0,0,0.5)]"
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) touchStart.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStart.current) return;
          const t = e.changedTouches[0];
          if (!t) return;
          const dx = t.clientX - touchStart.current.x;
          const dy = t.clientY - touchStart.current.y;
          touchStart.current = null;
          // Prevent vertical scroll from triggering horizontal swipe
          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            if (dx < 0) handleNext();
            else handlePrev();
          }
        }}
      >
        {/* Subtle restrained ambient background glow */}
        <div className="pointer-events-none absolute -top-24 -right-20 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl" />

        {/* Header: Small PettiPOS logo + Skip button */}
        <header className="relative z-20 flex items-center justify-between px-6 pt-6 pb-2">
          <div className="flex items-center gap-2">
            <LogoMark size={26} />
            <span className="text-sm font-bold tracking-tight text-white/95">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>

          <button
            type="button"
            onClick={finishOnboarding}
            className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-emerald-100/75 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
          >
            Skip
          </button>
        </header>

        {/* Main Content Area: Compact Illustration + Heading & Description */}
        <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-7 py-2 min-h-0">
          {/* Compact artistic SVG stage (consistent size, zero clipping) */}
          <div key={`art-${slide}`} className={`w-full flex items-center justify-center ${slideAnimClass}`}>
            <CurrentIllustration />
          </div>

          {/* Text Content */}
          <div key={`text-${slide}`} className={`w-full mt-5 text-left ${slideAnimClass}`}>
            <h1 className="text-2xl sm:text-[28px] font-extrabold tracking-tight text-white leading-[1.18] whitespace-pre-line">
              {current.title}
            </h1>
            <p className="mt-2.5 text-sm text-emerald-100/75 leading-relaxed">
              {current.description}
            </p>
          </div>
        </main>

        {/* Bottom Navigation Footer */}
        <footer className="relative z-20 flex items-center justify-between px-7 pb-8 pt-4">
          {/* Animated Capsule Progress Indicators */}
          <div className="flex items-center gap-2" role="tablist" aria-label="Onboarding slides">
            {SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === slide}
                onClick={() => goToSlide(i)}
                aria-label={`Slide ${i + 1}`}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  i === slide
                    ? "w-7 bg-[#a3e635] shadow-[0_0_10px_rgba(163,230,53,0.45)]"
                    : "w-2 bg-emerald-800/80 hover:bg-emerald-700"
                }`}
              />
            ))}
          </div>

          {/* Consistent Lime Next / Get Started Button */}
          <button
            type="button"
            onClick={handleNext}
            aria-label={slide === SLIDES.length - 1 ? "Get Started" : "Next slide"}
            className="group flex h-12 items-center justify-center gap-2 rounded-full bg-[#a3e635] px-5 text-[#041d11] font-bold text-sm shadow-[0_4px_18px_rgba(163,230,53,0.35)] transition-all duration-200 hover:bg-[#bef264] active:scale-95 cursor-pointer"
          >
            {slide === SLIDES.length - 1 && <span>Get Started</span>}
            <ArrowRight className="size-5 transition-transform duration-200 group-hover:translate-x-0.5" strokeWidth={2.5} />
          </button>
        </footer>
      </div>
    </div>
  );
}

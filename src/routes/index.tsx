import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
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
    boldTitle: "Run Your Store",
    lightTitle: "effortlessly",
    description:
      "Manage your shop without the complicated stuff. Everything you need for sales, inventory, and billing in one simple place.",
    cta: "Next",
    layout: "left-art" as const,
    Illustration: ShopkeeperIllustration,
  },
  {
    boldTitle: "Sell in Seconds",
    lightTitle: "on any screen",
    description:
      "Create bills, accept payments, and share receipts faster. Keep your counter moving and your customers happy.",
    cta: "Continue",
    layout: "right-art" as const,
    Illustration: ReceiptIllustration,
  },
  {
    boldTitle: "Know Your",
    lightTitle: "business better",
    description:
      "Track daily sales, monitor stock levels, and grow your shop with clear real-time insights.",
    cta: "Get started",
    layout: "top-title" as const,
    Illustration: AnalyticsIllustration,
  },
] as const;

const ONBOARDED_KEY = "pettipos_has_onboarded";

function Index() {
  const { status } = useSession();
  const navigate = useNavigate();

  const [phase, setPhase] = useState<"splash" | "onboarding">("splash");
  const [slide, setSlide] = useState(0);
  const touchStartX = useRef<number | null>(null);

  const signedIn = status === "ready" || status === "needsShop";

  useEffect(() => {
    if (signedIn) {
      const timer = setTimeout(() => {
        navigate({ to: status === "ready" ? "/sell" : "/setup" });
      }, 900);
      return () => clearTimeout(timer);
    }

    const seenOnboarding =
      typeof window !== "undefined" && localStorage.getItem(ONBOARDED_KEY) === "true";

    const splashTimer = setTimeout(() => {
      if (seenOnboarding) {
        navigate({ to: "/signin" });
      } else {
        setPhase("onboarding");
      }
    }, 1400);

    return () => clearTimeout(splashTimer);
  }, [signedIn, status, navigate]);

  const finishOnboarding = () => {
    try {
      localStorage.setItem(ONBOARDED_KEY, "true");
    } catch {
      // ignore storage errors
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

  const handlePrev = () => {
    if (slide > 0) setSlide((s) => s - 1);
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
  // 1. LOGO SPLASH / LAUNCH ANIMATION
  // ----------------------------------------------------
  if (phase === "splash") {
    return (
      <div className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#041d11] via-[#062a19] to-[#03150c] text-white select-none">
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full bg-emerald-500/15 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-lime-400/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col items-center text-center">
          <AnimatedLogoMark size={104} />
          <div className="mt-6 flex items-baseline tracking-tight animate-rise">
            <span className="text-3xl font-extrabold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>
          <p className="mt-2 text-xs font-medium tracking-[0.2em] uppercase text-emerald-300/75">
            Sell in seconds
          </p>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // 2. 3-SLIDE ONBOARDING (Reference Composition in PettiPOS Green Theme)
  // ----------------------------------------------------
  const current = SLIDES[slide] ?? SLIDES[0];
  const CurrentIllustration = current.Illustration;

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#03190e] sm:p-6 select-none">
      <div
        className="relative flex h-[100dvh] sm:h-[820px] sm:max-h-[90vh] w-full max-w-[420px] flex-col overflow-hidden bg-gradient-to-b from-[#052014] via-[#072c1b] to-[#052014] text-white sm:rounded-[38px] shadow-[0_24px_80px_rgba(0,0,0,0.55)]"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current === null) return;
          const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
          if (dx < -45) handleNext();
          else if (dx > 45) handlePrev();
          touchStartX.current = null;
        }}
      >
        {/* Top Header */}
        <header className="relative z-20 flex items-center justify-between px-6 pt-6 pb-2">
          <div className="flex items-center gap-2">
            <LogoMark size={28} />
            <span className="text-sm font-bold tracking-tight text-white/95">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>
          <button
            type="button"
            onClick={finishOnboarding}
            className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-emerald-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            Skip
          </button>
        </header>

        {/* Upper Visual Stage (Illustration + Title Composition matching References 1-3) */}
        <div
          key={slide}
          className="relative z-10 flex-1 flex flex-col justify-end px-4 pt-2 pb-4 animate-rise overflow-hidden"
        >
          {/* Subtle floating accent arc behind illustration */}
          <div className="pointer-events-none absolute -bottom-10 right-0 w-64 h-40 rounded-tl-[100px] bg-gradient-to-tl from-emerald-500/20 to-lime-400/5 blur-sm" />

          {current.layout === "left-art" && (
            <div className="relative flex items-center justify-between h-full">
              <div className="w-[64%] h-[320px] -ml-3 flex items-end justify-center">
                <CurrentIllustration />
              </div>
              <div className="w-[42%] -ml-4 pr-2 text-right self-center">
                <h1 className="text-2xl sm:text-[26px] leading-[1.15] text-white">
                  <span className="font-extrabold block">{current.boldTitle}</span>
                  <span className="font-light text-emerald-100/90 block">{current.lightTitle}</span>
                </h1>
              </div>
            </div>
          )}

          {current.layout === "right-art" && (
            <div className="relative flex items-center justify-between h-full">
              <div className="w-[44%] pl-2 text-left self-center z-10">
                <h1 className="text-2xl sm:text-[26px] leading-[1.15] text-white">
                  <span className="font-extrabold block">{current.boldTitle}</span>
                  <span className="font-light text-emerald-100/90 block">{current.lightTitle}</span>
                </h1>
              </div>
              <div className="w-[64%] h-[320px] -mr-3 flex items-end justify-center">
                <CurrentIllustration />
              </div>
            </div>
          )}

          {current.layout === "top-title" && (
            <div className="relative flex flex-col justify-between h-full">
              <div className="w-full pr-2 pt-2 text-right">
                <h1 className="text-2xl sm:text-[26px] leading-[1.15] text-white">
                  <span className="font-extrabold block">{current.boldTitle}</span>
                  <span className="font-light text-emerald-100/90 block">{current.lightTitle}</span>
                </h1>
              </div>
              <div className="w-full h-[275px] flex items-end justify-center">
                <CurrentIllustration />
              </div>
            </div>
          )}
        </div>

        {/* Lower Rounded Gradient Card matching Reference 1-3 Composition */}
        <section className="relative z-20 rounded-t-[34px] bg-gradient-to-br from-[#0e6b3d] via-[#13854c] to-[#1ca357] px-7 pt-7 pb-8 text-center shadow-[0_-12px_40px_rgba(0,0,0,0.35)] border-t border-lime-300/20">
          <p
            key={`desc-${slide}`}
            className="text-[13.5px] leading-relaxed text-emerald-50/95 max-w-[300px] mx-auto animate-rise"
          >
            {current.description}
          </p>

          {/* Pill CTA Button */}
          <div className="mt-6">
            <button
              type="button"
              onClick={handleNext}
              className="w-full max-w-[260px] h-12 rounded-full bg-[#041d11] hover:bg-[#062b19] text-[#bef264] font-semibold text-sm tracking-wide shadow-[0_8px_24px_rgba(4,29,17,0.4)] transition-all duration-200 active:scale-[0.98] cursor-pointer"
            >
              {current.cta}
            </button>
          </div>

          {/* Centered 3-Dot Progress Indicator */}
          <div className="mt-5 flex items-center justify-center gap-2" aria-label="Onboarding progress">
            {SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSlide(i)}
                aria-label={`Slide ${i + 1}`}
                className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                  i === slide ? "w-6 bg-white shadow-sm" : "w-2 bg-white/35 hover:bg-white/60"
                }`}
              />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

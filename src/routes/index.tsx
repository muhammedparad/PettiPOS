import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { AnimatedLogoMark, LogoMark } from "@/components/sello/Logo";
import {
  ShopfrontComposition,
  BillingComposition,
  AnalyticsComposition,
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
    step: "01",
    label: "Storefront",
    title: "Run Your Store Effortlessly",
    description:
      "A simple and powerful POS to manage sales, inventory, and more.",
    Illustration: ShopfrontComposition,
  },
  {
    step: "02",
    label: "Billing",
    title: "Faster Sales & Billing",
    description:
      "Create bills, accept payments, and keep your customers happy.",
    Illustration: BillingComposition,
  },
  {
    step: "03",
    label: "Insights",
    title: "Stay in Control",
    description:
      "Track inventory, view reports, and grow your business with real insights.",
    Illustration: AnalyticsComposition,
  },
] as const;

const ONBOARDED_KEY = "pettipos_has_onboarded";

function Index() {
  const { status } = useSession();
  const navigate = useNavigate();

  const [phase, setPhase] = useState<"splash" | "exiting-splash" | "onboarding" | "exiting-onboarding">("splash");
  const [slide, setSlide] = useState(0);
  const [direction, setDirection] = useState<"forward" | "backward">("forward");
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  const signedIn = status === "ready" || status === "needsShop";

  useEffect(() => {
    if (signedIn) {
      const t = setTimeout(() => {
        navigate({ to: status === "ready" ? "/sell" : "/setup" });
      }, 1500);
      return () => clearTimeout(t);
    }

    const seenOnboarding =
      typeof window !== "undefined" && localStorage.getItem(ONBOARDED_KEY) === "true";

    // Stage 1-5 (~2500ms) -> Stage 6 smooth transition (450ms)
    const splashTimer = setTimeout(() => {
      if (seenOnboarding) {
        navigate({ to: "/signin" });
      } else {
        setPhase("exiting-splash");
        setTimeout(() => setPhase("onboarding"), 450);
      }
    }, 2800);

    return () => clearTimeout(splashTimer);
  }, [signedIn, status, navigate]);

  const finishOnboarding = () => {
    try {
      localStorage.setItem(ONBOARDED_KEY, "true");
    } catch {
      // ignore storage errors
    }
    setPhase("exiting-onboarding");
    setTimeout(() => {
      navigate({ to: "/signin" });
    }, 300);
  };

  const goToSlide = (target: number) => {
    if (target === slide || target < 0 || target >= SLIDES.length) return;
    setDirection(target > slide ? "forward" : "backward");
    setSlide(target);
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
  if (phase === "splash" || phase === "exiting-splash") {
    return (
      <div
        className={`relative flex min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-[#041a0f] text-white select-none transition-all duration-400 ease-out ${
          phase === "exiting-splash" ? "opacity-0 scale-95" : "opacity-100 scale-100"
        }`}
      >
        <div className="relative z-10 flex flex-col items-center text-center">
          <AnimatedLogoMark size={102} />

          {/* Stage 5: PettiPOS wordmark reveals smoothly */}
          <div
            className="mt-6 flex items-baseline tracking-tight"
            style={{
              opacity: 0,
              animation: "rise 650ms cubic-bezier(0.22, 1, 0.36, 1) 1850ms forwards",
            }}
          >
            <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  const current = SLIDES[slide] ?? SLIDES[0];
  const CurrentIllustration = current.Illustration;
  const slideAnim = direction === "forward" ? "animate-slide-right" : "animate-slide-left";
  const isLast = slide === SLIDES.length - 1;

  return (
    <div
      className={`min-h-[100dvh] w-full bg-[#041a0f] text-white select-none transition-opacity duration-300 ${
        phase === "exiting-onboarding" ? "opacity-0" : "opacity-100"
      }`}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
        touchStartY.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null || touchStartY.current === null) return;
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        const dy = (e.changedTouches[0]?.clientY ?? 0) - touchStartY.current;
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 42) {
          if (dx < 0) handleNext();
          else handlePrev();
        }
        touchStartX.current = null;
        touchStartY.current = null;
      }}
    >
      {/* =================================================================
          MOBILE VIEW (< 768px): Dedicated compact full-screen mobile flow
      ================================================================= */}
      <div className="flex md:hidden min-h-[100dvh] flex-col justify-between px-6 pt-6 pb-9">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <LogoMark size={38} />
            <span className="text-base font-bold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>
          <button
            type="button"
            onClick={finishOnboarding}
            className="rounded-full px-4 py-2 text-sm font-medium text-emerald-100/80 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
          >
            Skip
          </button>
        </header>

        <main className="flex flex-1 flex-col items-center justify-center py-4">
          <div key={`m-art-${slide}`} className={`flex items-center justify-center ${slideAnim}`}>
            <CurrentIllustration />
          </div>

          <div key={`m-txt-${slide}`} className="w-full max-w-[340px] mt-7 text-left animate-rise">
            <h1 className="text-[28px] font-extrabold tracking-tight text-white leading-[1.18]">
              {current.title}
            </h1>
            <p className="mt-3 text-[15px] text-emerald-100/80 leading-relaxed">
              {current.description}
            </p>
          </div>
        </main>

        <footer className="flex items-center justify-between pt-3">
          <div className="flex items-center gap-2.5" aria-label="Progress">
            {SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goToSlide(i)}
                aria-label={`Slide ${i + 1}`}
                className={`h-2.5 rounded-full transition-all duration-300 ${
                  i === slide
                    ? "w-8 bg-[#a3e635] shadow-[0_0_10px_rgba(163,230,53,0.45)]"
                    : "w-2.5 bg-emerald-800/80 hover:bg-emerald-700"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleNext}
            aria-label={isLast ? "Get Started" : "Next Slide"}
            className="flex h-13 items-center justify-center gap-2 rounded-full bg-[#a3e635] px-6 text-[#041a0f] font-semibold text-[15px] shadow-[0_4px_20px_rgba(163,230,53,0.38)] hover:bg-[#bef264] active:scale-95 transition-all"
          >
            {isLast && <span>Get Started</span>}
            <ArrowRight className="size-5" strokeWidth={2.5} />
          </button>
        </footer>
      </div>

      {/* =================================================================
          TABLET VIEW (768px - 1023px): Balanced tablet presentation
      ================================================================= */}
      <div className="hidden md:flex lg:hidden min-h-screen flex-col justify-between px-10 py-8">
        <header className="flex items-center justify-between max-w-2xl mx-auto w-full">
          <div className="flex items-center gap-2.5">
            <LogoMark size={34} />
            <span className="text-base font-bold tracking-tight text-white">
              Petti<span className="text-[#a3e635]">POS</span>
            </span>
          </div>
          <button
            type="button"
            onClick={finishOnboarding}
            className="rounded-full px-4 py-1.5 text-sm font-medium text-emerald-100/80 hover:text-white hover:bg-white/10 active:scale-95 transition-all"
          >
            Skip
          </button>
        </header>

        <main className="flex-1 flex flex-col items-center justify-center max-w-lg mx-auto w-full py-8 text-center">
          <div
            key={`t-art-${slide}`}
            className={`flex items-center justify-center rounded-3xl bg-[#072918]/80 border border-emerald-500/15 p-8 shadow-xl ${slideAnim}`}
          >
            <CurrentIllustration />
          </div>

          <div key={`t-txt-${slide}`} className="mt-8 animate-rise">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#a3e635]">
              {current.step} · {current.label}
            </span>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white">
              {current.title}
            </h1>
            <p className="mt-3 text-base text-emerald-100/75 leading-relaxed max-w-md mx-auto">
              {current.description}
            </p>
          </div>
        </main>

        <footer className="flex items-center justify-between max-w-2xl mx-auto w-full pt-4">
          <button
            type="button"
            onClick={handlePrev}
            disabled={slide === 0}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium text-emerald-100/80 hover:text-white hover:bg-white/10 disabled:opacity-0 disabled:pointer-events-none transition-all"
          >
            <ArrowLeft className="size-4" />
            Back
          </button>

          <div className="flex items-center gap-2">
            {SLIDES.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goToSlide(i)}
                aria-label={`Slide ${i + 1}`}
                className={`h-2.5 rounded-full transition-all duration-300 ${
                  i === slide
                    ? "w-8 bg-[#a3e635] shadow-[0_0_12px_rgba(163,230,53,0.45)]"
                    : "w-2.5 bg-emerald-800/80 hover:bg-emerald-700"
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-2 rounded-full bg-[#a3e635] px-6 py-3 text-sm font-semibold text-[#041a0f] shadow-[0_4px_20px_rgba(163,230,53,0.38)] hover:bg-[#bef264] active:scale-95 transition-all"
          >
            <span>{isLast ? "Get Started" : "Next"}</span>
            <ArrowRight className="size-4" strokeWidth={2.5} />
          </button>
        </footer>
      </div>

      {/* =================================================================
          DESKTOP / PC VIEW (>= 1024px): True widescreen two-column layout
      ================================================================= */}
      <div className="hidden lg:grid lg:grid-cols-12 min-h-screen w-full">
        {/* Left Column: Editorial Content & Stepper */}
        <div className="col-span-6 flex flex-col justify-between px-14 xl:px-20 py-12 bg-[#041a0f]">
          <header className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <LogoMark size={38} />
              <span className="text-xl font-bold tracking-tight text-white">
                Petti<span className="text-[#a3e635]">POS</span>
              </span>
            </div>
            <button
              type="button"
              onClick={finishOnboarding}
              className="rounded-full px-4 py-2 text-sm font-medium text-emerald-100/70 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            >
              Skip intro
            </button>
          </header>

          <main className="my-auto max-w-md py-10">
            {/* Step Tabs */}
            <div className="flex items-center gap-3 mb-8">
              {SLIDES.map((s, i) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => goToSlide(i)}
                  className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    i === slide
                      ? "bg-[#a3e635] text-[#041a0f] shadow-[0_0_16px_rgba(163,230,53,0.3)]"
                      : "bg-emerald-950/80 text-emerald-200/70 border border-emerald-800/60 hover:text-white"
                  }`}
                >
                  <span>{s.step}</span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>

            <div key={`d-txt-${slide}`} className="animate-rise min-h-[150px]">
              <h1 className="text-4xl xl:text-5xl font-extrabold tracking-tight text-white leading-[1.12]">
                {current.title}
              </h1>
              <p className="mt-4 text-base xl:text-lg text-emerald-100/75 leading-relaxed">
                {current.description}
              </p>
            </div>

            <div className="mt-10 flex items-center gap-4">
              {slide > 0 && (
                <button
                  type="button"
                  onClick={handlePrev}
                  className="inline-flex items-center gap-2 rounded-full border border-emerald-700/70 px-5 py-3 text-sm font-medium text-emerald-100 hover:bg-emerald-900/40 active:scale-95 transition-all cursor-pointer"
                >
                  <ArrowLeft className="size-4" />
                  Previous
                </button>
              )}

              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-2.5 rounded-full bg-[#a3e635] px-7 py-3.5 text-sm font-semibold text-[#041a0f] shadow-[0_6px_24px_rgba(163,230,53,0.32)] hover:bg-[#bef264] active:scale-95 transition-all cursor-pointer"
              >
                <span>{isLast ? "Get Started" : "Continue"}</span>
                <ArrowRight className="size-4" strokeWidth={2.5} />
              </button>
            </div>
          </main>

          <footer className="flex items-center justify-between text-xs text-emerald-200/50">
            <span>Point of Sale for Modern Retail</span>
            <span>Use arrow keys ← → to navigate</span>
          </footer>
        </div>

        {/* Right Column: Artistic Stage */}
        <div className="col-span-6 relative flex items-center justify-center bg-gradient-to-br from-[#072b19] via-[#052113] to-[#03150c] border-l border-emerald-900/40 overflow-hidden p-12">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />
          <div className="absolute bottom-1/4 right-1/4 w-72 h-72 rounded-full bg-lime-400/10 blur-3xl pointer-events-none" />

          <div
            key={`d-art-${slide}`}
            className={`relative z-10 flex items-center justify-center rounded-[32px] bg-[#041a0f]/75 border border-emerald-500/20 px-14 py-12 shadow-[0_24px_64px_rgba(0,0,0,0.4)] ${slideAnim}`}
          >
            <CurrentIllustration className="scale-110" />
          </div>
        </div>
      </div>
    </div>
  );
}

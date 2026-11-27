import { useEffect, useState } from "react";
import { AnimatedLogoMark } from "./Logo";

/**
 * Module-level launch flag: triggers the signature PettiPOS Logo Intro once per
 * app launch lifecycle (browser load or PWA launch) and never repeats on internal
 * navigation between POS screens (/sell, /products, /sales, /customers, /more).
 */
let introPlayedThisLaunch = false;

export function resetLaunchIntro() {
  introPlayedThisLaunch = false;
}

export function markLaunchIntroPlayed() {
  introPlayedThisLaunch = true;
}

export function LaunchIntroGate() {
  const [visible, setVisible] = useState(!introPlayedThisLaunch);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (introPlayedThisLaunch) return;

    // Drawing + settle finishes at 3400ms; hold final logo on screen for 1 full second (4400ms).
    let exitTimer: ReturnType<typeof setTimeout> | undefined;
    const holdTimer = setTimeout(() => {
      setExiting(true);
      exitTimer = setTimeout(() => {
        introPlayedThisLaunch = true;
        setVisible(false);
      }, 500);
    }, 4400);

    return () => {
      clearTimeout(holdTimer);
      if (exitTimer) clearTimeout(exitTimer);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-label="Launching PettiPOS"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#16022e] text-white select-none transition-all duration-500 ease-out ${
        exiting ? "opacity-0 scale-95 pointer-events-none" : "opacity-100 scale-100"
      }`}
    >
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

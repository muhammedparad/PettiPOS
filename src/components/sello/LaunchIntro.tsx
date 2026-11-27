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

export function LaunchIntroGate() {
  const [visible, setVisible] = useState(!introPlayedThisLaunch);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (introPlayedThisLaunch) return;

    const holdTimer = setTimeout(() => {
      setExiting(true);
      setTimeout(() => {
        introPlayedThisLaunch = true;
        setVisible(false);
      }, 360);
    }, 1850);

    return () => clearTimeout(holdTimer);
  }, []);

  if (!visible) return null;

  return (
    <div
      aria-label="Launching PettiPOS"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#041a0f] text-white select-none transition-all duration-350 ease-out ${
        exiting ? "opacity-0 scale-95 pointer-events-none" : "opacity-100 scale-100"
      }`}
    >
      <AnimatedLogoMark size={96} />
      <div
        className="mt-6 flex items-baseline tracking-tight"
        style={{
          opacity: 0,
          animation: "rise 550ms cubic-bezier(0.22, 1, 0.36, 1) 1150ms forwards",
        }}
      >
        <span className="text-3xl font-extrabold tracking-tight text-white">
          Petti<span className="text-[#a3e635]">POS</span>
        </span>
      </div>
    </div>
  );
}

import { cn } from "@/lib/utils";

/**
 * HD 3D Onboarding Illustrations generated in PettiPOS deep forest green / emerald / lime palette.
 * Uses seamless radial/edge vignette blending so each 3D character integrates naturally into the #052014 canvas.
 */

export function ShopkeeperIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full h-full flex items-center justify-center select-none overflow-hidden", className)}>
      <img
        src="/onboarding-1-hd.jpg"
        alt="Run Your Store Effortlessly"
        className="w-full h-full object-contain pointer-events-none"
        style={{
          maskImage: "radial-gradient(ellipse 85% 88% at 50% 50%, black 60%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(ellipse 85% 88% at 50% 50%, black 60%, transparent 100%)",
        }}
      />
    </div>
  );
}

export function ReceiptIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full h-full flex items-center justify-center select-none overflow-hidden", className)}>
      <img
        src="/onboarding-2-hd.jpg"
        alt="Faster Sales & Billing"
        className="w-full h-full object-contain pointer-events-none"
        style={{
          maskImage: "radial-gradient(ellipse 85% 88% at 50% 50%, black 60%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(ellipse 85% 88% at 50% 50%, black 60%, transparent 100%)",
        }}
      />
    </div>
  );
}

export function AnalyticsIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full h-full flex items-center justify-center select-none overflow-hidden", className)}>
      <img
        src="/onboarding-3-hd.jpg"
        alt="Stay in Control"
        className="w-full h-full object-contain pointer-events-none"
        style={{
          maskImage: "radial-gradient(ellipse 85% 88% at 50% 50%, black 60%, transparent 100%)",
          WebkitMaskImage: "radial-gradient(ellipse 85% 88% at 50% 50%, black 60%, transparent 100%)",
        }}
      />
    </div>
  );
}

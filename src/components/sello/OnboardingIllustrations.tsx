import { cn } from "@/lib/utils";

/**
 * Slide 1: Run Your Store Effortlessly
 * 3D Shopkeeper with apron and tablet under green awning
 * Extracted directly from the PettiPOS Concept Specification
 */
export function ShopkeeperIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[290px] h-[280px] flex items-center justify-center select-none", className)}>
      <img
        src="/art-slide1-clean.png"
        alt="Run Your Store Effortlessly"
        className="w-full h-full object-contain pointer-events-none drop-shadow-2xl animate-float"
      />
    </div>
  );
}

/**
 * Slide 2: Faster Sales & Billing
 * 3D Receipt roll with checkmark badge
 * Extracted directly from the PettiPOS Concept Specification
 */
export function ReceiptIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[290px] h-[280px] flex items-center justify-center select-none", className)}>
      <img
        src="/art-slide2-clean.png"
        alt="Faster Sales & Billing"
        className="w-full h-full object-contain pointer-events-none drop-shadow-2xl animate-float"
      />
    </div>
  );
}

/**
 * Slide 3: Stay in Control
 * 3D Inventory delivery boxes with rising growth chart
 * Extracted directly from the PettiPOS Concept Specification
 */
export function AnalyticsIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[290px] h-[280px] flex items-center justify-center select-none", className)}>
      <img
        src="/art-slide3-clean.png"
        alt="Stay in Control"
        className="w-full h-full object-contain pointer-events-none drop-shadow-2xl animate-float"
      />
    </div>
  );
}

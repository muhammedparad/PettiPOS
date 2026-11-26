import { cn } from "@/lib/utils";

/**
 * Slide 1: Run Your Store Effortlessly
 * Artwork: Shopkeeper with apron and tablet under green awning
 */
export function ShopkeeperIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[340px] h-[260px] flex items-center justify-center select-none", className)}>
      <img
        src="/screen-slide1-art.png"
        alt="Run Your Store Effortlessly"
        className="w-full h-full object-contain pointer-events-none drop-shadow-2xl"
      />
    </div>
  );
}

/**
 * Slide 2: Faster Sales & Billing
 * Artwork: 3D Receipt roll with green checkmark badge
 */
export function ReceiptIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[340px] h-[260px] flex items-center justify-center select-none", className)}>
      <img
        src="/screen-slide2-art.png"
        alt="Faster Sales & Billing"
        className="w-full h-full object-contain pointer-events-none drop-shadow-2xl"
      />
    </div>
  );
}

/**
 * Slide 3: Stay in Control
 * Artwork: 3D Inventory delivery boxes with rising growth chart
 */
export function AnalyticsIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[340px] h-[260px] flex items-center justify-center select-none", className)}>
      <img
        src="/screen-slide3-art.png"
        alt="Stay in Control"
        className="w-full h-full object-contain pointer-events-none drop-shadow-2xl"
      />
    </div>
  );
}

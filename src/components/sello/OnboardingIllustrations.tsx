import { cn } from "@/lib/utils";

/**
 * Slide 1 Artwork: Run Your Store Effortlessly
 * Exact 3D Shopkeeper with tablet & striped awning from reference image
 */
export function ShopkeeperIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[280px] h-[250px] flex items-center justify-center select-none overflow-hidden", className)}>
      <img
        src="/slide1-art.png"
        alt="Run Your Store Effortlessly"
        className="w-full h-full object-contain pointer-events-none drop-shadow-xl animate-float"
      />
    </div>
  );
}

/**
 * Slide 2 Artwork: Faster Sales & Billing
 * Exact 3D Receipt roll with checkmark badge from reference image
 */
export function ReceiptIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[280px] h-[250px] flex items-center justify-center select-none overflow-hidden", className)}>
      <img
        src="/slide2-art.png"
        alt="Faster Sales & Billing"
        className="w-full h-full object-contain pointer-events-none drop-shadow-xl animate-float"
      />
    </div>
  );
}

/**
 * Slide 3 Artwork: Stay in Control
 * Exact 3D Inventory Boxes & Rising Analytics Chart from reference image
 */
export function AnalyticsIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[280px] h-[250px] flex items-center justify-center select-none overflow-hidden", className)}>
      <img
        src="/slide3-art.png"
        alt="Stay in Control"
        className="w-full h-full object-contain pointer-events-none drop-shadow-xl animate-float"
      />
    </div>
  );
}

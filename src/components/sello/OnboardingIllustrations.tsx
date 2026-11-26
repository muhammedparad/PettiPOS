import { cn } from "@/lib/utils";

/**
 * Slide 1 Artwork: Run Your Store Effortlessly
 * Friendly Shopkeeper with green apron, striped green shop awning, and counter/tablet
 */
export function ShopkeeperIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[280px] h-[240px] flex items-center justify-center select-none", className)}>
      {/* Background Soft Glow & Ambient Circle */}
      <div className="absolute inset-0 m-auto w-56 h-56 rounded-full bg-gradient-to-tr from-emerald-500/20 via-lime-400/10 to-transparent blur-2xl" />

      {/* Modern Stylized SVG Scene */}
      <svg viewBox="0 0 280 240" fill="none" className="w-full h-full relative z-10" xmlns="http://www.w3.org/2000/svg">
        {/* Striped Green Awning at top right */}
        <g className="animate-float" style={{ animationDelay: "200ms" }}>
          <path d="M150 40 L260 40 L250 82 C250 86 244 88 240 84 L225 72 L210 84 C206 88 200 86 200 82 L185 72 L170 84 C166 88 160 86 160 82 L150 40 Z" fill="#14532d" />
          <path d="M168 40 L195 40 L192 78 L174 78 Z" fill="#22c55e" />
          <path d="M220 40 L248 40 L240 78 L222 78 Z" fill="#22c55e" />
          {/* Awning shadow */}
          <ellipse cx="205" cy="88" rx="45" ry="6" fill="#000000" fillOpacity="0.25" />
        </g>

        {/* Floating sparkles */}
        <circle cx="75" cy="55" r="2.5" fill="#bef264" className="animate-pulse" />
        <circle cx="255" cy="115" r="3" fill="#a3e635" className="animate-pulse" />
        <path d="M225 100 L228 92 M236 104 L244 102 M232 112 L237 119" stroke="#bef264" strokeWidth="2.5" strokeLinecap="round" />

        {/* Rolling Green Hills in background */}
        <path d="M10 200 C70 170 140 190 270 165 L270 240 L10 240 Z" fill="#0c351f" />
        <path d="M20 220 C100 190 190 205 270 195 L270 240 L20 240 Z" fill="#166534" />

        {/* Shopkeeper Character (Warm, stylized vector) */}
        <g transform="translate(45, 55)">
          {/* Hair back */}
          <ellipse cx="65" cy="50" rx="30" ry="28" fill="#18181b" />

          {/* Ears */}
          <ellipse cx="38" cy="56" rx="6" ry="8" fill="#fca5a5" />
          <ellipse cx="92" cy="56" rx="6" ry="8" fill="#fca5a5" />

          {/* Face */}
          <ellipse cx="65" cy="55" rx="27" ry="29" fill="#fed7aa" />

          {/* Hair front */}
          <path d="M38 48 C42 28 65 24 85 32 C95 36 94 45 92 50 C88 42 75 36 62 40 C52 44 45 42 38 48 Z" fill="#18181b" />

          {/* Friendly Eyes */}
          <circle cx="53" cy="53" r="3.5" fill="#1c1917" />
          <circle cx="77" cy="53" r="3.5" fill="#1c1917" />
          {/* Eye light */}
          <circle cx="54.5" cy="51.5" r="1.2" fill="#ffffff" />
          <circle cx="78.5" cy="51.5" r="1.2" fill="#ffffff" />

          {/* Rosy Cheeks */}
          <ellipse cx="46" cy="61" rx="4" ry="2" fill="#f87171" fillOpacity="0.5" />
          <ellipse cx="84" cy="61" rx="4" ry="2" fill="#f87171" fillOpacity="0.5" />

          {/* Warm Smile */}
          <path d="M57 63 C61 68 69 68 73 63" stroke="#991b1b" strokeWidth="2.5" strokeLinecap="round" />

          {/* Neck */}
          <rect x="58" y="80" width="14" height="12" fill="#fed7aa" />

          {/* Orange/White Inner Shirt */}
          <path d="M38 90 L92 90 L98 145 L32 145 Z" fill="#ffffff" />

          {/* Forest Green Apron */}
          <path d="M44 92 L86 92 L89 155 L41 155 Z" fill="#14532d" />
          {/* Apron Straps */}
          <path d="M46 92 L54 86 M84 92 L76 86" stroke="#166534" strokeWidth="4" strokeLinecap="round" />
          {/* Apron Pocket */}
          <rect x="52" y="112" width="26" height="20" rx="4" fill="#166534" stroke="#22c55e" strokeWidth="1" />

          {/* Arms holding tablet */}
          <ellipse cx="34" cy="118" rx="10" ry="18" fill="#fed7aa" transform="rotate(-20 34 118)" />
          <ellipse cx="96" cy="118" rx="10" ry="18" fill="#fed7aa" transform="rotate(20 96 118)" />

          {/* Digital Tablet / POS Device */}
          <g transform="translate(42, 105)" className="animate-soft-pulse">
            <rect x="0" y="0" width="46" height="34" rx="6" fill="#092617" stroke="#34d399" strokeWidth="2" />
            {/* Screen Content - PettiPOS Logo Icon */}
            <circle cx="23" cy="17" r="9" fill="#04180d" />
            <path d="M19 15 C20 13 26 13 27 15" stroke="#a3e635" strokeWidth="2" strokeLinecap="round" />
            <path d="M19 19 C20 21 26 21 27 19" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
          </g>
        </g>
      </svg>
    </div>
  );
}

/**
 * Slide 2 Artwork: Faster Sales & Billing
 * Crisp White 3D Zigzag Receipt roll with vibrant green checkmark badge
 */
export function ReceiptIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[280px] h-[240px] flex items-center justify-center select-none", className)}>
      {/* Background Soft Glow */}
      <div className="absolute inset-0 m-auto w-56 h-56 rounded-full bg-gradient-to-tr from-emerald-600/25 via-lime-400/15 to-transparent blur-2xl" />

      <svg viewBox="0 0 280 240" fill="none" className="w-full h-full relative z-10" xmlns="http://www.w3.org/2000/svg">
        {/* Soft Background Hills */}
        <path d="M0 200 C80 160 180 190 280 170 L280 240 L0 240 Z" fill="#0c351f" />
        <path d="M10 220 C100 195 200 205 280 195 L280 240 L10 240 Z" fill="#166534" />

        {/* Ambient floating rays/sparkles */}
        <path d="M60 70 L52 64 M66 58 L68 50 M76 65 L84 62" stroke="#bef264" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="225" cy="65" r="3" fill="#a3e635" className="animate-pulse" />

        {/* 3D Slanted Receipt Card with wavy bottom */}
        <g transform="translate(85, 30)" className="animate-float">
          {/* Receipt Shadow */}
          <rect x="8" y="14" width="96" height="136" rx="14" fill="#000000" fillOpacity="0.3" filter="blur(6px)" />

          {/* Receipt Body */}
          <path
            d="M 10 14 C 10 7, 16 0, 24 0 L 88 0 C 96 0, 102 7, 102 14 L 102 128 L 94 135 L 86 128 L 78 135 L 70 128 L 62 135 L 54 128 L 46 135 L 38 128 L 30 135 L 22 128 L 14 135 L 10 131 Z"
            fill="#f8fafc"
          />

          {/* Header Badge on Receipt (PettiPOS Mini Icon) */}
          <rect x="42" y="12" width="28" height="20" rx="6" fill="#0f4226" />
          <path d="M49 20 C51 17 61 17 63 20" stroke="#a3e635" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M49 24 C51 27 61 27 63 24" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />

          {/* Printed Receipt Lines */}
          <rect x="22" y="42" width="68" height="5" rx="2.5" fill="#cbd5e1" />
          <rect x="22" y="53" width="50" height="4" rx="2" fill="#e2e8f0" />
          <rect x="22" y="63" width="60" height="4" rx="2" fill="#e2e8f0" />
          <rect x="22" y="73" width="42" height="4" rx="2" fill="#e2e8f0" />
          <line x1="22" y1="86" x2="90" y2="86" stroke="#94a3b8" strokeDasharray="3 3" strokeWidth="1.5" />
          <rect x="22" y="94" width="30" height="5" rx="2.5" fill="#94a3b8" />
          <rect x="68" y="93" width="22" height="7" rx="3.5" fill="#0f4226" />

          {/* Floating 3D Checkmark Pill */}
          <g transform="translate(68, 74)" className="animate-bump">
            {/* Pill Shadow */}
            <circle cx="24" cy="24" r="23" fill="#000000" fillOpacity="0.25" filter="blur(4px)" />
            {/* Pill Gradient Body */}
            <circle cx="24" cy="24" r="22" fill="url(#green_check_gradient)" />
            {/* Check Icon */}
            <path d="M15 24 L21 30 L33 18" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>

        <defs>
          <linearGradient id="green_check_gradient" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4ade80" />
            <stop offset="1" stopColor="#15803d" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

/**
 * Slide 3 Artwork: Stay in Control
 * Stacked 3D delivery boxes with rising green analytics bar graph
 */
export function AnalyticsIllustration({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-full max-w-[280px] h-[240px] flex items-center justify-center select-none", className)}>
      {/* Background Soft Glow */}
      <div className="absolute inset-0 m-auto w-56 h-56 rounded-full bg-gradient-to-tr from-emerald-500/20 via-lime-400/20 to-transparent blur-2xl" />

      <svg viewBox="0 0 280 240" fill="none" className="w-full h-full relative z-10" xmlns="http://www.w3.org/2000/svg">
        {/* Rolling Hills in background */}
        <path d="M0 190 C70 160 170 190 280 170 L280 240 L0 240 Z" fill="#0c351f" />
        <path d="M10 215 C90 190 190 205 280 195 L280 240 L10 240 Z" fill="#166534" />

        {/* Ambient sparkles */}
        <path d="M72 80 L68 70 M80 75 L89 71" stroke="#bef264" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="230" cy="50" r="3" fill="#a3e635" className="animate-pulse" />

        {/* 3D Delivery Parcel Boxes (Left & Center) */}
        <g transform="translate(42, 95)" className="animate-float">
          {/* Box Shadow */}
          <ellipse cx="65" cy="85" rx="58" ry="12" fill="#000000" fillOpacity="0.3" filter="blur(5px)" />

          {/* Bottom Left Box */}
          <g transform="translate(0, 30)">
            {/* Front Face */}
            <path d="M 0 16 L 36 28 L 36 68 L 0 54 Z" fill="#b45309" />
            {/* Right Face */}
            <path d="M 36 28 L 74 16 L 74 54 L 36 68 Z" fill="#92400e" />
            {/* Top Face */}
            <path d="M 0 16 L 36 4 L 74 16 L 36 28 Z" fill="#d97706" />
            {/* Tape Stripe */}
            <path d="M 30 2 L 42 6 L 42 26 L 30 22 Z" fill="#fed7aa" fillOpacity="0.8" />
          </g>

          {/* Bottom Right Box */}
          <g transform="translate(56, 32)">
            {/* Front Face */}
            <path d="M 0 16 L 36 28 L 36 68 L 0 54 Z" fill="#b45309" />
            {/* Right Face */}
            <path d="M 36 28 L 74 16 L 74 54 L 36 68 Z" fill="#92400e" />
            {/* Top Face */}
            <path d="M 0 16 L 36 4 L 74 16 L 36 28 Z" fill="#d97706" />
            {/* Tape Stripe */}
            <path d="M 30 2 L 42 6 L 42 26 L 30 22 Z" fill="#fed7aa" fillOpacity="0.8" />
          </g>

          {/* Top Stacked Box */}
          <g transform="translate(28, 0)">
            {/* Front Face */}
            <path d="M 0 16 L 36 28 L 36 64 L 0 50 Z" fill="#d97706" />
            {/* Right Face */}
            <path d="M 36 28 L 72 16 L 72 50 L 36 64 Z" fill="#b45309" />
            {/* Top Face */}
            <path d="M 0 16 L 36 4 L 72 16 L 36 28 Z" fill="#f59e0b" />
            {/* Tape Stripe */}
            <path d="M 30 2 L 42 6 L 42 26 L 30 22 Z" fill="#fed7aa" fillOpacity="0.8" />
          </g>
        </g>

        {/* 3D Rising Growth Analytics Chart (Right side) */}
        <g transform="translate(175, 75)" className="animate-soft-pulse">
          {/* Card Base Panel */}
          <rect x="0" y="0" width="75" height="68" rx="12" fill="#082818" stroke="#10b981" strokeWidth="1.8" />

          {/* Rising Chart Bars */}
          {/* Bar 1 */}
          <rect x="14" y="38" width="10" height="18" rx="3" fill="#15803d" />
          {/* Bar 2 */}
          <rect x="30" y="26" width="10" height="30" rx="3" fill="#22c55e" />
          {/* Bar 3 */}
          <rect x="46" y="14" width="10" height="42" rx="3" fill="#a3e635" />

          {/* Growth Trend Arrow */}
          <path d="M12 32 C26 24 38 18 56 10" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M50 8 L58 10 L56 18" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </svg>
    </div>
  );
}

import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ScanLine,
  Package,
  Receipt,
  Users,
  Menu,
  WifiOff,
  HardDriveDownload,
  LayoutDashboard,
  RefreshCw,
  Smartphone,
} from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { useAccountContext, useEntitlements, useSession } from "@/lib/hooks/queries";
import { usePwaInstall } from "@/lib/hooks/use-pwa-install";
import { useOffline } from "@/lib/state/offline";
import { cn } from "@/lib/utils";
import { LaunchIntroGate } from "./LaunchIntro";
import { Logo, LogoMark } from "./Logo";

const nav = [
  { to: "/dashboard", label: "Dashboard", mobileLabel: "Home", icon: LayoutDashboard },
  { to: "/sell", label: "Sell", mobileLabel: "Sell", icon: ScanLine },
  { to: "/products", label: "Products", mobileLabel: "Products", icon: Package },
  { to: "/sales", label: "Sales", mobileLabel: "Sales", icon: Receipt },
  { to: "/customers", label: "Customers", mobileLabel: "Customers", icon: Users },
  { to: "/more", label: "More", mobileLabel: "More", icon: Menu },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { status, user, shop, error, refetch } = useSession();
  const {
    data: accountCtx,
    refetch: refetchAccountCtx,
    isFetching: fetchingAccountCtx,
  } = useAccountContext(status !== "signedOut" && status !== "loading");
  const isPendingApproval =
    accountCtx?.profile.approvalStatus === "pending" && !accountCtx.profile.isSuperAdmin;
  const entitlements = useEntitlements();
  const { online, pending, syncing, syncNow } = useOffline();
  const { canShowBanner, hasNativePrompt, installing, triggerInstall, dismissLater } =
    usePwaInstall();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });

  // UX redirect only — every server function independently requires a valid session, approval, and shop.
  useEffect(() => {
    if (status === "signedOut") {
      navigate({ to: "/signin" });
      return;
    }
    if (accountCtx) {
      const approval = accountCtx.profile.approvalStatus;
      if (approval === "rejected" || approval === "suspended") {
        navigate({ to: "/account-status" });
        return;
      }
      const subStatus = accountCtx.subscription?.status;
      if (
        (subStatus === "expired" || subStatus === "suspended" || subStatus === "cancelled") &&
        path !== "/subscription"
      ) {
        navigate({ to: "/account-status" });
        return;
      }
    }
    if (status === "needsShop") navigate({ to: "/setup" });
  }, [status, accountCtx, navigate, path]);

  if (status === "error" && !user) {
    return (
      <div className="grid min-h-screen place-items-center bg-background">
        <EmptyState
          icon={WifiOff}
          title="Can't reach PettiPOS"
          text={errorMessage(error)}
          action={<Button onClick={() => refetch()}>Try again</Button>}
        />
      </div>
    );
  }
  if (status !== "ready" || !user || !shop) return <div className="min-h-screen bg-background" />;
  const waiting = pending.length;

  return (
    <div className="flex min-h-screen bg-background">
      <LaunchIntroGate />
      {/* Tablet rail + desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-sidebar print:hidden md:flex md:w-20 lg:w-60">
        <div className="flex h-16 items-center px-5 lg:px-5">
          <LogoMark className="lg:hidden" />
          <Logo theme="light" className="hidden lg:flex" />
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3 py-2">
          {nav.map((n) => {
            const active = path.startsWith(n.to);
            const primary = n.to === "/sell";
            return (
              <Link
                key={n.to}
                to={n.to}
                title={n.label}
                className={cn(
                  "press flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground",
                  "md:flex-col md:gap-1 md:py-2.5 md:text-[11px] lg:flex-row lg:gap-3 lg:text-sm",
                  active &&
                    "bg-accent text-accent-foreground hover:bg-accent hover:text-accent-foreground",
                  primary && !active && "text-foreground",
                )}
              >
                <n.icon className="size-5 shrink-0" strokeWidth={active ? 2.4 : 2} />
                <span>{n.label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="hidden border-t border-border p-4 lg:block">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold">{shop.name}</p>
            <Link
              to="/subscription"
              className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-foreground hover:bg-accent"
            >
              {entitlements.planName}
            </Link>
          </div>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          {entitlements.storageMode === "local" ? (
            <p className="mt-1 truncate text-xs text-amber-700">Local device storage</p>
          ) : (
            (!online || waiting > 0) && (
              <p className="truncate text-xs text-muted-foreground">
                {[
                  !online && "Offline",
                  waiting > 0 && `${waiting} sale${waiting > 1 ? "s" : ""} waiting to sync`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )
          )}
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col pb-16 md:pb-0">
        {canShowBanner && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-200 bg-purple-50/95 px-4 py-2 text-xs text-purple-950 print:hidden md:px-8">
            <span className="flex items-center gap-2 font-medium">
              <Smartphone className="size-3.5 shrink-0 text-[#6302D1]" />
              Install PettiPOS app on this device for quick counter launch.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={installing}
                onClick={async () => {
                  const res = await triggerInstall();
                  if (res === "unavailable") {
                    toast.info(
                      hasNativePrompt
                        ? "Install prompt dismissed."
                        : "Open your browser menu and choose Install App or Add to Home Screen.",
                    );
                  }
                }}
                className="rounded-full bg-[#6302D1] px-3 py-1 font-semibold text-white hover:bg-[#5102ad] disabled:opacity-50 cursor-pointer"
              >
                {installing ? "Installing…" : "Install"}
              </button>
              <button
                type="button"
                onClick={dismissLater}
                className="rounded-full px-2.5 py-1 font-medium text-purple-900/75 hover:bg-purple-200/60 cursor-pointer"
              >
                Later
              </button>
            </div>
          </div>
        )}
        {!online && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50/95 px-4 py-2 text-xs text-rose-950 print:hidden md:px-8">
            <span className="flex items-center gap-2 font-medium">
              <WifiOff className="size-3.5 shrink-0 text-rose-700" />
              <strong>Connection lost</strong> — Some features may be unavailable. Your current
              screen remains available.
            </span>
            {pending.length > 0 && (
              <span className="font-semibold tabular">{pending.length} queued offline</span>
            )}
          </div>
        )}
        {online && pending.length > 0 && entitlements.cloudSync && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-purple-200 bg-purple-50/90 px-4 py-2 text-xs text-purple-950 print:hidden md:px-8">
            <span className="flex items-center gap-2 font-medium">
              <RefreshCw
                className={cn("size-3.5 shrink-0 text-[#6302D1]", syncing && "animate-spin")}
              />
              {syncing
                ? `Syncing ${pending.length} offline sale${pending.length > 1 ? "s" : ""}…`
                : `${pending.length} local offline sale${pending.length > 1 ? "s" : ""} waiting to sync`}
            </span>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncNow()}
              className="font-semibold text-[#6302D1] underline underline-offset-2 hover:text-purple-950 disabled:opacity-50"
            >
              Sync now
            </button>
          </div>
        )}
        {isPendingApproval && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-amber-50/95 px-4 py-2.5 text-xs text-amber-950 print:hidden md:px-8">
            <div className="flex flex-col gap-1">
              <span className="font-semibold">Waiting for admin approval — Preview Mode</span>
              <span className="text-amber-900/85">
                Your account isn&apos;t approved by an admin yet. Explore the app and install it on
                your device now; changes stay on this device until approved.
              </span>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-medium">
                <span className="text-amber-900/75">Quick guide:</span>
                <Link to="/products" className="text-[#6302D1] underline underline-offset-2">
                  1. Add Products
                </Link>
                <span className="text-amber-400">·</span>
                <Link to="/sell" className="text-[#6302D1] underline underline-offset-2">
                  2. Try Billing
                </Link>
                <span className="text-amber-400">·</span>
                <Link to="/dashboard" className="text-[#6302D1] underline underline-offset-2">
                  3. View Dashboard
                </Link>
                <span className="text-amber-400">·</span>
                <Link to="/install" className="text-[#6302D1] underline underline-offset-2">
                  4. Install App
                </Link>
              </div>
            </div>
            <button
              type="button"
              disabled={fetchingAccountCtx}
              onClick={() => void refetchAccountCtx()}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw
                className={cn("size-3.5 text-amber-700", fetchingAccountCtx && "animate-spin")}
              />
              Check Approval
            </button>
          </div>
        )}
        {!isPendingApproval && entitlements.storageMode === "local" && path !== "/subscription" && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-950 print:hidden md:px-8">
            <span className="flex items-center gap-2 font-medium">
              <HardDriveDownload className="size-3.5 shrink-0 text-amber-700" />
              Free plan uses local browser storage only (max 10 products, no cloud backup). Clearing
              browser data deletes records.
            </span>
            <Link
              to="/subscription"
              className="font-semibold text-purple-800 underline underline-offset-2 hover:text-purple-950"
            >
              Upgrade to Cloud
            </Link>
          </div>
        )}
        {children}
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden md:hidden">
        {nav.map((n) => {
          const active = path.startsWith(n.to);
          return (
            <Link
              key={n.to}
              to={n.to}
              className={cn(
                "press flex h-16 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-medium text-muted-foreground",
                active && "text-accent-foreground",
              )}
            >
              <span
                className={cn(
                  "grid h-7 w-10 place-items-center rounded-full",
                  active && "bg-accent",
                )}
              >
                <n.icon className="size-4.5" strokeWidth={active ? 2.4 : 2} />
              </span>
              <span className="truncate max-w-full">{n.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string | undefined;
  action?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur print:hidden md:px-8">
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold tracking-tight md:text-xl">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: React.ComponentType<{ className?: string | undefined }>;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center animate-rise">
      <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
        <Icon className="size-6" />
      </div>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

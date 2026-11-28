import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  BarChart3,
  ChevronRight,
  CircleHelp,
  CloudOff,
  Crown,
  Info,
  Languages,
  Loader2,
  LogOut,
  Sparkles,
  Store,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/sello/AppShell";
import { Field } from "@/components/sello/AuthLayout";
import { Segmented, ToggleRow } from "@/components/sello/Choice";
import { LogoMark } from "@/components/sello/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CollectMethod, PaymentMethod, Shop } from "@/lib/domain/types";
import { errorMessage, fieldOf } from "@/lib/errors";
import { qk, useDailySummary, useEntitlements, useMoney, useSession } from "@/lib/hooks/queries";
import { getKV } from "@/lib/offline/kv";
import { clearShopCache } from "@/lib/offline/catalog-cache";
import { paymentLabel, receiptNumber } from "@/lib/receipt/document";
import { authService, settingsService, type ShopPatch } from "@/lib/services";
import { useCart } from "@/lib/state/cart";
import { useOffline } from "@/lib/state/offline";

export const Route = createFileRoute("/more")({
  head: () => ({
    meta: [
      { title: "More — PettiPOS" },
      { name: "description", content: "Daily summary, shop settings, help and account." },
      { property: "og:title", content: "More — PettiPOS" },
      { property: "og:description", content: "Daily summary, shop settings, help and account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <AppShell>
      <More />
    </AppShell>
  ),
});

type View = "menu" | "summary" | "shop" | "language" | "help" | "about" | "account" | "offline";

const offlineItem: { id: View; label: string; icon: React.ComponentType<{ className?: string }> } =
  { id: "offline", label: "Offline sales", icon: CloudOff };
const items: { id: View; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "summary", label: "Daily summary", icon: BarChart3 },
  { id: "shop", label: "Shop & settings", icon: Store },
  { id: "language", label: "Language", icon: Languages },
  { id: "account", label: "Account", icon: UserRound },
  { id: "help", label: "Help", icon: CircleHelp },
  { id: "about", label: "About PettiPOS", icon: Info },
];

function More() {
  const [view, setView] = useState<View>("menu");
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const { shop } = useSession();
  const entitlements = useEntitlements();
  const { pending } = useOffline();
  const { clearCart } = useCart();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const menu = pending.length && entitlements.cloudSync ? [offlineItem, ...items] : items;
  const title = [offlineItem, ...items].find((i) => i.id === view)?.label ?? "More";

  const signOut = async () => {
    setSigningOut(true);
    try {
      await authService.signOut();
    } catch (e) {
      toast.error(errorMessage(e));
      setSigningOut(false);
      return;
    }
    clearCart();
    if (shop) await clearShopCache(getKV(), shop.id).catch(() => undefined);
    qc.clear();
    qc.setQueryData(qk.session, { user: null, membership: null });
    navigate({ to: "/" });
  };

  return (
    <>
      <PageHeader
        title={title}
        action={
          view !== "menu" && (
            <Button variant="ghost" onClick={() => setView("menu")}>
              <ArrowLeft />
              Back
            </Button>
          )
        }
      />
      <div className="mx-auto w-full max-w-2xl p-4 md:p-8">
        {view === "menu" && (
          <div className="space-y-4 animate-rise">
            <button
              type="button"
              onClick={() => navigate({ to: "/subscription" })}
              className="flex w-full items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-4 text-left hover:bg-secondary/60 transition-colors"
            >
              <Crown className="size-5 text-[#6302D1]" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Plan & Subscription</p>
                <p className="text-xs text-muted-foreground">
                  {entitlements.planName} ·{" "}
                  {entitlements.storageMode === "local"
                    ? "Local browser storage (max 10 products)"
                    : "Cloud sync active"}
                </p>
              </div>
              <ChevronRight className="size-4 text-muted-foreground" />
            </button>
            <button
              type="button"
              onClick={() => navigate({ to: entitlements.loyalty ? "/business" : "/subscription" })}
              className="flex w-full items-center gap-3 rounded-2xl border border-purple-200 bg-purple-50/70 px-4 py-4 text-left hover:bg-purple-100/70 transition-colors"
            >
              <Sparkles className="size-5 text-[#6302D1]" />
              <div className="min-w-0 flex-1">
                <span className="font-semibold text-purple-950">Business & Loyalty</span>
                {!entitlements.loyalty && (
                  <p className="text-xs text-[#6302D1]">Available on Business plan (₹799/mo)</p>
                )}
              </div>
              <ChevronRight className="size-4 text-[#6302D1]" />
            </button>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {menu.map((i) => (
                <li key={i.id}>
                  <button
                    onClick={() => setView(i.id)}
                    className="flex w-full items-center gap-3 px-4 py-4 text-left hover:bg-secondary/60"
                  >
                    <i.icon className="size-5 text-muted-foreground" />
                    <span className="flex-1 font-medium">{i.label}</span>
                    {i.id === "offline" && (
                      <span className="text-sm text-muted-foreground tabular">
                        {pending.length}
                      </span>
                    )}
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
            {confirmOut ? (
              <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 animate-rise">
                <p className="font-medium">Log out of PettiPOS?</p>
                {pending.length > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {pending.length} offline sale{pending.length > 1 ? "s are" : " is"} still
                    waiting to sync. {pending.length > 1 ? "They stay" : "It stays"} on this device
                    and will sync when you sign in again.
                  </p>
                )}
                <div className="flex gap-2">
                  <Button variant="ghost" className="flex-1" onClick={() => setConfirmOut(false)}>
                    Cancel
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1"
                    disabled={signingOut}
                    onClick={() => void signOut()}
                  >
                    {signingOut && <Loader2 className="animate-spin" />}Log out
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="outline"
                size="xl"
                className="w-full text-destructive hover:text-destructive"
                onClick={() => setConfirmOut(true)}
              >
                <LogOut />
                Log out
              </Button>
            )}
          </div>
        )}
        {view === "summary" && <Summary />}
        {view === "shop" && <ShopSettings />}
        {view === "language" && <LanguageSettings />}
        {view === "account" && <Account />}
        {view === "offline" && <OfflineSales />}
        {view === "help" && (
          <div className="space-y-3 animate-rise">
            {[
              [
                "How do I make a sale?",
                "Open Sell, tap products to add them, then tap Checkout, choose a payment method and Complete sale.",
              ],
              [
                "How do I share a receipt?",
                "After a sale, tap WhatsApp, QR, PDF or Print. You can also reopen any receipt from Sales.",
              ],
              [
                "How do I refund a sale?",
                "Open Sales, tap the sale and choose Refund sale. It stays in history, marked as refunded.",
              ],
              [
                "Do I need barcodes or stock?",
                "No. Both are optional. Turn them on in Shop & settings if you want them.",
              ],
            ].map(([q, a]) => (
              <details key={q} className="group rounded-2xl border border-border bg-surface p-4">
                <summary className="cursor-pointer list-none font-medium">{q}</summary>
                <p className="mt-2 text-sm text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        )}
        {view === "about" && (
          <div className="flex flex-col items-center py-10 text-center animate-rise">
            <LogoMark className="size-14 rounded-2xl" />
            <p className="mt-4 text-xl font-bold">PettiPOS</p>
            <p className="text-muted-foreground">Sell. Done.</p>
            <p className="mt-6 max-w-sm text-sm text-muted-foreground">
              The simplest point of sale for small retail shops. A Digital Petti product.
            </p>
            <p className="mt-2 text-xs text-muted-foreground">Version 1.0</p>
          </div>
        )}
      </div>
    </>
  );
}

function Summary() {
  const m = useMoney();
  const summary = useDailySummary();
  const d = summary.data;
  if (!d) {
    return summary.error ? (
      <div className="space-y-3 animate-rise">
        <p className="text-sm text-destructive">{errorMessage(summary.error)}</p>
        <Button variant="outline" onClick={() => summary.refetch()}>
          Try again
        </Button>
      </div>
    ) : (
      <div className="flex justify-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }
  const total = d.totalSales;
  const by: Record<PaymentMethod, number> = {
    cash: d.cash,
    upi: d.upi,
    card: d.card,
    credit: d.credit,
  };
  const dateLabel = new Date(`${d.date}T12:00:00`).toLocaleDateString("en-IN", {
    dateStyle: "full",
  });
  return (
    <div className="space-y-4 animate-rise">
      <div className="rounded-2xl border border-border bg-surface p-6">
        <p className="text-sm text-muted-foreground">{dateLabel}</p>
        <p className="mt-2 text-4xl font-bold tracking-tight tabular">{m(total)}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {d.salesCount} sales · {d.itemsSold} items
          {d.salesCount ? ` · avg ${m(Math.round(total / d.salesCount))}` : ""}
        </p>
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
        {(Object.keys(paymentLabel) as PaymentMethod[]).map((p) => (
          <li key={p} className="flex justify-between px-4 py-3.5">
            <span>{paymentLabel[p]}</span>
            <span className="font-semibold tabular">{m(by[p])}</span>
          </li>
        ))}
        {d.collected > 0 && (
          <li className="flex justify-between px-4 py-3.5">
            <span className="text-muted-foreground">Incl. credit collected from earlier sales</span>
            <span className="font-semibold tabular">{m(d.collected)}</span>
          </li>
        )}
        {d.refunds > 0 && (
          <li className="flex justify-between px-4 py-3.5">
            <span>Refunds{d.refundCount ? ` (${d.refundCount})` : ""}</span>
            <span className="font-semibold tabular text-destructive">−{m(d.refunds)}</span>
          </li>
        )}
        {d.outstandingTotal > 0 && (
          <li className="flex justify-between px-4 py-3.5">
            <span>Total outstanding credit</span>
            <span className="font-semibold tabular">{m(d.outstandingTotal)}</span>
          </li>
        )}
      </ul>
    </div>
  );
}

function useSaveShop() {
  const { setSession, user, membership } = useSession();
  const [saving, setSaving] = useState(false);
  const save = async (patch: ShopPatch, success: string) => {
    if (saving) return false;
    setSaving(true);
    try {
      const shop = await settingsService.update(patch);
      if (user && membership) setSession({ user, membership: { ...membership, shop } });
      toast.success(success);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return fieldOf(e) ?? false;
    } finally {
      setSaving(false);
    }
  };
  return { save, saving };
}

function ShopSettings() {
  const { shop } = useSession();
  const { save, saving } = useSaveShop();
  const [s, setS] = useState<Shop>(shop!);
  const footer = s.receiptSettings?.footer ?? "";
  return (
    <form
      className="space-y-5 animate-rise"
      onSubmit={(e) => {
        e.preventDefault();
        if (!s.name.trim()) return;
        void save(
          {
            name: s.name.trim(),
            phone: s.phone?.trim() || null,
            currency: s.currency,
            trackStock: s.trackStock,
            useBarcode: s.useBarcode,
            defaultPayment: s.defaultPayment,
            receiptSettings: {
              ...(footer.trim() ? { footer: footer.trim() } : {}),
              showPhone: s.receiptSettings?.showPhone !== false,
            },
          },
          "Shop updated",
        );
      }}
    >
      <Field label="Shop name">
        <Input
          value={s.name}
          maxLength={80}
          onChange={(e) => setS({ ...s, name: e.target.value })}
        />
      </Field>
      <Field label="Phone" hint="Optional — shown on receipts">
        <Input
          inputMode="tel"
          value={s.phone ?? ""}
          maxLength={20}
          onChange={(e) => setS({ ...s, phone: e.target.value })}
          placeholder="98470 12345"
        />
      </Field>
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Currency</span>
        <Segmented
          value={s.currency}
          onChange={(currency) => setS({ ...s, currency })}
          options={[
            { value: "INR", label: "₹ INR" },
            { value: "USD", label: "$ USD" },
            { value: "AED", label: "AED" },
            { value: "EUR", label: "€ EUR" },
          ]}
        />
      </div>
      <div className="space-y-1.5">
        <span className="text-sm font-medium">Default payment</span>
        <Segmented<CollectMethod>
          value={s.defaultPayment}
          onChange={(defaultPayment) => setS({ ...s, defaultPayment })}
          options={[
            { value: "cash", label: "Cash" },
            { value: "upi", label: "UPI" },
            { value: "card", label: "Card" },
          ]}
        />
      </div>
      <ToggleRow
        title="Track stock"
        text="Show stock counts and reduce them after each sale."
        checked={s.trackStock}
        onChange={(trackStock) => setS({ ...s, trackStock })}
      />
      <ToggleRow
        title="Use barcode scanner"
        text="Show a scan button on the Sell screen."
        checked={s.useBarcode}
        onChange={(useBarcode) => setS({ ...s, useBarcode })}
      />
      <Field label="Receipt message" hint="Optional — printed at the bottom of every receipt">
        <Input
          value={footer}
          maxLength={120}
          onChange={(e) =>
            setS({ ...s, receiptSettings: { ...s.receiptSettings, footer: e.target.value } })
          }
          placeholder="Thank you for shopping with us"
        />
      </Field>
      <Button type="submit" size="xl" className="w-full" disabled={!s.name.trim() || saving}>
        {saving && <Loader2 className="animate-spin" />}Save
      </Button>
    </form>
  );
}

function LanguageSettings() {
  const { shop } = useSession();
  const { save } = useSaveShop();
  return (
    <div className="space-y-3 animate-rise">
      <Segmented
        className="!grid-cols-1"
        value={shop!.language}
        onChange={(language) => {
          void save({ language }, `Language set to ${language}`);
        }}
        options={[
          { value: "English", label: "English" },
          { value: "Malayalam", label: "മലയാളം · Malayalam" },
          { value: "Hindi", label: "हिन्दी · Hindi" },
        ]}
      />
    </div>
  );
}

function Account() {
  const { user, setSession } = useSession();
  const [u, setU] = useState({ name: user!.name, email: user!.email });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  return (
    <form
      className="space-y-5 animate-rise"
      onSubmit={async (e) => {
        e.preventDefault();
        if (saving) return;
        setSaving(true);
        setErrors({});
        try {
          const r = await authService.updateAccount(u);
          setSession(r.session);
          toast.success(
            r.emailChangePending
              ? `Check ${u.email} to confirm your new email address`
              : "Account updated",
          );
        } catch (err) {
          const f = fieldOf(err);
          if (f === "name" || f === "email") setErrors({ [f]: errorMessage(err) });
          else toast.error(errorMessage(err));
        } finally {
          setSaving(false);
        }
      }}
    >
      <Field label="Name" error={errors.name}>
        <Input
          value={u.name}
          maxLength={80}
          onChange={(e) => setU({ ...u, name: e.target.value })}
        />
      </Field>
      <Field
        label="Email"
        error={errors.email}
        hint={user?.pendingEmail ? `Waiting for you to confirm ${user.pendingEmail}` : undefined}
      >
        <Input
          type="email"
          value={u.email}
          onChange={(e) => setU({ ...u, email: e.target.value })}
        />
      </Field>
      <Button type="submit" size="xl" className="w-full" disabled={saving}>
        {saving && <Loader2 className="animate-spin" />}Save
      </Button>
    </form>
  );
}

function OfflineSales() {
  const m = useMoney();
  const { pending, online, syncing, syncNow, resolve, discard } = useOffline();
  const [confirm, setConfirm] = useState<string | null>(null);
  if (!pending.length)
    return (
      <p className="text-sm text-muted-foreground animate-rise">All offline sales have synced.</p>
    );
  return (
    <div className="space-y-4 animate-rise">
      <p className="text-sm text-muted-foreground">
        These sales were recorded without a connection and are saved on this device. They sync
        automatically when you're online.
      </p>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {pending.map((p) => (
          <li key={p.id} className="space-y-3 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">
                  Sale {receiptNumber(p.preview)}{" "}
                  <span className="font-normal text-muted-foreground">
                    · {p.preview.customer?.name ?? "Walk-in"}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(p.createdAt).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  · {paymentLabel[p.preview.payment]}
                </p>
              </div>
              <span className="font-semibold tabular">{m(p.preview.total)}</span>
            </div>
            {p.status === "conflict" && (
              <div className="space-y-2 rounded-xl border border-destructive/30 p-3">
                <p className="text-sm text-destructive">
                  {p.lastError?.message ?? "This sale needs attention."}
                </p>
                {confirm === p.id ? (
                  <div className="flex gap-2">
                    <Button variant="ghost" className="flex-1" onClick={() => setConfirm(null)}>
                      Keep
                    </Button>
                    <Button
                      variant="destructive"
                      className="flex-1"
                      onClick={() => void discard(p.id)}
                    >
                      Discard sale
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      disabled={syncing || !online}
                      onClick={() => void resolve(p.id, "force")}
                    >
                      Sync anyway
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={syncing || !online}
                      onClick={() => void resolve(p.id, "retry")}
                    >
                      Retry
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setConfirm(p.id)}
                    >
                      Discard
                    </Button>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  “Sync anyway” records the sale at today's prices even if stock is short; it is
                  noted in the audit log.
                </p>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Button
        variant="outline"
        size="xl"
        className="w-full"
        disabled={syncing || !online}
        onClick={() => void syncNow()}
      >
        {syncing && <Loader2 className="animate-spin" />}
        {online ? "Sync now" : "Waiting for connection"}
      </Button>
    </div>
  );
}

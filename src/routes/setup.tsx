import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/sello/AuthLayout";
import { Logo } from "@/components/sello/Logo";
import { Segmented, ToggleRow } from "@/components/sello/Choice";
import { errorMessage, fieldOf } from "@/lib/errors";
import { useAccountContext, useSession } from "@/lib/hooks/queries";
import { parseAmount } from "@/lib/money";
import { productService, shopService } from "@/lib/services";
import { cn } from "@/lib/utils";

type ShopForm = {
  name: string;
  shopType:
    | "retail"
    | "grocery"
    | "clothing"
    | "electronics"
    | "pharmacy"
    | "stationery"
    | "footwear"
    | "other";
  currency: string;
  language: string;
  trackStock: boolean;
  useBarcode: boolean;
};

const DRAFT_KEY = "pettipos_setup_draft";

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
  } catch {
    return "Asia/Kolkata";
  }
};

export const Route = createFileRoute("/setup")({
  head: () => ({
    meta: [
      { title: "Set up your shop — PettiPOS" },
      { name: "description", content: "Name your shop and choose a few preferences." },
      { property: "og:title", content: "Set up your shop — PettiPOS" },
      { property: "og:description", content: "Get your shop ready to sell in a few taps." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Setup,
});

const steps = ["Shop", "Preferences", "First product"];

function loadDraft(): {
  step: number;
  shop: ShopForm;
  prod: { name: string; price: string };
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function Setup() {
  const { status, setSession, user } = useSession();
  const { data: accountCtx } = useAccountContext(status !== "signedOut" && status !== "loading");
  const navigate = useNavigate();
  const draft = loadDraft();
  const [step, setStep] = useState(draft?.step ?? 0);
  const [shop, setShop] = useState<ShopForm>(
    draft?.shop ?? {
      name: "",
      shopType: "retail",
      currency: "INR",
      language: "English",
      trackStock: false,
      useBarcode: false,
    },
  );
  const [nameErr, setNameErr] = useState("");
  const [prod, setProd] = useState(draft?.prod ?? { name: "", price: "" });
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  // Persist setup progress so users can resume incomplete setup
  useEffect(() => {
    if (done || typeof window === "undefined") return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ step, shop, prod }));
    } catch {
      // ignore
    }
  }, [step, shop, prod, done]);

  useEffect(() => {
    if (status === "signedOut") {
      navigate({ to: "/signin" });
      return;
    }
    if (accountCtx) {
      const ap = accountCtx.profile.approvalStatus;
      if (ap === "pending" && !accountCtx.profile.isSuperAdmin) {
        navigate({ to: "/pending" });
        return;
      }
      if (ap === "rejected" || ap === "suspended") {
        navigate({ to: "/account-status" });
        return;
      }
    }
    if (status === "ready" && !done && !busy) navigate({ to: "/sell" });
  }, [status, accountCtx, done, busy, navigate]);

  const finish = async (withProduct: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const membership = await shopService.create({
        ...shop,
        name: shop.name.trim(),
        timezone: browserTimeZone(),
      });
      const price = parseAmount(prod.price);
      if (withProduct && prod.name.trim() && price && price > 0) {
        try {
          await productService.save({ product: { name: prod.name.trim(), price } });
        } catch (e) {
          toast.error(`Shop created, but the product wasn't saved: ${errorMessage(e)}`);
        }
      }
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      setDone(true);
      if (user) setSession({ user, membership });
    } catch (e) {
      if (fieldOf(e) === "name") {
        setNameErr(errorMessage(e));
        setStep(0);
      } else toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6">
        <div className="flex max-w-sm flex-col items-center text-center">
          <div className="grid size-16 place-items-center rounded-full bg-primary text-primary-foreground animate-pop">
            <Check className="size-8" strokeWidth={3} />
          </div>
          <h1 className="mt-6 text-2xl font-semibold tracking-tight animate-rise">
            {shop.name} is ready
          </h1>
          <p className="mt-2 text-muted-foreground animate-rise">
            Next, choose how you want to launch PettiPOS.
          </p>
          <Button size="xl" className="mt-8 w-full" onClick={() => navigate({ to: "/install" })}>
            Continue
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <div className="flex items-center justify-between px-6 py-5">
        <Logo theme="light" />
        <span className="text-sm text-muted-foreground">Step {step + 1} of 3</span>
      </div>
      <div className="mx-auto w-full max-w-md flex-1 px-5 pb-10">
        <div className="mb-8 flex gap-1.5">
          {steps.map((s, i) => (
            <div
              key={s}
              className={cn(
                "h-1 flex-1 rounded-full transition-colors",
                i <= step ? "bg-primary" : "bg-border",
              )}
            />
          ))}
        </div>

        {step === 0 && (
          <form
            key="s0"
            className="space-y-5 animate-rise"
            onSubmit={(e) => {
              e.preventDefault();
              if (!shop.name.trim()) return setNameErr("Enter your shop name");
              setStep(1);
            }}
          >
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Tell us about your shop</h1>
              <p className="mt-1 text-sm text-muted-foreground">You can change this later.</p>
            </div>
            <Field label="Shop name" error={nameErr}>
              <Input
                autoFocus
                value={shop.name}
                onChange={(e) => {
                  setShop({ ...shop, name: e.target.value });
                  setNameErr("");
                }}
                placeholder="e.g. Trend Wear"
              />
            </Field>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Shop type</span>
              <Segmented
                value={shop.shopType}
                onChange={(shopType) => setShop({ ...shop, shopType })}
                options={[
                  { value: "retail", label: "Retail" },
                  { value: "grocery", label: "Grocery" },
                  { value: "clothing", label: "Clothing" },
                  { value: "other", label: "Other" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Currency</span>
              <Segmented
                value={shop.currency}
                onChange={(currency) => setShop({ ...shop, currency })}
                options={[
                  { value: "INR", label: "₹ INR" },
                  { value: "USD", label: "$ USD" },
                  { value: "AED", label: "AED" },
                  { value: "EUR", label: "€ EUR" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">Language</span>
              <Segmented
                value={shop.language}
                onChange={(language) => setShop({ ...shop, language })}
                options={[
                  { value: "English", label: "English" },
                  { value: "Malayalam", label: "മലയാളം" },
                  { value: "Hindi", label: "हिन्दी" },
                ]}
              />
            </div>
            <Button type="submit" size="xl" className="w-full">
              Continue
            </Button>
          </form>
        )}

        {step === 1 && (
          <div key="s1" className="space-y-5 animate-rise">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">A few preferences</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Both are optional. Keep them off to stay simple.
              </p>
            </div>
            <ToggleRow
              title="Track stock"
              text="Show stock counts and reduce them after each sale."
              checked={shop.trackStock}
              onChange={(trackStock) => setShop({ ...shop, trackStock })}
            />
            <ToggleRow
              title="Use barcode scanner"
              text="Show a scan button on the Sell screen."
              checked={shop.useBarcode}
              onChange={(useBarcode) => setShop({ ...shop, useBarcode })}
            />
            <div className="flex gap-3">
              <Button variant="outline" size="xl" onClick={() => setStep(0)}>
                <ArrowLeft />
              </Button>
              <Button size="xl" className="flex-1" onClick={() => setStep(2)}>
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <form
            key="s2"
            className="space-y-5 animate-rise"
            onSubmit={(e) => {
              e.preventDefault();
              finish(true);
            }}
          >
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">Add your first product</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Optional — you can skip and add products later.
              </p>
            </div>
            <Field label="Product name">
              <Input
                autoFocus
                value={prod.name}
                onChange={(e) => setProd({ ...prod, name: e.target.value })}
                placeholder="e.g. Cotton T-Shirt"
              />
            </Field>
            <Field label="Selling price">
              <Input
                type="number"
                inputMode="decimal"
                value={prod.price}
                onChange={(e) => setProd({ ...prod, price: e.target.value })}
                placeholder="499"
              />
            </Field>
            <div className="flex gap-3">
              <Button type="button" variant="outline" size="xl" onClick={() => setStep(1)}>
                <ArrowLeft />
              </Button>
              <Button type="submit" size="xl" className="flex-1" disabled={busy}>
                {busy && <Loader2 className="animate-spin" />}Finish setup
              </Button>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="w-full"
              disabled={busy}
              onClick={() => finish(false)}
            >
              Skip for now
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}

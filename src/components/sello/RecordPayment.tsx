import { useState } from "react";
import { HandCoins, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { CollectMethod } from "@/lib/domain/types";
import { errorMessage } from "@/lib/errors";
import { useMoney } from "@/lib/hooks/queries";
import { amountChars, parseAmount } from "@/lib/money";
import { paymentLabel } from "@/lib/receipt/document";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const chip = (on: boolean) =>
  cn(
    "press h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium",
    on
      ? "border-foreground bg-foreground text-background"
      : "border-border bg-surface text-muted-foreground hover:text-foreground",
  );

/** Records money received against an outstanding (credit) balance. */
export function RecordPayment({
  due,
  onSubmit,
  defaultMethod = "cash",
}: {
  due: number;
  onSubmit: (amount: number, method: CollectMethod) => Promise<void>;
  defaultMethod?: CollectMethod;
}) {
  const m = useMoney();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<CollectMethod>(defaultMethod);
  const [busy, setBusy] = useState(false);
  const value = parseAmount(amount);
  const invalid = !value || value <= 0 || value > due;

  if (!open) {
    return (
      <Button
        variant="outline"
        className="w-full"
        onClick={() => {
          setAmount(String(due));
          setOpen(true);
        }}
      >
        <HandCoins />
        Record payment
      </Button>
    );
  }
  return (
    <form
      className="space-y-2 rounded-xl border border-border p-3 animate-rise"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid || busy) return;
        setBusy(true);
        try {
          await onSubmit(value!, method);
          setOpen(false);
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm font-medium">
        Payment received <span className="font-normal text-muted-foreground">· {m(due)} due</span>
      </p>
      <Input
        autoFocus
        inputMode="decimal"
        value={amount}
        onChange={(e) => setAmount(amountChars(e.target.value))}
        placeholder={String(due)}
        aria-label="Amount received"
      />
      {value !== null && value > due && (
        <p className="text-xs text-destructive">That's more than the {m(due)} due.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {(["cash", "upi", "card"] as const).map((p) => (
          <button type="button" key={p} onClick={() => setMethod(p)} className={chip(method === p)}>
            {paymentLabel[p]}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="ghost" className="flex-1" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="submit" className="flex-1" disabled={invalid || busy}>
          {busy && <Loader2 className="animate-spin" />}Record{" "}
          {value && !invalid ? m(value) : "payment"}
        </Button>
      </div>
    </form>
  );
}

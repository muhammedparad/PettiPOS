import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/sello/AppShell";
import { Field } from "@/components/sello/AuthLayout";
import { RecordPayment } from "@/components/sello/RecordPayment";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { phoneSchema } from "@/lib/domain/validation";
import { errorMessage, fieldOf } from "@/lib/errors";
import { invalidateAfterSale, invalidateCustomers, useCustomer, useCustomers, useMoney, useSession } from "@/lib/hooks/queries";
import { useDebounced } from "@/lib/hooks/use-debounced";
import { paymentLabel, statusLabel } from "@/lib/receipt/document";
import { customerService, paymentService } from "@/lib/services";

export const Route = createFileRoute("/customers")({
  head: () => ({
    meta: [
      { title: "Customers — PettiPOS" },
      { name: "description", content: "Your customers, their purchases and credit balances." },
      { property: "og:title", content: "Customers — PettiPOS" },
      { property: "og:description", content: "Your customers, their purchases and credit balances." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AppShell><Customers /></AppShell>,
});

type Form = { id?: string | undefined; name: string; phone: string; notes: string };

function Customers() {
  const { shop } = useSession();
  const m = useMoney();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<Form>({ name: "", phone: "", notes: "" });
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const debouncedQ = useDebounced(q.trim(), 250);
  const all = useCustomers("");
  const filtered = useCustomers(debouncedQ);
  const totalCustomers = all.data?.pages[0]?.total ?? 0;
  const list = filtered.data?.pages.flatMap((p) => p.items) ?? [];
  const detail = useCustomer(openId);
  const open = openId ? detail.data?.customer : undefined;
  const history = detail.data?.sales ?? [];
  const payments = detail.data?.payments ?? [];

  const startAdd = () => { setForm({ name: "", phone: "", notes: "" }); setErrors({}); setAdding(true); };
  const startEdit = () => { if (!open) return; setForm({ id: open.id, name: open.name, phone: open.phone ?? "", notes: open.notes ?? "" }); setErrors({}); setAdding(true); };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || saving) return;
    if (!phoneSchema.safeParse(form.phone).success) return setErrors({ phone: "Enter a valid phone number" });
    setSaving(true);
    try {
      const input = { name: form.name.trim(), ...(form.phone.trim() ? { phone: form.phone.trim() } : {}), ...(form.notes.trim() ? { notes: form.notes.trim() } : {}) };
      if (form.id) await customerService.update(form.id, input);
      else await customerService.create(input);
      await invalidateCustomers(qc);
      toast.success(form.id ? "Customer updated" : "Customer added");
      setAdding(false);
    } catch (err) {
      const f = fieldOf(err);
      if (f === "phone" || f === "name") setErrors({ [f]: errorMessage(err) });
      else toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Customers" subtitle={`${totalCustomers} customers`} action={<Button onClick={startAdd}><Plus /><span className="hidden sm:inline">Add customer</span></Button>} />
      <div className="mx-auto w-full max-w-5xl space-y-4 p-4 md:p-8">
        <div className="relative"><Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-10" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {all.isLoading || (filtered.isLoading && !filtered.data) ? (
          <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" aria-label="Loading customers" /></div>
        ) : filtered.error && !list.length ? (
          <EmptyState icon={Users} title="Couldn't load customers" text={errorMessage(filtered.error)} action={<Button variant="outline" onClick={() => filtered.refetch()}>Try again</Button>} />
        ) : totalCustomers === 0 ? (
          <EmptyState icon={Users} title="No customers yet" text="Customers are optional. Add them to track purchases and credit." action={<Button onClick={startAdd}><Plus />Add customer</Button>} />
        ) : list.length === 0 ? (
          <EmptyState icon={Search} title="No results" text={`No customer matches “${q}”.`} />
        ) : (
          <>
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
              {list.map((c) => {
                const due = c.outstanding;
                return (
                  <li key={c.id}>
                    <button onClick={() => setOpenId(c.id)} className="flex w-full items-center gap-4 px-4 py-3.5 text-left hover:bg-secondary/60">
                      <div className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground">{c.name.charAt(0)}</div>
                      <div className="min-w-0 flex-1"><p className="truncate font-medium">{c.name}</p><p className="text-xs text-muted-foreground">{c.phone ?? "No phone"}</p></div>
                      {due > 0 && <span className="text-sm font-semibold text-destructive tabular">{m(due)} due</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {filtered.hasNextPage && (
              <Button variant="outline" className="w-full" disabled={filtered.isFetchingNextPage} onClick={() => void filtered.fetchNextPage()}>
                {filtered.isFetchingNextPage && <Loader2 className="animate-spin" />}Load more
              </Button>
            )}
          </>
        )}
      </div>

      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader><SheetTitle>{form.id ? "Edit customer" : "Add customer"}</SheetTitle></SheetHeader>
          <form className="space-y-4 py-4" onSubmit={save}>
            <Field label="Name" error={errors.name}><Input autoFocus value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Customer name" /></Field>
            <Field label="Phone" error={errors.phone} hint="Optional — used to send receipts on WhatsApp"><Input inputMode="tel" value={form.phone} maxLength={20} onChange={(e) => { setForm({ ...form, phone: e.target.value }); setErrors({}); }} placeholder="98470 12345" /></Field>
            <Field label="Notes" hint="Optional"><Input value={form.notes} maxLength={500} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="e.g. Prefers UPI" /></Field>
            <Button type="submit" size="xl" className="w-full" disabled={!form.name.trim() || saving}>{saving && <Loader2 className="animate-spin" />}{form.id ? "Save changes" : "Add customer"}</Button>
          </form>
        </SheetContent>
      </Sheet>

      <Sheet open={!!openId && !adding} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader><SheetTitle>{open?.name}</SheetTitle></SheetHeader>
          {!open && detail.isLoading && <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>}
          {!open && detail.error && <p className="py-4 text-sm text-destructive">{errorMessage(detail.error)}</p>}
          {open && (
            <div className="space-y-5 py-4">
              <p className="text-sm text-muted-foreground">
                {open.phone ?? "No phone"}
                {open.notes && ` · ${open.notes}`} ·{" "}
                <button type="button" onClick={startEdit} className="font-medium text-foreground hover:underline">Edit</button>
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-secondary p-4"><p className="text-sm text-muted-foreground">Total spent</p><p className="text-lg font-semibold tabular">{m(open.totalSpent)}</p></div>
                <div className="rounded-xl bg-secondary p-4"><p className="text-sm text-muted-foreground">Outstanding</p><p className="text-lg font-semibold tabular">{m(open.outstanding)}</p></div>
              </div>
              {open.outstanding > 0 && (
                <RecordPayment due={open.outstanding} defaultMethod={shop?.defaultPayment ?? "cash"} onSubmit={async (amount, method) => {
                  await paymentService.recordForCustomer({ customerId: open.id, amount, method });
                  await invalidateAfterSale(qc);
                  toast.success(`${m(amount)} recorded for ${open.name}`);
                }} />
              )}
              <div>
                <p className="mb-2 text-sm font-medium">Purchase history</p>
                {history.length === 0 ? <p className="text-sm text-muted-foreground">No purchases yet.</p> : (
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {history.map((s) => (
                      <li key={s.id} className="flex items-center justify-between px-4 py-3 text-sm">
                        <span><span className="font-medium">#{s.number}</span><span className="block text-xs text-muted-foreground">{new Date(s.date).toLocaleDateString("en-IN", { dateStyle: "medium" })} · {paymentLabel[s.payment]}{s.status !== "completed" ? ` · ${statusLabel(s.status)}` : s.outstandingAmount > 0 ? ` · ${m(s.outstandingAmount)} due` : ""}</span></span>
                        <span className="font-semibold tabular">{m(s.total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {payments.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium">Payment history</p>
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {payments.map((p) => (
                      <li key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
                        <span><span className="font-medium">{p.kind === "refund" ? "Refund" : paymentLabel[p.method]}</span><span className="block text-xs text-muted-foreground">{new Date(p.date).toLocaleDateString("en-IN", { dateStyle: "medium" })} · Sale #{p.saleNumber}</span></span>
                        <span className="font-semibold tabular">{p.kind === "refund" ? "−" : ""}{m(p.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}

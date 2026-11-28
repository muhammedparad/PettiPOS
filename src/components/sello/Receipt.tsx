import { useState } from "react";
import { Check, FileDown, Loader2, MessageCircle, Printer, QrCode, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Sale, Shop } from "@/lib/domain/types";
import { errorMessage } from "@/lib/errors";
import { useSession } from "@/lib/hooks/queries";
import { formatQty, money } from "@/lib/money";
import {
  DEFAULT_FOOTER,
  itemLabel,
  paymentLabel,
  receiptDate,
  receiptText,
  statusLabel,
  whatsappUrl,
  type ReceiptData,
} from "@/lib/receipt/document";
import { downloadBytes, receiptPdf } from "@/lib/receipt/pdf";
import { qrDataUrl } from "@/lib/receipt/qr";
import { receiptService } from "@/lib/services";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function receiptData(sale: Sale, shop: Shop | null): ReceiptData {
  const showPhone = shop?.receiptSettings?.showPhone !== false;
  return {
    shopName: shop?.name ?? "",
    shopPhone: showPhone ? shop?.phone : undefined,
    currency: shop?.currency ?? "INR",
    footer: shop?.receiptSettings?.footer,
    number: sale.number,
    date: sale.date,
    status: sale.status,
    customerName: sale.customer?.name,
    customerPhone: sale.customer?.phone,
    lines: sale.lines,
    subtotal: sale.subtotal,
    discount: sale.discount,
    total: sale.total,
    payment: sale.payment,
    paidAmount: sale.paidAmount,
    outstandingAmount: sale.outstandingAmount,
    amountTendered: sale.amountTendered,
    changeDue: sale.changeDue,
    changeReturned: sale.changeReturned,
    changeOwed: sale.changeOwed,
    pointsRedeemed: sale.pointsRedeemed,
    pointsDiscount: sale.pointsDiscount,
    paymentStatus: sale.paymentStatus,
    pendingSync: sale.pendingSync,
  };
}

/** Presentational receipt (used in the app and on the public receipt page). */
export function ReceiptView({
  data: d,
  className,
}: {
  data: ReceiptData;
  className?: string | undefined;
}) {
  const m = (n: number) => money(n, d.currency);
  return (
    <div
      id="pettipos-receipt"
      className={cn("rounded-2xl border border-border bg-surface p-6 shadow-soft", className)}
    >
      <div className="text-center">
        <p className="text-lg font-semibold">{d.shopName}</p>
        {d.shopPhone && <p className="mt-0.5 text-xs text-muted-foreground">{d.shopPhone}</p>}
        <p className="mt-0.5 text-xs text-muted-foreground">
          Receipt {d.number ? `#${d.number}` : "· pending sync"} · {receiptDate(d.date)}
        </p>
        {d.status !== "completed" && (
          <p className="mt-2 inline-block rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive">
            {statusLabel(d.status)}
          </p>
        )}
      </div>
      {d.customerName && (
        <p className="mt-4 text-sm">
          <span className="text-muted-foreground">Customer · </span>
          {d.customerName}
          {d.customerPhone && <span className="text-muted-foreground"> · {d.customerPhone}</span>}
        </p>
      )}
      <div className="my-4 border-t border-dashed border-border" />
      <ul className="space-y-2.5 text-sm">
        {d.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3">
            <span className="min-w-0">
              <span className="block truncate">{itemLabel(l)}</span>
              <span className="text-xs text-muted-foreground tabular">
                {formatQty(l.qty)} × {m(l.price)}
              </span>
            </span>
            <span className="tabular font-medium">{m(l.rowTotal)}</span>
          </li>
        ))}
      </ul>
      <div className="my-4 border-t border-dashed border-border" />
      <div className="space-y-1.5 text-sm tabular">
        <div className="flex justify-between text-muted-foreground">
          <span>Subtotal</span>
          <span>{m(d.subtotal)}</span>
        </div>
        {d.discount > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>Discount</span>
            <span>−{m(d.discount)}</span>
          </div>
        )}
        {!!d.pointsRedeemed && d.pointsRedeemed > 0 && (
          <div className="flex justify-between text-purple-700 text-xs">
            <span>Includes {d.pointsRedeemed} loyalty pts redeemed</span>
            <span>−{m(d.pointsDiscount ?? 0)}</span>
          </div>
        )}
        <div className="flex justify-between pt-1 text-base font-semibold">
          <span>Total</span>
          <span>{m(d.total)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>Payment</span>
          <span>{paymentLabel[d.payment]}</span>
        </div>
        {d.amountTendered !== undefined && d.amountTendered > d.total && (
          <div className="flex justify-between text-muted-foreground">
            <span>Tendered</span>
            <span>{m(d.amountTendered)}</span>
          </div>
        )}
        {!!d.changeReturned && d.changeReturned > 0 && (
          <div className="flex justify-between text-muted-foreground">
            <span>Change returned</span>
            <span>{m(d.changeReturned)}</span>
          </div>
        )}
        {!!d.changeOwed && d.changeOwed > 0 && (
          <div className="flex justify-between font-medium text-[#6302D1]">
            <span>Change owed by shop</span>
            <span>{m(d.changeOwed)}</span>
          </div>
        )}
        {d.status === "completed" && d.outstandingAmount > 0 && (
          <>
            <div className="flex justify-between text-muted-foreground">
              <span>Paid</span>
              <span>{m(d.paidAmount)}</span>
            </div>
            <div className="flex justify-between font-medium text-destructive">
              <span>Balance due</span>
              <span>{m(d.outstandingAmount)}</span>
            </div>
          </>
        )}
      </div>
      <p className="mt-5 text-center text-xs text-muted-foreground">{d.footer || DEFAULT_FOOTER}</p>
    </div>
  );
}

export function ReceiptCard({ sale, className }: { sale: Sale; className?: string | undefined }) {
  const { shop } = useSession();
  return <ReceiptView data={receiptData(sale, shop)} className={className} />;
}

// One public link per sale per session, so repeated taps don't mint new tokens.
const linkCache = new Map<string, Promise<string>>();
function receiptLink(saleId: string) {
  let p = linkCache.get(saleId);
  if (!p) {
    p = receiptService.createLink(saleId).then((r) => r.url);
    p.catch(() => linkCache.delete(saleId));
    linkCache.set(saleId, p);
  }
  return p;
}

export function ReceiptActions({ sale }: { sale: Sale }) {
  const { shop } = useSession();
  const [qr, setQr] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const data = receiptData(sale, shop);
  const canLink = !sale.pendingSync;

  const whatsapp = async () => {
    // Open the window synchronously (popup blockers), then point it at wa.me once the link exists.
    const win = window.open("", "_blank");
    let link: string | undefined;
    if (canLink) {
      try {
        link = await receiptLink(sale.id);
      } catch (e) {
        toast.error(`Sending without a receipt link: ${errorMessage(e)}`);
      }
    }
    const url = whatsappUrl(receiptText(data, link), sale.customer?.phone);
    if (win) win.location.href = url;
    else window.location.href = url;
    toast.success("Receipt ready to send on WhatsApp");
  };

  const toggleQr = async () => {
    if (qr) return setQr(false);
    if (!canLink) return toast("The QR code will be available once this sale syncs.");
    setQr(true);
    try {
      setQrUrl(qrDataUrl(await receiptLink(sale.id)));
    } catch (e) {
      setQr(false);
      toast.error(errorMessage(e));
    }
  };

  const pdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      downloadBytes(
        await receiptPdf(data),
        `receipt-${sale.number ?? "pending"}.pdf`,
        "application/pdf",
      );
      toast.success("Receipt PDF downloaded");
    } catch (e) {
      toast.error(`Couldn't create the PDF: ${errorMessage(e)}`);
    } finally {
      setPdfBusy(false);
    }
  };

  const actions = [
    { label: "WhatsApp", icon: MessageCircle, onClick: () => void whatsapp() },
    { label: "QR", icon: QrCode, onClick: () => void toggleQr(), active: qr },
    { label: "PDF", icon: pdfBusy ? Loader2 : FileDown, onClick: () => void pdf() },
    { label: "Print", icon: Printer, onClick: () => window.print() },
  ];

  return (
    <div className="space-y-3 print:hidden">
      <div className="grid grid-cols-4 gap-2">
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            onClick={a.onClick}
            className={cn(
              "press flex flex-col items-center gap-1.5 rounded-xl border border-border bg-surface py-3 text-xs font-medium hover:border-muted-foreground/40",
              a.active && "border-primary bg-accent text-accent-foreground",
            )}
          >
            <a.icon className={cn("size-5", a.icon === Loader2 && "animate-spin")} />
            {a.label}
          </button>
        ))}
      </div>
      {qr && (
        <div className="flex items-center gap-4 rounded-xl border border-border bg-surface p-4 animate-rise">
          {qrUrl ? (
            <img alt="Receipt QR code" className="size-28 rounded-lg" src={qrUrl} />
          ) : (
            <div className="grid size-28 place-items-center rounded-lg">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="font-medium">Scan to get receipt</p>
            <p className="text-sm text-muted-foreground">
              Customer scans this with their phone camera.
            </p>
          </div>
          <Button size="icon" variant="ghost" onClick={() => setQr(false)} aria-label="Close QR">
            <X />
          </Button>
        </div>
      )}
    </div>
  );
}

export function SaleSuccess({ sale, onNewSale }: { sale: Sale; onNewSale: () => void }) {
  const { shop } = useSession();
  return (
    <div className="mx-auto w-full max-w-md px-5 py-8 md:py-12">
      <div className="flex flex-col items-center text-center print:hidden">
        <div className="grid size-16 place-items-center rounded-full bg-primary text-primary-foreground animate-pop">
          <Check className="size-8" strokeWidth={3} />
        </div>
        <p className="mt-4 text-sm text-muted-foreground animate-rise">
          {sale.pendingSync
            ? "Sale saved offline · it will sync automatically"
            : `Sale #${sale.number} completed`}
        </p>
        <p className="mt-1 text-4xl font-bold tracking-tight tabular animate-rise">
          {money(sale.total, shop?.currency)}
        </p>
        <p className="mt-1 text-sm text-muted-foreground animate-rise">
          Paid by {paymentLabel[sale.payment]}
        </p>
      </div>
      <Button size="xl" className="mt-8 w-full print:hidden" onClick={onNewSale} autoFocus>
        New sale
      </Button>
      <p className="mb-3 mt-8 text-sm font-medium print:hidden">Share receipt</p>
      <ReceiptActions sale={sale} />
      <ReceiptCard sale={sale} className="mt-4" />
    </div>
  );
}

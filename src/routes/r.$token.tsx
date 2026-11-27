import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { FileDown, Loader2, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/sello/Logo";
import { ReceiptView } from "@/components/sello/Receipt";
import { getPublicReceiptFn } from "@/lib/api/sales.functions";
import { stripNulls, type PublicReceipt } from "@/lib/domain/types";
import type { ReceiptData } from "@/lib/receipt/document";
import { downloadBytes, receiptPdf } from "@/lib/receipt/pdf";

export const Route = createFileRoute("/r/$token")({
  head: () => ({
    meta: [
      { title: "Receipt — PettiPOS" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  loader: async ({ params }) => {
    const res = await getPublicReceiptFn({ data: { token: params.token } });
    return { receipt: res.ok ? (res.data ? stripNulls(res.data) : null) : null, failed: !res.ok };
  },
  component: PublicReceiptPage,
});

function toData(r: PublicReceipt): ReceiptData {
  return {
    shopName: r.shop.name,
    shopPhone: r.shop.phone,
    currency: r.shop.currency,
    footer: r.shop.footer,
    number: r.sale.number,
    date: r.sale.date,
    status: r.sale.status,
    customerName: r.sale.customerName,
    lines: r.sale.lines,
    subtotal: r.sale.subtotal,
    discount: r.sale.discount,
    total: r.sale.total,
    payment: r.sale.payment,
    paidAmount: r.sale.paidAmount,
    outstandingAmount: r.sale.outstandingAmount,
    paymentStatus: r.sale.paymentStatus,
  };
}

function PublicReceiptPage() {
  const { receipt, failed } = Route.useLoaderData();
  const [busy, setBusy] = useState(false);

  if (!receipt) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
        <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-secondary text-muted-foreground">
          <ReceiptText className="size-6" />
        </div>
        <p className="font-semibold">
          {failed ? "Couldn't load this receipt" : "Receipt not available"}
        </p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">
          {failed
            ? "Please try again in a moment."
            : "This link is invalid or has expired. Ask the shop to send it again."}
        </p>
      </div>
    );
  }

  const data = toData(receipt);
  const pdf = async () => {
    setBusy(true);
    try {
      downloadBytes(await receiptPdf(data), `receipt-${data.number}.pdf`, "application/pdf");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-md px-5 py-8 md:py-12">
        <ReceiptView data={data} />
        <Button
          variant="outline"
          size="xl"
          className="mt-4 w-full print:hidden"
          onClick={() => void pdf()}
          disabled={busy}
        >
          {busy ? <Loader2 className="animate-spin" /> : <FileDown />}Download PDF
        </Button>
        <div className="mt-10 flex justify-center opacity-70 print:hidden">
          <Logo theme="light" />
        </div>
      </div>
    </div>
  );
}

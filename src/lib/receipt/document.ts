import { formatQty, money } from "@/lib/money";
import type {
  PaymentMethod,
  PaymentStatus,
  RecordedPaymentMethod,
  SaleStatus,
} from "@/lib/domain/types";

export const paymentLabel: Record<PaymentMethod, string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  credit: "Credit",
};

export const recordedMethodLabel: Record<RecordedPaymentMethod | "sale_offset", string> = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  shop_credit: "Shop credit",
  sale_offset: "Applied to sale",
};

/** Everything a receipt shows, built from a completed (or pending offline) transaction. */
export type ReceiptData = {
  shopName: string;
  shopPhone?: string | undefined;
  currency: string;
  footer?: string | undefined;
  number?: number | undefined;
  date: string;
  status: SaleStatus;
  customerName?: string | undefined;
  customerPhone?: string | undefined;
  lines: {
    name: string;
    variantLabel?: string | undefined;
    price: number;
    qty: number;
    rowTotal: number;
  }[];
  subtotal: number;
  discount: number;
  total: number;
  payment: PaymentMethod;
  paidAmount: number;
  outstandingAmount: number;
  amountTendered?: number | undefined;
  changeDue?: number | undefined;
  changeReturned?: number | undefined;
  changeOwed?: number | undefined;
  pointsRedeemed?: number | undefined;
  pointsDiscount?: number | undefined;
  paymentStatus: PaymentStatus;
  pendingSync?: boolean | undefined;
};

export const DEFAULT_FOOTER = "Thank you for shopping with us";

export const receiptDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
export const receiptNumber = (d: Pick<ReceiptData, "number" | "pendingSync">) =>
  d.number ? `#${d.number}` : "pending sync";
export const itemLabel = (l: { name: string; variantLabel?: string | undefined }) =>
  l.variantLabel ? `${l.name} (${l.variantLabel})` : l.name;
export const statusLabel = (s: SaleStatus) =>
  s === "refunded" ? "Refunded" : s === "voided" ? "Voided" : "";

/** Plain-text receipt for WhatsApp (bold via *asterisks*). */
export function receiptText(d: ReceiptData, link?: string) {
  const m = (n: number) => money(n, d.currency);
  const lines = [
    `*${d.shopName}*`,
    `Receipt ${receiptNumber(d)} · ${receiptDate(d.date)}`,
    d.status !== "completed" ? `*${statusLabel(d.status).toUpperCase()}*` : "",
    d.customerName ? `Customer: ${d.customerName}` : "",
    "",
    ...d.lines.map((l) => `${formatQty(l.qty)} × ${itemLabel(l)} — ${m(l.rowTotal)}`),
    "",
    d.discount ? `Discount: -${m(d.discount)}` : "",
    d.pointsRedeemed
      ? `Points redeemed: ${d.pointsRedeemed} pts (-${m(d.pointsDiscount ?? 0)})`
      : "",
    `*Total: ${m(d.total)}*`,
    `Paid by ${paymentLabel[d.payment]}`,
    d.changeReturned && d.changeReturned > 0 ? `Change returned: ${m(d.changeReturned)}` : "",
    d.changeOwed && d.changeOwed > 0 ? `Change owed by shop: ${m(d.changeOwed)}` : "",
    d.outstandingAmount > 0 ? `Balance due: ${m(d.outstandingAmount)}` : "",
    "",
    link ? `View receipt: ${link}` : "",
    "",
    `${d.footer || "Thank you!"} — Sent with PettiPOS`,
  ];
  const out: string[] = [];
  for (const x of lines) {
    if (x === "" && (out.length === 0 || out[out.length - 1] === "")) continue;
    out.push(x);
  }
  return out.join("\n").trim();
}

/** International number for wa.me (assumes India +91 for bare 10-digit numbers). */
export function whatsappNumber(phone?: string) {
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function whatsappUrl(text: string, phone?: string) {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(text)}`;
}

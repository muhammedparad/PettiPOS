// Money helpers. All arithmetic happens in integer minor units (paise/cents) so the
// UI never shows float drift (0.1 + 0.2). The database (NUMERIC) stays authoritative;
// these values are for display and for the "expected total" sent with a checkout.

export const toMinor = (amount: number): number =>
  Math.sign(amount) * Math.round(Number((Math.abs(amount) * 100).toFixed(6)));
export const fromMinor = (minor: number): number => minor / 100;

/** price × quantity rounded half-up to 2 decimals, like Postgres round(numeric, 2). */
export function lineTotal(price: number, qty: number): number {
  const thousandths = Math.round(qty * 1000);
  return fromMinor(Math.round((toMinor(price) * thousandths) / 1000));
}

export function sumMoney(values: number[]): number {
  return fromMinor(values.reduce((a, v) => a + toMinor(v), 0));
}

export function subtractMoney(a: number, b: number): number {
  return fromMinor(toMinor(a) - toMinor(b));
}

export function percentOf(amount: number, percent: number): number {
  return fromMinor(Math.round((toMinor(amount) * percent) / 100));
}

/** Parses user input like "1,299.50" → 1299.5. Returns null if not a valid non-negative amount (≤ 2 decimals). */
export function parseAmount(input: string): number | null {
  const s = input.replace(/[,\s]/g, "");
  if (!/^\d{1,10}(\.\d{0,2})?$/.test(s)) return null;
  return Number(s);
}

/** Keeps only characters that can form an amount while typing (existing input behaviour). */
export const amountChars = (s: string) => s.replace(/[^\d.]/g, "");

const symbols: Record<string, string> = { INR: "₹", USD: "$", AED: "AED ", EUR: "€", GBP: "£" };

export function money(n: number, currency = "INR") {
  return `${symbols[currency] ?? ""}${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

/** Same as money() but uses characters available in standard PDF fonts. */
export function moneyAscii(n: number, currency = "INR") {
  const ascii: Record<string, string> = {
    INR: "Rs. ",
    USD: "$",
    AED: "AED ",
    EUR: "EUR ",
    GBP: "GBP ",
  };
  return `${ascii[currency] ?? ""}${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function formatQty(q: number) {
  return Number.isInteger(q) ? String(q) : q.toLocaleString("en-IN", { maximumFractionDigits: 3 });
}

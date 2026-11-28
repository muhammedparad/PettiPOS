import { formatQty, moneyAscii } from "@/lib/money";
import {
  DEFAULT_FOOTER,
  itemLabel,
  paymentLabel,
  receiptDate,
  receiptNumber,
  statusLabel,
  type ReceiptData,
} from "./document";

// Dependency-free PDF receipts generated from the real transaction.
// - Text PDF (selectable, tiny) when every character fits the standard PDF fonts.
// - Image PDF (canvas render → JPEG) when names use other scripts (e.g. Malayalam, Hindi),
//   so the receipt still prints correctly without embedding font files.

const PAGE_W = 226.77; // 80 mm thermal-receipt width in points
const M = 14;

// Helvetica / Helvetica-Bold advance widths (1/1000 em) for ASCII 32..126 (Adobe AFM).
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
  611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
  222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const HELV_B = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
  556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
  611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
  667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
  278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

const WIN_ANSI_EXTRA: Record<string, number> = {
  "€": 0x80,
  "…": 0x85,
  "‘": 0x91,
  "’": 0x92,
  "“": 0x93,
  "”": 0x94,
  "•": 0x95,
  "–": 0x96,
  "—": 0x97,
  "™": 0x99,
};

/** Maps a string to WinAnsi bytes, or null if any character is not representable. */
export function winAnsi(s: string): number[] | null {
  const out: number[] = [];
  const norm = s
    .replace(/[\u2000-\u200b\u202f\u205f\u3000]/g, " ")
    .replace(/−/g, "-")
    .replace(/×/g, "x");
  for (const ch of norm) {
    const c = ch.codePointAt(0)!;
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff)) out.push(c);
    else if (WIN_ANSI_EXTRA[ch] !== undefined) out.push(WIN_ANSI_EXTRA[ch]!);
    else return null;
  }
  return out;
}

function width(s: string, size: number, bold: boolean) {
  const table = bold ? HELV_B : HELV;
  let w = 0;
  for (const b of winAnsi(s) ?? []) w += b >= 32 && b <= 126 ? table[b - 32]! : 556;
  return (w * size) / 1000;
}

function wrap(s: string, size: number, bold: boolean, max: number): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (width(next, size, bold) <= max || !cur) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

type Op =
  | {
      t: "text";
      s: string;
      size: number;
      bold: boolean;
      align: "left" | "center" | "right";
      y: number;
    }
  | { t: "rule"; y: number };

/** Lays out the receipt top-to-bottom; returns ops with y measured from the top. */
export function layoutReceipt(
  d: ReceiptData,
  measure: (s: string, size: number, bold: boolean) => number = width,
) {
  const ops: Op[] = [];
  const inner = PAGE_W - 2 * M;
  const m = (n: number) => moneyAscii(n, d.currency);
  let y = M;
  const line = (
    s: string,
    size: number,
    bold = false,
    align: "left" | "center" | "right" = "left",
    gap = 1.35,
  ) => {
    y += size;
    ops.push({ t: "text", s, size, bold, align, y });
    y += size * (gap - 1);
  };
  const pair = (l: string, r: string, size: number, bold = false) => {
    y += size;
    ops.push({ t: "text", s: l, size, bold, align: "left", y });
    ops.push({ t: "text", s: r, size, bold, align: "right", y });
    y += size * 0.4;
  };
  const rule = () => {
    y += 6;
    ops.push({ t: "rule", y });
    y += 6;
  };
  const wrapM = (s: string, size: number, bold: boolean) => {
    const words = s.split(/\s+/).filter(Boolean);
    const out: string[] = [];
    let cur = "";
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (measure(next, size, bold) <= inner || !cur) cur = next;
      else {
        out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
    return out.length ? out : [""];
  };

  for (const l of wrapM(d.shopName, 13, true)) line(l, 13, true, "center", 1.2);
  if (d.shopPhone) line(d.shopPhone, 8, false, "center");
  line(`Receipt ${receiptNumber(d)} - ${receiptDate(d.date)}`, 8, false, "center");
  if (d.status !== "completed") line(statusLabel(d.status).toUpperCase(), 9, true, "center");
  if (d.customerName) {
    y += 4;
    line(`Customer: ${d.customerName}${d.customerPhone ? ` - ${d.customerPhone}` : ""}`, 8.5);
  }
  rule();
  for (const it of d.lines) {
    for (const l of wrapM(itemLabel(it), 9, false)) line(l, 9, false, "left", 1.25);
    pair(`${formatQty(it.qty)} x ${m(it.price)}`, m(it.rowTotal), 8.5);
    y += 3;
  }
  rule();
  pair("Subtotal", m(d.subtotal), 9);
  if (d.discount > 0) pair("Discount", `-${m(d.discount)}`, 9);
  y += 2;
  pair("Total", m(d.total), 11, true);
  pair("Payment", paymentLabel[d.payment], 9);
  if (d.outstandingAmount > 0) {
    pair("Paid", m(d.paidAmount), 9);
    pair("Balance due", m(d.outstandingAmount), 9, true);
  }
  y += 8;
  for (const l of wrapM(d.footer || DEFAULT_FOOTER, 8, false)) line(l, 8, false, "center");
  y += M;
  return { ops, height: Math.ceil(y), width: PAGE_W, inner };
}

const enc = new TextEncoder();
const pdfString = (bytes: number[]) =>
  "(" +
  bytes
    .map((b) =>
      b === 0x28 || b === 0x29 || b === 0x5c
        ? "\\" + String.fromCharCode(b)
        : b < 32 || b > 126
          ? "\\" + b.toString(8).padStart(3, "0")
          : String.fromCharCode(b),
    )
    .join("") +
  ")";

function assemble(objects: (string | Uint8Array)[]): Uint8Array {
  const parts: Uint8Array[] = [];
  let len = 0;
  const push = (p: string | Uint8Array) => {
    const b = typeof p === "string" ? enc.encode(p) : p;
    parts.push(b);
    len += b.length;
  };
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(len);
    push(`${i + 1} 0 obj\n`);
    push(o);
    push("\nendobj\n");
  });
  const xref = len;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const off of offsets) push(`${String(off).padStart(10, "0")} 00000 n \n`);
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`,
  );
  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const info = (title: string) =>
  `<< /Title ${pdfString(winAnsi(title) ?? [])} /Producer (PettiPOS) >>`;

/** True when the receipt can be rendered with standard PDF fonts. */
export function canUseTextPdf(d: ReceiptData) {
  const all = [
    d.shopName,
    d.shopPhone ?? "",
    d.customerName ?? "",
    d.customerPhone ?? "",
    d.footer ?? "",
    ...d.lines.map(itemLabel),
  ].join(" ");
  return winAnsi(all) !== null;
}

export function textReceiptPdf(d: ReceiptData): Uint8Array {
  const { ops, height } = layoutReceipt(d);
  const content: string[] = ["0 0 0 rg 0 0 0 RG 0.5 w [2 2] 0 d"];
  for (const op of ops) {
    const y = (height - op.y).toFixed(2);
    if (op.t === "rule") {
      content.push(`${M} ${y} m ${(PAGE_W - M).toFixed(2)} ${y} l S`);
      continue;
    }
    const w = width(op.s, op.size, op.bold);
    const x = op.align === "center" ? (PAGE_W - w) / 2 : op.align === "right" ? PAGE_W - M - w : M;
    content.push(
      `BT /${op.bold ? "F2" : "F1"} ${op.size} Tf ${x.toFixed(2)} ${y} Td ${pdfString(winAnsi(op.s) ?? [])} Tj ET`,
    );
  }
  const stream = content.join("\n");
  return assemble([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${enc.encode(stream).length} >>\nstream\n${stream}\nendstream`,
    info(`Receipt ${receiptNumber(d)}`),
  ]);
}

/** Wraps a JPEG (e.g. canvas.toDataURL('image/jpeg')) as a single-page PDF of the given point size. */
export function imagePdf(
  jpeg: Uint8Array,
  pxW: number,
  pxH: number,
  ptW: number,
  ptH: number,
  title: string,
): Uint8Array {
  const stream = `q ${ptW.toFixed(2)} 0 0 ${ptH.toFixed(2)} 0 0 cm /Im1 Do Q`;
  const img = new Uint8Array([
    ...enc.encode(
      `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
    ),
    ...jpeg,
    ...enc.encode("\nendstream"),
  ]);
  return assemble([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW.toFixed(2)} ${ptH.toFixed(2)}] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>`,
    img,
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    info(title),
  ]);
}

/** Browser only: renders the receipt on a canvas (any script the device can display) and wraps it as a PDF. */
export async function canvasReceiptPdf(d: ReceiptData, scale = 3): Promise<Uint8Array> {
  const font = (size: number, bold: boolean) =>
    `${bold ? "600 " : ""}${size}px Inter, system-ui, sans-serif`;
  const probe = document.createElement("canvas").getContext("2d")!;
  const measure = (s: string, size: number, bold: boolean) => {
    probe.font = font(size, bold);
    return probe.measureText(s).width;
  };
  const { ops, height, width: w } = layoutReceipt({ ...d, currency: d.currency }, measure);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, height);
  ctx.fillStyle = "#000";
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 0.5;
  ctx.setLineDash([2, 2]);
  for (const op of ops) {
    if (op.t === "rule") {
      ctx.beginPath();
      ctx.moveTo(M, op.y);
      ctx.lineTo(w - M, op.y);
      ctx.stroke();
      continue;
    }
    ctx.font = font(op.size, op.bold);
    ctx.textAlign = op.align;
    ctx.fillText(op.s, op.align === "center" ? w / 2 : op.align === "right" ? w - M : M, op.y);
  }
  const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
  const bin = atob(dataUrl.split(",")[1] ?? "");
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return imagePdf(bytes, canvas.width, canvas.height, w, height, `Receipt ${receiptNumber(d)}`);
}

export async function receiptPdf(d: ReceiptData): Promise<Uint8Array> {
  return canUseTextPdf(d) ? textReceiptPdf(d) : canvasReceiptPdf(d);
}

export function downloadBytes(bytes: Uint8Array, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const _test = { wrap, width };

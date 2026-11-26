import { importRowSchema } from "./validation";
import type { z } from "zod";

export type ImportRow = z.output<typeof importRowSchema>;
export type ImportField =
  "name" | "price" | "costPrice" | "category" | "barcode" | "stock" | "unit";
export type ImportPreview = {
  mapping: Partial<Record<ImportField, number>>;
  headers: string[];
  valid: ImportRow[];
  invalid: { row: number; message: string }[];
  totalRows: number;
};

/** RFC 4180 CSV parser: quoted fields, escaped quotes, newlines inside quotes, BOM, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"' && field === "") quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

/** Escape a value for CSV, and neutralise spreadsheet formula injection (=, +, -, @). */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

const aliases: Record<ImportField, string[]> = {
  name: ["name", "product", "product name", "item", "item name", "title"],
  price: ["price", "selling price", "sale price", "mrp", "rate", "sp"],
  costPrice: ["cost", "cost price", "purchase price", "cp", "buying price"],
  category: ["category", "categories", "group", "type"],
  barcode: ["barcode", "sku", "code", "product code", "ean", "upc"],
  stock: ["stock", "qty", "quantity", "stock quantity", "in stock", "opening stock"],
  unit: ["unit", "units", "uom"],
};

export function mapHeaders(headers: string[]): Partial<Record<ImportField, number>> {
  const norm = headers.map((h) =>
    h.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " "),
  );
  const mapping: Partial<Record<ImportField, number>> = {};
  for (const [field, names] of Object.entries(aliases) as [ImportField, string[]][]) {
    const idx = norm.findIndex((h) => names.includes(h));
    if (idx >= 0 && !Object.values(mapping).includes(idx)) mapping[field] = idx;
  }
  return mapping;
}

const num = (v: string | undefined) => {
  const t = (v ?? "").replace(/[,₹$€£\s]/g, "").replace(/^rs\.?/i, "");
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

export function previewImport(text: string): ImportPreview {
  const rows = parseCsv(text);
  const headers = rows[0] ?? [];
  const mapping = mapHeaders(headers);
  const result: ImportPreview = {
    mapping,
    headers,
    valid: [],
    invalid: [],
    totalRows: Math.max(rows.length - 1, 0),
  };
  if (mapping.name === undefined || mapping.price === undefined) return result;

  const seenNames = new Set<string>();
  const seenCodes = new Set<string>();
  rows.slice(1).forEach((cells, i) => {
    const rowNo = i + 2;
    const get = (f: ImportField) =>
      mapping[f] === undefined ? undefined : cells[mapping[f]!]?.trim();
    const candidate = {
      row: rowNo,
      name: get("name") ?? "",
      price: num(get("price")),
      costPrice: num(get("costPrice")),
      category: get("category"),
      barcode: get("barcode"),
      stock: num(get("stock")),
      unit: get("unit"),
    };
    if (candidate.price === undefined || Number.isNaN(candidate.price)) {
      result.invalid.push({
        row: rowNo,
        message: candidate.price === undefined ? "Missing price" : "Price is not a number",
      });
      return;
    }
    if (Number.isNaN(candidate.costPrice) || Number.isNaN(candidate.stock)) {
      result.invalid.push({ row: rowNo, message: "Cost or stock is not a number" });
      return;
    }
    const parsed = importRowSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const where = issue?.path[0] ? `${String(issue.path[0])}: ` : "";
      result.invalid.push({ row: rowNo, message: `${where}${issue?.message ?? "Invalid row"}` });
      return;
    }
    const r = parsed.data;
    const nameKey = r.name.toLowerCase();
    if (r.barcode && seenCodes.has(r.barcode)) {
      result.invalid.push({ row: rowNo, message: "Duplicate barcode in file" });
      return;
    }
    if (!r.barcode && seenNames.has(nameKey)) {
      result.invalid.push({ row: rowNo, message: "Duplicate name in file" });
      return;
    }
    seenNames.add(nameKey);
    if (r.barcode) seenCodes.add(r.barcode);
    result.valid.push(r);
  });
  return result;
}

export const templateCsv = () =>
  toCsv([
    ["name", "price", "cost_price", "category", "barcode", "stock", "unit"],
    ["Classic Cotton Tee", 499, 250, "T-Shirts", "8901234567890", 24, "pcs"],
    ["Linen Shirt", 1299, "", "Shirts", "", "", "pcs"],
  ]);

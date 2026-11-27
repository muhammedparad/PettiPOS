import { BrowserMultiFormatReader, HTMLCanvasElementLuminanceSource } from "@zxing/browser";
import {
  BarcodeFormat,
  BinaryBitmap,
  BitArray,
  ChecksumException,
  DecodeHintType,
  FormatException,
  HybridBinarizer,
  NotFoundException,
} from "@zxing/library";
import { normalizeBarcode, type DecodeResult } from "./normalize";

export * from "./normalize";

export const ZXING_RETAIL_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
];

export function formatZxingBarcodeFormat(format: BarcodeFormat): string {
  switch (format) {
    case BarcodeFormat.EAN_13:
      return "ean_13";
    case BarcodeFormat.EAN_8:
      return "ean_8";
    case BarcodeFormat.UPC_A:
      return "upc_a";
    case BarcodeFormat.UPC_E:
      return "upc_e";
    case BarcodeFormat.CODE_128:
      return "code_128";
    default:
      return String(BarcodeFormat[format] ?? format).toLowerCase();
  }
}

/**
 * Builds a ZXing BrowserMultiFormatReader configured with TRY_HARDER + target retail 1D formats.
 */
export function createZxingReader(): BrowserMultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_RETAIL_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints);
}

function isTransientZxingError(err: unknown): boolean {
  return (
    err instanceof NotFoundException ||
    err instanceof ChecksumException ||
    err instanceof FormatException ||
    (err instanceof Error &&
      (err.name === "NotFoundException" ||
        err.name === "ChecksumException" ||
        err.name === "FormatException"))
  );
}

const UPCE_L_WIDTHS = [
  [3, 2, 1, 1],
  [2, 2, 2, 1],
  [2, 1, 2, 2],
  [1, 4, 1, 1],
  [1, 1, 3, 2],
  [1, 2, 3, 1],
  [1, 1, 1, 4],
  [1, 3, 1, 2],
  [1, 2, 1, 3],
  [3, 1, 1, 2],
] as const;

const UPCE_G_WIDTHS = UPCE_L_WIDTHS.map((w) => [w[3], w[2], w[1], w[0]] as const);

const UPCE_NUMSYS_CHECK: readonly (readonly number[])[] = [
  [0x38, 0x34, 0x32, 0x31, 0x2c, 0x26, 0x23, 0x2a, 0x29, 0x25],
  [0x07, 0x0b, 0x0d, 0x0e, 0x13, 0x19, 0x1c, 0x15, 0x16, 0x1a],
];

function expandUpcEToUpcA(upce8: string): string {
  const numSys = upce8[0]!;
  const d1 = upce8[1]!;
  const d2 = upce8[2]!;
  const d3 = upce8[3]!;
  const d4 = upce8[4]!;
  const d5 = upce8[5]!;
  const d6 = upce8[6]!;
  const check = upce8[7]!;
  switch (d6) {
    case "0":
    case "1":
    case "2":
      return `${numSys}${d1}${d2}${d6}0000${d3}${d4}${d5}${check}`;
    case "3":
      return `${numSys}${d1}${d2}${d3}00000${d4}${d5}${check}`;
    case "4":
      return `${numSys}${d1}${d2}${d3}${d4}00000${d5}${check}`;
    default:
      return `${numSys}${d1}${d2}${d3}${d4}${d5}0000${d6}${check}`;
  }
}

function validUpcAChecksum(upca12: string): boolean {
  let odd = 0;
  let even = 0;
  for (let i = 0; i < 11; i++) {
    const d = Number(upca12[i]);
    if (i % 2 === 0) odd += d;
    else even += d;
  }
  const expected = (10 - ((odd * 3 + even) % 10)) % 10;
  return expected === Number(upca12[11]);
}

function matchUpcEDigit(
  c0: number,
  c1: number,
  c2: number,
  c3: number,
): { digit: number; parityBit: number } | null {
  const sum = c0 + c1 + c2 + c3;
  if (sum < 4) return null;
  const scale = 7 / sum;
  let bestErr = Infinity;
  let bestDigit = -1;
  let bestParity = 0;
  for (let d = 0; d < 10; d++) {
    const l = UPCE_L_WIDTHS[d]!;
    const errL =
      Math.abs(c0 * scale - l[0]) +
      Math.abs(c1 * scale - l[1]) +
      Math.abs(c2 * scale - l[2]) +
      Math.abs(c3 * scale - l[3]);
    if (errL < bestErr) {
      bestErr = errL;
      bestDigit = d;
      bestParity = 0;
    }
    const g = UPCE_G_WIDTHS[d]!;
    const errG =
      Math.abs(c0 * scale - g[0]) +
      Math.abs(c1 * scale - g[1]) +
      Math.abs(c2 * scale - g[2]) +
      Math.abs(c3 * scale - g[3]);
    if (errG < bestErr) {
      bestErr = errG;
      bestDigit = d;
      bestParity = 1;
    }
  }
  return bestErr <= 2.4 ? { digit: bestDigit, parityBit: bestParity } : null;
}

/**
 * Fallback UPC-E 1D scanline decoder working around @zxing/library@0.23.0's broken UPCEReader.
 */
function decodeUpcEFromRow(row: BitArray): string | null {
  const size = row.getSize();
  const runs: number[] = [];
  const runStartsBlack: boolean[] = [];
  let cur = row.get(0);
  let len = 1;
  for (let x = 1; x < size; x++) {
    const b = row.get(x);
    if (b === cur) {
      len++;
    } else {
      runs.push(len);
      runStartsBlack.push(cur);
      cur = b;
      len = 1;
    }
  }
  runs.push(len);
  runStartsBlack.push(cur);

  // Need at least 3 (start) + 24 (6 digits * 4) + 6 (end) = 33 runs
  for (let i = 0; i + 32 < runs.length; i++) {
    if (!runStartsBlack[i]) continue;
    const s0 = runs[i]!;
    const s1 = runs[i + 1]!;
    const s2 = runs[i + 2]!;
    const startAvg = (s0 + s1 + s2) / 3;
    if (
      startAvg < 0.8 ||
      Math.abs(s0 - startAvg) > startAvg * 0.6 ||
      Math.abs(s1 - startAvg) > startAvg * 0.6 ||
      Math.abs(s2 - startAvg) > startAvg * 0.6
    ) {
      continue;
    }
    // Verify quiet zone before start guard (~ >= 3x module)
    if (i > 0 && runs[i - 1]! < startAvg * 2.5) continue;

    // Next 6 digits = 24 runs starting at i + 3 (first bar is white space!)
    let digitsStr = "";
    let parityMask = 0;
    let ok = true;
    for (let d = 0; d < 6; d++) {
      const base = i + 3 + d * 4;
      const m = matchUpcEDigit(runs[base]!, runs[base + 1]!, runs[base + 2]!, runs[base + 3]!);
      if (!m) {
        ok = false;
        break;
      }
      digitsStr += String(m.digit);
      if (m.parityBit) parityMask |= 1 << (5 - d);
    }
    if (!ok) continue;

    // Verify 6-bar UPC-E end guard pattern (010101 -> runs i+27..i+32)
    let guardOk = true;
    for (let g = 0; g < 6; g++) {
      if (Math.abs(runs[i + 27 + g]! - startAvg) > startAvg * 0.75) {
        guardOk = false;
        break;
      }
    }
    if (!guardOk) continue;

    for (let numSys = 0; numSys <= 1; numSys++) {
      const checkDigit = UPCE_NUMSYS_CHECK[numSys]!.indexOf(parityMask);
      if (checkDigit >= 0) {
        const candidate = `${numSys}${digitsStr}${checkDigit}`;
        const expanded = expandUpcEToUpcA(candidate);
        if (validUpcAChecksum(expanded)) {
          return candidate;
        }
      }
    }
  }
  return null;
}

function tryDecodeUpcEBitmap(bitmap: BinaryBitmap): string | null {
  const width = bitmap.getWidth();
  const height = bitmap.getHeight();
  const row = new BitArray(width);
  const middle = Math.trunc(height / 2);
  const step = Math.max(2, Math.trunc(height / 18));
  for (let offset = 0; offset < 6; offset++) {
    for (const y of offset === 0 ? [middle] : [middle - offset * step, middle + offset * step]) {
      if (y < 0 || y >= height) continue;
      try {
        const blackRow = bitmap.getBlackRow(y, row);
        const hit = decodeUpcEFromRow(blackRow);
        if (hit) return hit;
        blackRow.reverse();
        const revHit = decodeUpcEFromRow(blackRow);
        if (revHit) return revHit;
      } catch {
        // Skip empty rows
      }
    }
  }
  return null;
}

function tryDecodeCanvas(
  reader: BrowserMultiFormatReader,
  canvas: HTMLCanvasElement,
  pass: string,
): DecodeResult | null {
  const luminance = new HTMLCanvasElementLuminanceSource(canvas);
  // Fix @zxing/browser@0.2.1 bug where tempCanvasElement defaults to undefined while getTempCanvasElement checks === null
  (luminance as unknown as { tempCanvasElement: HTMLCanvasElement | null }).tempCanvasElement =
    null;
  const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));

  try {
    const res = reader.decodeBitmap(bitmap);
    const rawValue = res.getText();
    const value = normalizeBarcode(rawValue);
    if (!value) return null;
    return {
      value,
      rawValue,
      format: formatZxingBarcodeFormat(res.getBarcodeFormat()),
      engine: "zxing",
      pass,
    };
  } catch (err) {
    if (!isTransientZxingError(err)) throw err;
    if (pass === "full" || pass === "center-roi") {
      // Fresh bitmap required because TRY_HARDER rotateCounterClockwise mutates luminance.buffer in place
      const upceBitmap = new BinaryBitmap(
        new HybridBinarizer(new HTMLCanvasElementLuminanceSource(canvas)),
      );
      const upce = tryDecodeUpcEBitmap(upceBitmap);
      if (upce) {
        return {
          value: upce,
          rawValue: upce,
          format: "upc_e",
          engine: "zxing",
          pass: `${pass}-upce`,
        };
      }
    }
    return null;
  }
}

function applyContrastStretch(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 16) {
    const l = (data[i]! * 306 + data[i + 1]! * 601 + data[i + 2]! * 117) >> 10;
    if (l < min) min = l;
    if (l > max) max = l;
  }
  const span = max - min;
  if (span < 12 || span > 210) return;
  const scale = 255 / span;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, Math.max(0, (data[i]! - min) * scale));
    data[i + 1] = Math.min(255, Math.max(0, (data[i + 1]! - min) * scale));
    data[i + 2] = Math.min(255, Math.max(0, (data[i + 2]! - min) * scale));
  }
  ctx.putImageData(img, 0, 0);
}

export type CanvasPool = {
  full: HTMLCanvasElement;
  aux: HTMLCanvasElement;
};

export function createCanvasPool(): CanvasPool {
  return {
    full: document.createElement("canvas"),
    aux: document.createElement("canvas"),
  };
}

/**
 * Decodes a video frame or static canvas using multi-pass ZXing strategies:
 * 1) Full frame (handles 0°, 90°, 180°, 270° via TRY_HARDER)
 * 2) Central high-detail ROI crop (reduces background noise & upscales small low-res frames)
 * 3) Staggered tilt compensation (±12°) or low-light contrast normalization
 */
export function decodeSourceWithZxing(
  reader: BrowserMultiFormatReader,
  source: HTMLVideoElement | HTMLCanvasElement,
  pool: CanvasPool,
  attempt: number,
): DecodeResult | null {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!srcW || !srcH) return null;

  // Cap processing size around ~1280px max side so 4K cameras stay fast without losing 1D bar sharpness.
  const maxSide = Math.max(srcW, srcH);
  const scale = maxSide > 1280 ? 1280 / maxSide : maxSide < 720 ? Math.min(2, 960 / maxSide) : 1;
  const fullW = Math.max(1, Math.round(srcW * scale));
  const fullH = Math.max(1, Math.round(srcH * scale));

  if (pool.full.width !== fullW || pool.full.height !== fullH) {
    pool.full.width = fullW;
    pool.full.height = fullH;
  }
  const fullCtx = pool.full.getContext("2d", { willReadFrequently: true });
  if (!fullCtx) throw new Error("2D canvas context unavailable");
  fullCtx.drawImage(source, 0, 0, fullW, fullH);

  // Pass 1: Full frame
  const hitFull = tryDecodeCanvas(reader, pool.full, "full");
  if (hitFull) return hitFull;

  // Pass 2: Central 80% x 56% ROI band upscaled for crisp bar/space transitions
  const roiSrcW = Math.round(srcW * 0.8);
  const roiSrcH = Math.round(srcH * 0.56);
  const roiSrcX = Math.round((srcW - roiSrcW) / 2);
  const roiSrcY = Math.round((srcH - roiSrcH) / 2);
  const roiW = Math.max(fullW, Math.min(1024, Math.round(roiSrcW * 1.35)));
  const roiH = Math.max(1, Math.round((roiW * roiSrcH) / Math.max(1, roiSrcW)));

  if (pool.aux.width !== roiW || pool.aux.height !== roiH) {
    pool.aux.width = roiW;
    pool.aux.height = roiH;
  }
  const auxCtx = pool.aux.getContext("2d", { willReadFrequently: true });
  if (!auxCtx) return null;
  auxCtx.fillStyle = "#ffffff";
  auxCtx.fillRect(0, 0, roiW, roiH);
  auxCtx.drawImage(source, roiSrcX, roiSrcY, roiSrcW, roiSrcH, 0, 0, roiW, roiH);

  const hitRoi = tryDecodeCanvas(reader, pool.aux, "center-roi");
  if (hitRoi) return hitRoi;

  // Pass 3a: Low-light contrast stretch every 3rd attempt
  if (attempt % 3 === 0) {
    applyContrastStretch(auxCtx, roiW, roiH);
    const hitContrast = tryDecodeCanvas(reader, pool.aux, "contrast");
    if (hitContrast) return hitContrast;
  }

  // Pass 3b: Mild tilt correction (-12° or +12°) on alternate attempts for handheld angled scans
  const tiltDeg = attempt % 2 === 0 ? -12 : 12;
  auxCtx.save();
  auxCtx.fillStyle = "#ffffff";
  auxCtx.fillRect(0, 0, roiW, roiH);
  auxCtx.translate(roiW / 2, roiH / 2);
  auxCtx.rotate((tiltDeg * Math.PI) / 180);
  auxCtx.drawImage(source, roiSrcX, roiSrcY, roiSrcW, roiSrcH, -roiW / 2, -roiH / 2, roiW, roiH);
  auxCtx.restore();

  return tryDecodeCanvas(reader, pool.aux, `tilt-${tiltDeg}`);
}

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { jsPDF } from 'jspdf';
import {
  OBJECT_SPECS,
  PlacedSticker,
  StickerFinish,
  TargetObjectId,
} from '../types/sticker';

export type PdfDpiOption = 150 | 300;

export interface PdfExportOptions {
  includeCutGuides?: boolean;
  includeCropMarks?: boolean;
  includeLabels?: boolean;
  bleedMm?: number;
  dpi?: PdfDpiOption;
  gapMm?: number;
}

export interface PackedStickerPlacement {
  sticker: PlacedSticker;
  page: number;
  /** Trim box top-left X coordinate in millimeters on the A4 sheet. */
  xMm: number;
  /** Trim box top-left Y coordinate in millimeters on the A4 sheet. */
  yMm: number;
  /** Trim width in millimeters (preserving aspect ratio). */
  widthMm: number;
  /** Trim height in millimeters (preserving aspect ratio). */
  heightMm: number;
  /** Legacy square reference (max of widthMm/heightMm). */
  sizeMm: number;
  /** Bleed margin extending outward beyond each edge of the trim box. */
  bleedMm: number;
  /** Exact trim box (where scissors / plotter cuts). */
  trimBox: { xMm: number; yMm: number; widthMm: number; heightMm: number };
  /** Outer artwork bleed box (trim box expanded by bleedMm on all sides). */
  bleedBox: { xMm: number; yMm: number; widthMm: number; heightMm: number };
  cropMarkOffsetMm: number;
  cropMarkLengthMm: number;
  finish: StickerFinish;
}

export interface A4SheetPlan {
  pageCount: number;
  bleedMm: number;
  gapMm: number;
  dpi: PdfDpiOption;
  placements: PackedStickerPlacement[];
}

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const SHEET_MARGIN_MM = 14;
export const HEADER_HEIGHT_MM = 24;
export const FOOTER_HEIGHT_MM = 12;
export const DEFAULT_GAP_MM = 8;
export const DEFAULT_BLEED_MM = 2;
export const DEFAULT_DPI: PdfDpiOption = 300;
const LABEL_SPACE_MM = 6.5;
const CROP_MARK_OFFSET_MM = 1.5;
const CROP_MARK_LENGTH_MM = 3.2;

const FINISH_BADGE_MAP: Record<StickerFinish, string> = {
  matte: 'MATTE',
  glossy: 'GLOSSY',
  holographic: 'HOLO',
  glitter: 'GLITTER',
};

/**
 * Computes real-world trim width and height in millimeters while preserving
 * sticker aspect ratio and clamping to fit safely within A4 margins.
 */
export function computeStickerDimensionsMm(
  sizeMm: number,
  aspectRatio = 1,
  bleedMm = 0,
): { widthMm: number; heightMm: number } {
  const safeBleed = Math.max(0, Math.min(6, Number.isFinite(bleedMm) ? bleedMm : 0));
  const safeRatio =
    Number.isFinite(aspectRatio) && aspectRatio > 0.1 && aspectRatio < 10 ? aspectRatio : 1;
  const maxUsableWidth = A4_WIDTH_MM - SHEET_MARGIN_MM * 2 - safeBleed * 2 - CROP_MARK_OFFSET_MM * 2 - CROP_MARK_LENGTH_MM * 2;
  const clampedBase = Math.min(Math.max(Number.isFinite(sizeMm) ? sizeMm : 36, 12), maxUsableWidth);

  let widthMm = clampedBase;
  let heightMm = clampedBase;

  if (safeRatio >= 1) {
    heightMm = clampedBase / safeRatio;
  } else {
    widthMm = clampedBase * safeRatio;
  }

  return {
    widthMm: Math.round(widthMm * 100) / 100,
    heightMm: Math.round(heightMm * 100) / 100,
  };
}

/**
 * Computes target raster dimensions in pixels for embedding at the requested DPI,
 * including bleed margin on every edge.
 */
export function computeTargetPixelSize(
  trimWidthMm: number,
  trimHeightMm: number,
  bleedMm: number,
  dpi: number,
): { widthPx: number; heightPx: number } {
  const safeBleed = Math.max(0, bleedMm);
  const safeDpi = Math.max(72, Math.min(600, dpi));
  const totalW = Math.max(1, trimWidthMm + safeBleed * 2);
  const totalH = Math.max(1, trimHeightMm + safeBleed * 2);
  return {
    widthPx: Math.max(64, Math.min(2400, Math.round((totalW / 25.4) * safeDpi))),
    heightPx: Math.max(64, Math.min(2400, Math.round((totalH / 25.4) * safeDpi))),
  };
}

/**
 * Distributes placed stickers across A4 pages (210 x 297 mm) at their exact
 * real-world millimeter sizes using shelf packing that accounts for bleed
 * expansion and outside crop mark clearance so adjacent stickers never overlap.
 */
export function buildA4SheetPlan(
  stickers: PlacedSticker[],
  options: PdfExportOptions = {},
): A4SheetPlan {
  const bleedMm = Math.max(0, Math.min(6, options.bleedMm ?? DEFAULT_BLEED_MM));
  const dpi: PdfDpiOption = options.dpi === 150 ? 150 : 300;
  const includeCropMarks = options.includeCropMarks ?? true;
  const cropClearance = includeCropMarks ? CROP_MARK_OFFSET_MM + 1.5 : 0;
  const gapMm = Math.max(
    options.gapMm ?? DEFAULT_GAP_MM,
    bleedMm * 2 + (includeCropMarks ? 4 : 2),
  );

  if (stickers.length === 0) {
    return { pageCount: 1, bleedMm, gapMm, dpi, placements: [] };
  }

  // Precompute dimensions & sort tallest-first for tidy shelf packing
  const sized = stickers
    .map((sticker) => {
      const dims = computeStickerDimensionsMm(sticker.sizeMm, sticker.aspectRatio, bleedMm);
      return { sticker, ...dims };
    })
    .sort((a, b) => b.heightMm - a.heightMm || b.widthMm - a.widthMm);

  const minX = SHEET_MARGIN_MM + bleedMm + cropClearance;
  const maxContentX = A4_WIDTH_MM - SHEET_MARGIN_MM - cropClearance;
  const maxContentY = A4_HEIGHT_MM - SHEET_MARGIN_MM - FOOTER_HEIGHT_MM;

  const placements: PackedStickerPlacement[] = [];
  let page = 1;
  let cursorX = minX;
  let cursorY = SHEET_MARGIN_MM + HEADER_HEIGHT_MM + bleedMm + cropClearance;
  let rowHeight = 0;

  for (const entry of sized) {
    const { sticker, widthMm, heightMm } = entry;
    const outerRight = cursorX + widthMm + bleedMm;

    if (cursorX > minX && outerRight > maxContentX) {
      cursorX = minX;
      cursorY += rowHeight + bleedMm * 2 + LABEL_SPACE_MM + gapMm;
      rowHeight = 0;
    }

    const outerBottom = cursorY + heightMm + bleedMm + LABEL_SPACE_MM;
    if (cursorY > SHEET_MARGIN_MM + HEADER_HEIGHT_MM + bleedMm + cropClearance && outerBottom > maxContentY) {
      page += 1;
      cursorX = minX;
      cursorY = SHEET_MARGIN_MM + HEADER_HEIGHT_MM + bleedMm + cropClearance;
      rowHeight = 0;
    }

    const trimBox = { xMm: cursorX, yMm: cursorY, widthMm, heightMm };
    const bleedBox = {
      xMm: cursorX - bleedMm,
      yMm: cursorY - bleedMm,
      widthMm: widthMm + bleedMm * 2,
      heightMm: heightMm + bleedMm * 2,
    };

    placements.push({
      sticker,
      page,
      xMm: cursorX,
      yMm: cursorY,
      widthMm,
      heightMm,
      sizeMm: Math.max(widthMm, heightMm),
      bleedMm,
      trimBox,
      bleedBox,
      cropMarkOffsetMm: CROP_MARK_OFFSET_MM,
      cropMarkLengthMm: CROP_MARK_LENGTH_MM,
      finish: sticker.finish ?? 'glossy',
    });

    cursorX += widthMm + gapMm;
    if (heightMm > rowHeight) {
      rowHeight = heightMm;
    }
  }

  return { pageCount: page, bleedMm, gapMm, dpi, placements };
}

/**
 * Resamples a PNG/dataURL onto an offscreen canvas at exact physical target DPI
 * pixels so jsPDF embeds print-sharp artwork scaled to millimeter dimensions.
 */
export async function resampleImageForPrint(
  dataUrl: string,
  targetWidthPx: number,
  targetHeightPx: number,
): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetWidthPx;
        canvas.height = targetHeightPx;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, targetWidthPx, targetHeightPx);
        ctx.drawImage(img, 0, 0, targetWidthPx, targetHeightPx);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function drawOutsideCropMarks(
  doc: jsPDF,
  trimBox: { xMm: number; yMm: number; widthMm: number; heightMm: number },
  bleedMm: number,
  offsetMm: number,
  lengthMm: number,
): void {
  const { xMm, yMm, widthMm, heightMm } = trimBox;
  const xR = xMm + widthMm;
  const yB = yMm + heightMm;
  const startOut = bleedMm + offsetMm;
  const endOut = startOut + lengthMm;

  doc.setDrawColor(45, 45, 52);
  doc.setLineWidth(0.22);

  // Top-left corner marks aligned to trim lines, drawn outside bleed zone
  doc.line(xMm - endOut, yMm, xMm - startOut, yMm);
  doc.line(xMm, yMm - endOut, xMm, yMm - startOut);

  // Top-right
  doc.line(xR + startOut, yMm, xR + endOut, yMm);
  doc.line(xR, yMm - endOut, xR, yMm - startOut);

  // Bottom-left
  doc.line(xMm - endOut, yB, xMm - startOut, yB);
  doc.line(xMm, yB + startOut, xMm, yB + endOut);

  // Bottom-right
  doc.line(xR + startOut, yB, xR + endOut, yB);
  doc.line(xR, yB + startOut, xR, yB + endOut);
}

export async function exportStickersToA4Pdf(
  stickers: PlacedSticker[],
  activeObjectId: TargetObjectId,
  options: PdfExportOptions = {},
): Promise<void> {
  const includeCutGuides = options.includeCutGuides ?? true;
  const includeCropMarks = options.includeCropMarks ?? true;
  const includeLabels = options.includeLabels ?? true;
  const plan = buildA4SheetPlan(stickers, options);
  const spec = OBJECT_SPECS[activeObjectId];

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  // Pre-resample images at chosen DPI
  const resampledCache = new Map<string, string>();
  await Promise.all(
    plan.placements.map(async (item) => {
      const px = computeTargetPixelSize(item.widthMm, item.heightMm, item.bleedMm, plan.dpi);
      const cacheKey = `${item.sticker.dataUrl}|${px.widthPx}x${px.heightPx}`;
      if (!resampledCache.has(cacheKey)) {
        const resampled = await resampleImageForPrint(
          item.sticker.dataUrl,
          px.widthPx,
          px.heightPx,
        );
        resampledCache.set(cacheKey, resampled);
      }
    }),
  );

  for (let p = 1; p <= plan.pageCount; p++) {
    if (p > 1) {
      doc.addPage('a4', 'portrait');
    }

    // Header
    doc.setFont('courier', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(20, 20, 20);
    doc.text('STICKER CLICKER // PRINT & CUT SHEET', SHEET_MARGIN_MM, SHEET_MARGIN_MM + 4);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(90, 90, 95);
    doc.text(
      `TARGET: ${spec.label.toUpperCase()} (${spec.dimensionsLabel})  ·  ${stickers.length} STICKER${stickers.length === 1 ? '' : 'S'}  ·  ${plan.dpi} DPI  ·  BLEED ${plan.bleedMm}MM  ·  PAGE ${p}/${plan.pageCount}`,
      SHEET_MARGIN_MM,
      SHEET_MARGIN_MM + 10,
    );

    // 50 mm Real-Scale Calibration Ruler (Top Right)
    const rulerEndX = A4_WIDTH_MM - SHEET_MARGIN_MM;
    const rulerStartX = rulerEndX - 50;
    const rulerY = SHEET_MARGIN_MM + 6;
    doc.setDrawColor(35, 35, 40);
    doc.setLineWidth(0.35);
    doc.line(rulerStartX, rulerY, rulerEndX, rulerY);
    for (let mm = 0; mm <= 50; mm += 10) {
      const tx = rulerStartX + mm;
      const tickH = mm === 0 || mm === 50 ? 3 : 2;
      doc.line(tx, rulerY - tickH, tx, rulerY + tickH * 0.5);
    }
    doc.setFontSize(7);
    doc.setTextColor(70, 70, 75);
    doc.text('0', rulerStartX - 1, rulerY + 4.5);
    doc.text('50 mm SCALE CHECK', rulerEndX - 27, rulerY + 4.5);

    // Divider line
    doc.setDrawColor(215, 215, 220);
    doc.setLineWidth(0.25);
    doc.line(
      SHEET_MARGIN_MM,
      SHEET_MARGIN_MM + 15.5,
      A4_WIDTH_MM - SHEET_MARGIN_MM,
      SHEET_MARGIN_MM + 15.5,
    );

    const pageItems = plan.placements.filter((item) => item.page === p);

    for (const item of pageItems) {
      const { trimBox, bleedBox, bleedMm, sticker, finish } = item;

      // Bleed zone subtle outline
      if (bleedMm > 0 && includeCropMarks) {
        doc.setFillColor(248, 249, 250);
        doc.setDrawColor(220, 224, 228);
        doc.setLineWidth(0.15);
        doc.rect(bleedBox.xMm, bleedBox.yMm, bleedBox.widthMm, bleedBox.heightMm, 'FD');
      }

      // Draw sticker artwork resampled at target DPI filling the bleed box
      const px = computeTargetPixelSize(item.widthMm, item.heightMm, bleedMm, plan.dpi);
      const cacheKey = `${sticker.dataUrl}|${px.widthPx}x${px.heightPx}`;
      const imageToEmbed = resampledCache.get(cacheKey) ?? sticker.dataUrl;
      doc.addImage(
        imageToEmbed,
        'PNG',
        bleedBox.xMm,
        bleedBox.yMm,
        bleedBox.widthMm,
        bleedBox.heightMm,
        undefined,
        'FAST',
      );

      // Dashed trim / die-cut guide on top of bleed boundary
      if (includeCutGuides) {
        doc.setDrawColor(140, 145, 155);
        doc.setLineWidth(0.2);
        doc.setLineDashPattern([1.4, 1.4], 0);
        doc.rect(trimBox.xMm, trimBox.yMm, trimBox.widthMm, trimBox.heightMm);
        doc.setLineDashPattern([], 0);
      }

      // Outside corner crop marks extending beyond bleed margin
      if (includeCropMarks) {
        drawOutsideCropMarks(
          doc,
          trimBox,
          bleedMm,
          item.cropMarkOffsetMm,
          item.cropMarkLengthMm,
        );
      }

      // Size & finish caption below bleed box
      if (includeLabels) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(95, 95, 105);
        const wLabel = Math.round(trimBox.widthMm);
        const hLabel = Math.round(trimBox.heightMm);
        const finishLabel = FINISH_BADGE_MAP[finish] ?? 'GLOSSY';
        doc.text(
          `${wLabel}×${hLabel}mm · ${finishLabel}`,
          trimBox.xMm,
          trimBox.yMm +
            trimBox.heightMm +
            bleedMm +
            (includeCropMarks ? item.cropMarkOffsetMm + item.cropMarkLengthMm + 3.0 : 3.6),
        );
      }
    }

    // Footer tip
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(120, 120, 125);
    doc.text(
      'PRINT AT 100% (ACTUAL SIZE) ON A4 STICKER PAPER — VERIFY 50 MM RULER BEFORE CUTTING.',
      SHEET_MARGIN_MM,
      A4_HEIGHT_MM - SHEET_MARGIN_MM + 2,
    );
  }

  const fileSlug = `${activeObjectId}-stickers-a4-${plan.dpi}dpi.pdf`;
  doc.save(fileSlug);
}

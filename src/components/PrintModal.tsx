/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { OBJECT_SPECS, PlacedSticker, StickerFinish, TargetObjectId } from '../types/sticker';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  DEFAULT_BLEED_MM,
  DEFAULT_DPI,
  PdfDpiOption,
  buildA4SheetPlan,
  computeTargetPixelSize,
  exportStickersToA4Pdf,
} from '../utils/pdfExport';
import { asmrAudio } from '../utils/asmrAudio';

interface PrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeObjectId: TargetObjectId;
  placedStickers: PlacedSticker[];
}

const FINISH_SHORT: Record<StickerFinish, string> = {
  matte: 'MATTE',
  glossy: 'GLOSSY',
  holographic: 'HOLO',
  glitter: 'GLITTER',
};

export const PrintModal: React.FC<PrintModalProps> = ({
  isOpen,
  onClose,
  activeObjectId,
  placedStickers,
}) => {
  const [includeCutGuides, setIncludeCutGuides] = useState(true);
  const [includeCropMarks, setIncludeCropMarks] = useState(true);
  const [includeLabels, setIncludeLabels] = useState(true);
  const [bleedMm, setBleedMm] = useState<number>(DEFAULT_BLEED_MM);
  const [dpi, setDpi] = useState<PdfDpiOption>(DEFAULT_DPI);
  const [scope, setScope] = useState<'current' | 'all'>('current');
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const stickersToExport = useMemo(() => {
    if (scope === 'all') return placedStickers;
    return placedStickers.filter((s) => s.objectId === activeObjectId);
  }, [placedStickers, activeObjectId, scope]);

  const plan = useMemo(
    () =>
      buildA4SheetPlan(stickersToExport, {
        includeCutGuides,
        includeCropMarks,
        includeLabels,
        bleedMm,
        dpi,
      }),
    [stickersToExport, includeCutGuides, includeCropMarks, includeLabels, bleedMm, dpi],
  );

  if (!isOpen) return null;

  const spec = OBJECT_SPECS[activeObjectId];
  const pages = Array.from({ length: plan.pageCount }, (_, i) => i + 1);
  const samplePlacement = plan.placements[0] ?? null;
  const samplePx = samplePlacement
    ? computeTargetPixelSize(
        samplePlacement.widthMm,
        samplePlacement.heightMm,
        samplePlacement.bleedMm,
        dpi,
      )
    : null;

  const handleDownloadPdf = async () => {
    if (stickersToExport.length === 0 || isExporting) return;
    setExportError(null);
    setIsExporting(true);
    asmrAudio.playUiClick('print');
    try {
      await exportStickersToA4Pdf(stickersToExport, activeObjectId, {
        includeCutGuides,
        includeCropMarks,
        includeLabels,
        bleedMm,
        dpi,
      });
      onClose();
    } catch (err: unknown) {
      setExportError(err instanceof Error ? err.message : 'Failed to generate A4 PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-modal-title"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] border border-[#1A1A1A] bg-white flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-[#1A1A1A] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="print-modal-title" className="text-base font-bold text-[#141414]">
              A4 PRINT &amp; CUT SHEET (1:1 REAL-LIFE SCALE)
            </h2>
            <p className="text-xs text-zinc-600 tabular-nums">
              {spec.label} ({spec.dimensionsLabel}) · {stickersToExport.length} sticker
              {stickersToExport.length === 1 ? '' : 's'} · {plan.pageCount} A4 page
              {plan.pageCount === 1 ? '' : 's'} · {dpi} DPI · {bleedMm} mm bleed
              {samplePx ? ` (e.g. ${samplePx.widthPx}×${samplePx.heightPx} px)` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              asmrAudio.playUiClick('soft');
              onClose();
            }}
            className="px-3 py-1 text-xs border border-[#1A1A1A] bg-white hover:bg-zinc-100 cursor-pointer whitespace-nowrap"
          >
            CLOSE
          </button>
        </div>

        {/* Options Bar */}
        <div className="px-5 py-3 border-b border-zinc-200 bg-[#fafafa] flex flex-col gap-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Scope */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  asmrAudio.playUiClick('soft');
                  setScope('current');
                }}
                aria-pressed={scope === 'current'}
                className={`px-2.5 py-1 border cursor-pointer whitespace-nowrap ${
                  scope === 'current'
                    ? 'border-[#1A1A1A] bg-[#141414] text-white font-semibold'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#1A1A1A]'
                }`}
              >
                {spec.label} Only ({placedStickers.filter((s) => s.objectId === activeObjectId).length})
              </button>
              <button
                type="button"
                onClick={() => {
                  asmrAudio.playUiClick('soft');
                  setScope('all');
                }}
                aria-pressed={scope === 'all'}
                className={`px-2.5 py-1 border cursor-pointer whitespace-nowrap ${
                  scope === 'all'
                    ? 'border-[#1A1A1A] bg-[#141414] text-white font-semibold'
                    : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#1A1A1A]'
                }`}
              >
                All Objects ({placedStickers.length})
              </button>
            </div>

            {/* Bleed + DPI controls */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-1.5" role="group" aria-label="Bleed margin">
                <span className="text-zinc-500">BLEED</span>
                {[0, 2, 3].map((val) => (
                  <button
                    key={val}
                    type="button"
                    data-bleed-option={val}
                    aria-pressed={bleedMm === val}
                    onClick={() => {
                      asmrAudio.playUiClick('soft');
                      setBleedMm(val);
                    }}
                    className={`px-2 py-0.5 border tabular-nums cursor-pointer ${
                      bleedMm === val
                        ? 'border-[#1A1A1A] bg-[#141414] text-white font-semibold'
                        : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#1A1A1A]'
                    }`}
                  >
                    {val}mm
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5" role="group" aria-label="Export resolution">
                <span className="text-zinc-500">DPI</span>
                {([150, 300] as PdfDpiOption[]).map((val) => (
                  <button
                    key={val}
                    type="button"
                    data-dpi-option={val}
                    aria-pressed={dpi === val}
                    onClick={() => {
                      asmrAudio.playUiClick('soft');
                      setDpi(val);
                    }}
                    className={`px-2 py-0.5 border tabular-nums cursor-pointer ${
                      dpi === val
                        ? 'border-[#1A1A1A] bg-[#141414] text-white font-semibold'
                        : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#1A1A1A]'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCropMarks}
                onChange={(e) => {
                  asmrAudio.playUiClick('soft');
                  setIncludeCropMarks(e.target.checked);
                }}
                className="accent-[#141414]"
              />
              <span>Outside crop marks &amp; bleed zone</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCutGuides}
                onChange={(e) => {
                  asmrAudio.playUiClick('soft');
                  setIncludeCutGuides(e.target.checked);
                }}
                className="accent-[#141414]"
              />
              <span>Dashed cut outline</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeLabels}
                onChange={(e) => {
                  asmrAudio.playUiClick('soft');
                  setIncludeLabels(e.target.checked);
                }}
                className="accent-[#141414]"
              />
              <span>Size &amp; finish labels</span>
            </label>
          </div>
        </div>

        {/* A4 Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-6 bg-zinc-100 flex flex-col items-center gap-6">
          {stickersToExport.length === 0 ? (
            <div className="w-full max-w-md border border-dashed border-zinc-400 bg-white p-8 text-center">
              <p className="text-sm font-semibold text-[#141414]">
                No stickers placed on {spec.label} yet
              </p>
              <p className="text-xs text-zinc-600 mt-1.5">
                Print a sticker on the left and drag it onto the 3D {spec.label.toLowerCase()} in
                the center to add it to your real-scale A4 sheet.
              </p>
            </div>
          ) : (
            pages.map((pageNum) => {
              const items = plan.placements.filter((p) => p.page === pageNum);
              return (
                <div
                  key={pageNum}
                  data-print-page={pageNum}
                  className="relative bg-white border border-[#1A1A1A] shadow-sm w-full max-w-[460px]"
                  style={{ aspectRatio: `${A4_WIDTH_MM} / ${A4_HEIGHT_MM}` }}
                >
                  {/* Sheet Header */}
                  <div
                    className="absolute text-[9px] text-[#141414] font-bold flex justify-between items-start"
                    style={{
                      left: `${(14 / A4_WIDTH_MM) * 100}%`,
                      right: `${(14 / A4_WIDTH_MM) * 100}%`,
                      top: `${(12 / A4_HEIGHT_MM) * 100}%`,
                    }}
                  >
                    <div>
                      <div>STICKER CLICKER // PRINT &amp; CUT</div>
                      <div className="font-normal text-[7.5px] text-zinc-500">
                        {spec.label.toUpperCase()} · {dpi} DPI · {bleedMm}MM BLEED · PAGE {pageNum}/{plan.pageCount}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="border-b border-[#141414] w-20 h-2 ml-auto" />
                      <div className="font-normal text-[7px] text-zinc-500 mt-0.5">
                        50 mm SCALE CHECK
                      </div>
                    </div>
                  </div>

                  {/* Packed Stickers with Bleed Box + Trim Box + Outside Crop Marks */}
                  {items.map((item) => {
                    const { trimBox, bleedBox, cropMarkOffsetMm, cropMarkLengthMm, finish } = item;
                    const bleedPctL = (bleedBox.xMm / A4_WIDTH_MM) * 100;
                    const bleedPctT = (bleedBox.yMm / A4_HEIGHT_MM) * 100;
                    const bleedPctW = (bleedBox.widthMm / A4_WIDTH_MM) * 100;
                    const bleedPctH = (bleedBox.heightMm / A4_HEIGHT_MM) * 100;
                    const trimPctL = (trimBox.xMm / A4_WIDTH_MM) * 100;
                    const trimPctT = (trimBox.yMm / A4_HEIGHT_MM) * 100;
                    const trimPctW = (trimBox.widthMm / A4_WIDTH_MM) * 100;
                    const trimPctH = (trimBox.heightMm / A4_HEIGHT_MM) * 100;

                    return (
                      <React.Fragment key={`${item.sticker.id}-${trimBox.xMm}-${trimBox.yMm}`}>
                        {/* Bleed Box & Artwork */}
                        <div
                          className={`absolute flex items-center justify-center ${
                            item.bleedMm > 0 && includeCropMarks
                              ? 'bg-zinc-50 border border-zinc-200'
                              : ''
                          }`}
                          style={{
                            left: `${bleedPctL}%`,
                            top: `${bleedPctT}%`,
                            width: `${bleedPctW}%`,
                            height: `${bleedPctH}%`,
                          }}
                        >
                          <img
                            src={item.sticker.dataUrl}
                            alt={item.sticker.title}
                            className="w-full h-full object-contain"
                          />
                        </div>

                        {/* Trim Cut Guide */}
                        {includeCutGuides && (
                          <div
                            className="absolute pointer-events-none border border-dashed border-zinc-500"
                            style={{
                              left: `${trimPctL}%`,
                              top: `${trimPctT}%`,
                              width: `${trimPctW}%`,
                              height: `${trimPctH}%`,
                            }}
                          />
                        )}

                        {/* Outside Corner Crop Marks aligned to trim box, beyond bleed */}
                        {includeCropMarks && (() => {
                          const startOut = item.bleedMm + cropMarkOffsetMm;
                          const endOut = startOut + cropMarkLengthMm;
                          const lenX = (cropMarkLengthMm / A4_WIDTH_MM) * 100;
                          const lenY = (cropMarkLengthMm / A4_HEIGHT_MM) * 100;
                          const xL = ((trimBox.xMm - endOut) / A4_WIDTH_MM) * 100;
                          const xR = ((trimBox.xMm + trimBox.widthMm + startOut) / A4_WIDTH_MM) * 100;
                          const yT = ((trimBox.yMm - endOut) / A4_HEIGHT_MM) * 100;
                          const yB = ((trimBox.yMm + trimBox.heightMm + startOut) / A4_HEIGHT_MM) * 100;
                          const trimRight = trimPctL + trimPctW;
                          const trimBottom = trimPctT + trimPctH;

                          return (
                            <>
                              {/* Top-left */}
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${xL}%`, top: `${trimPctT}%`, width: `${lenX}%`, height: '1px' }} />
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${trimPctL}%`, top: `${yT}%`, width: '1px', height: `${lenY}%` }} />
                              {/* Top-right */}
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${xR}%`, top: `${trimPctT}%`, width: `${lenX}%`, height: '1px' }} />
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${trimRight}%`, top: `${yT}%`, width: '1px', height: `${lenY}%` }} />
                              {/* Bottom-left */}
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${xL}%`, top: `${trimBottom}%`, width: `${lenX}%`, height: '1px' }} />
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${trimPctL}%`, top: `${yB}%`, width: '1px', height: `${lenY}%` }} />
                              {/* Bottom-right */}
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${xR}%`, top: `${trimBottom}%`, width: `${lenX}%`, height: '1px' }} />
                              <div className="absolute bg-[#2d2d34]" style={{ left: `${trimRight}%`, top: `${yB}%`, width: '1px', height: `${lenY}%` }} />
                            </>
                          );
                        })()}

                        {/* Size & Finish Label */}
                        {includeLabels && (
                          <span
                            className="absolute text-[7px] text-zinc-500 tabular-nums whitespace-nowrap"
                            style={{
                              left: `${trimPctL}%`,
                              top: `${((trimBox.yMm + trimBox.heightMm + item.bleedMm + (includeCropMarks ? cropMarkOffsetMm + cropMarkLengthMm + 1.4 : 1.6)) / A4_HEIGHT_MM) * 100}%`,
                            }}
                          >
                            {Math.round(trimBox.widthMm)}×{Math.round(trimBox.heightMm)}mm ·{' '}
                            {FINISH_SHORT[finish]}
                          </span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Action */}
        <div className="px-4 sm:px-5 py-3 border-t border-[#1A1A1A] bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs text-zinc-600">
              Print PDF at 100% Actual Size on A4 paper for exact real-world dimensions.
            </span>
            {exportError && <span className="text-[11px] text-red-600">{exportError}</span>}
          </div>
          <button
            type="button"
            disabled={stickersToExport.length === 0 || isExporting}
            onClick={() => void handleDownloadPdf()}
            className="px-5 py-2 rounded-xl border border-[#1A1A1A] bg-[#9CE023] text-[#141414] text-xs font-bold tracking-wider hover:bg-[#8ed01b] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            {isExporting ? 'GENERATING PDF...' : 'DOWNLOAD A4 PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};

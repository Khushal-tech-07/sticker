/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef } from 'react';
import { GeneratedSticker, PrintedPaper } from '../types/sticker';
import { asmrAudio } from '../utils/asmrAudio';
import { downloadStickerPng } from '../utils/stickerRasterizer';

export interface PrinterPeelState {
  stickerId: string;
  progress: number;
  complete: boolean;
  angleDeg: number;
}

interface PrinterPanelProps {
  prompt: string;
  onPromptChange: (val: string) => void;
  onGenerate: () => void;
  isStudioOpen: boolean;
  onOpenStudio: () => void;
  onUploadStickerPng: (file: File) => void;
  isGenerating: boolean;
  error: string | null;
  printedPaper: PrintedPaper | null;
  isDraggingPaperFromPrinter: boolean;
  peelState: PrinterPeelState | null;
  onStartDragSticker: (
    sticker: GeneratedSticker,
    clientX: number,
    clientY: number,
    grabOrigin: { x: number; y: number },
    angleDeg: number,
  ) => void;
  onStartDragPaper: (paper: PrintedPaper, clientX: number, clientY: number) => void;
  onReturnPaperToPrinter?: () => void;
}

export const PrinterPanel: React.FC<PrinterPanelProps> = ({
  prompt,
  onPromptChange,
  onGenerate,
  isStudioOpen,
  onOpenStudio,
  onUploadStickerPng,
  isGenerating,
  error,
  printedPaper,
  isDraggingPaperFromPrinter,
  peelState,
  onStartDragSticker,
  onStartDragPaper,
  onReturnPaperToPrinter,
}) => {
  const pngInputRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    asmrAudio.playKeystroke(e.key);
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isGenerating && prompt.trim()) {
        onGenerate();
      }
    }
  };

  const handlePngUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadStickerPng(file);
    }
    e.target.value = '';
  };

  const isActivelyPeeling = Boolean(
    !isGenerating &&
      printedPaper &&
      peelState !== null &&
      peelState.stickerId === printedPaper.sticker.id &&
      !peelState.complete &&
      peelState.progress > 0,
  );

  return (
    <div className="flex flex-col items-center w-full max-w-[320px] md:w-[280px] xl:w-[312px] select-none">
      {/* Paper emergence viewport: clips at printer lip while emerging, unclipped & above printer while peeling */}
      <div
        className={`w-[80%] flex flex-col justify-end ${
          printedPaper && !isGenerating
            ? 'min-h-[164px] md:min-h-[204px] xl:min-h-[228px]'
            : 'min-h-[12px] md:min-h-[28px] lg:min-h-[204px] xl:min-h-[228px]'
        } ${
          isActivelyPeeling ? 'relative z-30' : ''
        }`}
        style={isActivelyPeeling ? undefined : { clipPath: 'inset(-260px -260px 0px -260px)' }}
      >
        {!isGenerating && printedPaper && (() => {
          const isActivePeel =
            peelState !== null && peelState.stickerId === printedPaper.sticker.id;
          const peelProgress = isActivePeel
            ? peelState.complete
              ? 1
              : peelState.progress
            : 0;
          const peelAngle = isActivePeel ? peelState.angleDeg : 315;
          const cutPct = 5 + peelProgress * 91;
          const peelRad = (peelAngle * Math.PI) / 180;
          const gradSpan = Math.abs(Math.cos(peelRad)) + Math.abs(Math.sin(peelRad));
          const yHingePct = -((cutPct - 50) * gradSpan);
          const curlArchScale = 0.88 - Math.sin(peelProgress * Math.PI) * 0.08;
          const curlTiltDeg = -20 - peelProgress * 14;
          const flapShadowBlur = Math.round(5 + peelProgress * 11);
          const flapShadowOpacity = (0.16 + peelProgress * 0.14).toFixed(2);
          const isFullyPeeled = !printedPaper.hasStickerOnSheet || (isActivePeel && peelState.complete);

          if (isDraggingPaperFromPrinter) {
            return (
              <div
                key={`${printedPaper.sticker.id}-lifted`}
                role="button"
                tabIndex={0}
                aria-label="Return carried paper sheet to printer"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onReturnPaperToPrinter?.();
                }}
                className="w-full aspect-square border border-dashed border-b-0 border-zinc-300 bg-zinc-50/50 cursor-pointer hover:bg-zinc-100/70 transition-colors"
              />
            );
          }

          return (
            <div
              key={printedPaper.sticker.id}
              role="button"
              tabIndex={0}
              aria-label={
                printedPaper.hasStickerOnSheet
                  ? `Drag whole ${printedPaper.sticker.title} paper sheet`
                  : `Drag empty paper sheet`
              }
              onPointerDown={(e) => {
                e.preventDefault();
                onStartDragPaper(printedPaper, e.clientX, e.clientY);
              }}
              className="animate-paper-emerge w-full aspect-square border border-b-0 border-[#1A1A1A] bg-white flex flex-col items-center justify-center p-3 relative cursor-grab active:cursor-grabbing touch-none"
            >
              {/* Center sticker + gradual real-life 3D folded vinyl peel from grab spot */}
              <div className="relative w-[74%] h-[74%] flex items-center justify-center">
                {/* Glossy silicone release-liner imprint revealed gradually beneath the peeling sticker */}
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 pointer-events-none ${
                    isFullyPeeled ? 'animate-liner-settle' : ''
                  }`}
                  style={{
                    opacity: isFullyPeeled ? 1 : peelProgress > 0 ? 0.96 : 0,
                    WebkitMaskImage: `url(${printedPaper.sticker.dataUrl})`,
                    maskImage: `url(${printedPaper.sticker.dataUrl})`,
                    WebkitMaskSize: 'contain',
                    maskSize: 'contain',
                    WebkitMaskRepeat: 'no-repeat',
                    maskRepeat: 'no-repeat',
                    WebkitMaskPosition: 'center',
                    maskPosition: 'center',
                    background:
                      'linear-gradient(135deg, rgba(226,229,236,0.88) 0%, rgba(246,247,250,0.96) 50%, rgba(218,222,230,0.84) 100%)',
                  }}
                />

                {/* Peelable vinyl sticker with directional cut, crease shadow & folded vinyl flap */}
                {printedPaper.hasStickerOnSheet && !isFullyPeeled && (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`Peel ${printedPaper.sticker.title} sticker`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      const rect = e.currentTarget.getBoundingClientRect();
                      const relX = Math.max(
                        0,
                        Math.min(1, (e.clientX - rect.left) / (rect.width || 1)),
                      );
                      const relY = Math.max(
                        0,
                        Math.min(1, (e.clientY - rect.top) / (rect.height || 1)),
                      );
                      const dx = 0.5 - relX;
                      const dy = 0.5 - relY;
                      const angleDeg =
                        Math.hypot(dx, dy) >= 0.04
                          ? Math.round((Math.atan2(dx, -dy) * 180) / Math.PI)
                          : 315;
                      onStartDragSticker(
                        printedPaper.sticker,
                        e.clientX,
                        e.clientY,
                        { x: relX, y: relY },
                        angleDeg,
                      );
                    }}
                    className="animate-sticker-pop relative w-full h-full flex items-center justify-center touch-none group cursor-grab active:cursor-grabbing"
                  >
                    {/* Adhered flat portion still stuck to the release liner */}
                    <div
                      className="relative w-full h-full flex items-center justify-center"
                      style={{
                        WebkitMaskImage:
                          peelProgress > 0
                            ? `linear-gradient(${peelAngle}deg, transparent ${cutPct}%, black ${cutPct + 0.9}%)`
                            : undefined,
                        maskImage:
                          peelProgress > 0
                            ? `linear-gradient(${peelAngle}deg, transparent ${cutPct}%, black ${cutPct + 0.9}%)`
                            : undefined,
                      }}
                    >
                      <img
                        src={printedPaper.sticker.dataUrl}
                        alt={printedPaper.sticker.title}
                        draggable={false}
                        className={`w-full h-full object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.12)] ${
                          peelProgress === 0
                            ? 'transition-all duration-200 ease-out group-hover:scale-[1.03] group-hover:-translate-y-0.5 group-hover:drop-shadow-[0_7px_11px_rgba(0,0,0,0.17)]'
                            : ''
                        }`}
                      />

                      {/* Soft shadow cast by the curled flap onto the adhered sticker right beside the hinge */}
                      {peelProgress > 0.01 && (
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            WebkitMaskImage: `url(${printedPaper.sticker.dataUrl})`,
                            maskImage: `url(${printedPaper.sticker.dataUrl})`,
                            WebkitMaskSize: 'contain',
                            maskSize: 'contain',
                            WebkitMaskRepeat: 'no-repeat',
                            maskRepeat: 'no-repeat',
                            WebkitMaskPosition: 'center',
                            maskPosition: 'center',
                            background: `linear-gradient(${peelAngle}deg, transparent ${cutPct - 0.5}%, rgba(0,0,0,0.28) ${cutPct + 0.6}%, rgba(0,0,0,0.12) ${cutPct + 6}%, transparent ${cutPct + 18}%)`,
                          }}
                        />
                      )}
                    </div>

                    {/* Folded-over 3D vinyl flap: exact hinge reflection + curled cylindrical shading + subtle ink show-through */}
                    {peelProgress > 0.01 && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          transformStyle: 'preserve-3d',
                          filter: `drop-shadow(0 ${Math.round(3 + peelProgress * 7)}px ${flapShadowBlur}px rgba(0,0,0,${flapShadowOpacity}))`,
                          transform: `rotate(${peelAngle}deg) translateY(${yHingePct.toFixed(2)}%) perspective(360px) rotateX(${curlTiltDeg.toFixed(1)}deg) scaleY(${(-curlArchScale).toFixed(3)}) translateY(${(-yHingePct).toFixed(2)}%) rotate(${-peelAngle}deg)`,
                        }}
                      >
                        {/* Clip strictly to the peeled region (0%..cutPct%) so the flap meets the crease with zero seam */}
                        <div
                          className="w-full h-full"
                          style={{
                            WebkitMaskImage: `linear-gradient(${peelAngle}deg, black ${cutPct}%, transparent ${cutPct + 0.9}%)`,
                            maskImage: `linear-gradient(${peelAngle}deg, black ${cutPct}%, transparent ${cutPct + 0.9}%)`,
                          }}
                        >
                          {/* Die-cut shaped matte-white vinyl backing with subtle mirrored ink bleed-through */}
                          <div
                            className="relative w-full h-full"
                            style={{
                              WebkitMaskImage: `url(${printedPaper.sticker.dataUrl})`,
                              maskImage: `url(${printedPaper.sticker.dataUrl})`,
                              WebkitMaskSize: 'contain',
                              maskSize: 'contain',
                              WebkitMaskRepeat: 'no-repeat',
                              maskRepeat: 'no-repeat',
                              WebkitMaskPosition: 'center',
                              maskPosition: 'center',
                            }}
                          >
                            {/* Base white vinyl adhesive underside */}
                            <div className="absolute inset-0 bg-[#f6f7fa]" />
                            {/* Faint mirrored ink showing subtly through the back of the vinyl */}
                            <img
                              src={printedPaper.sticker.dataUrl}
                              alt=""
                              draggable={false}
                              className="w-full h-full object-contain opacity-[0.17] blur-[0.4px] saturate-75"
                            />
                            {/* Cylindrical curl highlight & crease ambient occlusion */}
                            <div
                              className="absolute inset-0"
                              style={{
                                background: `linear-gradient(${peelAngle}deg, rgba(212,218,228,0.52) 0%, rgba(242,245,250,0.35) ${Math.max(0, cutPct - 20)}%, rgba(255,255,255,0.88) ${Math.max(0, cutPct - 7)}%, rgba(216,220,228,0.55) ${cutPct}%, rgba(255,255,255,0.6) 100%)`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Printer top slot lip */}
      <div className="w-[82%] h-3 border border-b-0 border-[#1A1A1A] bg-white z-10" />

      {/* Main wireframe printer body */}
      <div className="w-full h-[184px] lg:h-[196px] border border-[#1A1A1A] bg-white p-3.5 flex flex-col justify-between">
        <div className="flex-1 flex flex-col min-h-0">
          <textarea
            value={prompt}
            onChange={(e) => onPromptChange(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={4}
            maxLength={280}
            disabled={isGenerating}
            aria-label="Sticker prompt"
            className="w-full flex-1 resize-none bg-transparent text-[14px] leading-snug text-[#141414] focus:outline-none disabled:opacity-60"
          />

          {isGenerating && (
            <div className="flex items-center gap-2 text-[11px] text-zinc-600 mt-1">
              <span className="w-3 h-3 border-2 border-[#1A1A1A] border-t-[#9CE023] rounded-full animate-spin shrink-0" />
              <span>Generating sticker...</span>
            </div>
          )}
          {error && (
            <p className="text-[11px] text-red-600 leading-tight mt-1 line-clamp-2">
              {error}
            </p>
          )}
        </div>

        <input
          ref={pngInputRef}
          type="file"
          accept="image/png,image/webp,image/svg+xml,image/jpeg,image/gif"
          onChange={handlePngUploadChange}
          className="hidden"
          aria-label="Upload pre-made PNG sticker"
        />

        <div className="flex items-center justify-between pt-2 gap-1.5">
          {/* Bottom buttons: PNG upload + STICKER STUDIO */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                asmrAudio.playUiClick('pill');
                pngInputRef.current?.click();
              }}
              disabled={isGenerating}
              title="Upload an already-made PNG sticker to print directly"
              className="h-6 px-2.5 rounded-full border border-[#1A1A1A] bg-white text-[10px] tracking-wide text-[#141414] hover:bg-[#E7F8C8] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 shrink-0"
            >
              <svg
                width="9"
                height="9"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M6 8.5V2M6 2L3.5 4.5M6 2L8.5 4.5M2 9.5H10"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>PNG</span>
            </button>

            {printedPaper?.hasStickerOnSheet && !isGenerating && (
              <button
                type="button"
                onClick={() => {
                  asmrAudio.playUiClick('pill');
                  void downloadStickerPng(
                    printedPaper.sticker.dataUrl,
                    printedPaper.sticker.title,
                  );
                }}
                title="Save printed sticker as PNG"
                aria-label="Save printed sticker as PNG"
                className="h-6 px-2 rounded-full border border-[#1A1A1A] bg-white text-[10px] tracking-wide text-[#141414] hover:bg-[#E7F8C8] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center shrink-0"
              >
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M6 2V8.5M6 8.5L3.5 6M6 8.5L8.5 6M2 10H10"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}

            <button
              type="button"
              aria-pressed={isStudioOpen}
              onClick={() => {
                asmrAudio.playUiClick('pill');
                onOpenStudio();
              }}
              disabled={isGenerating}
              title="Open Sticker Studio with live preview, style presets, and prompt fields"
              className={`h-6 px-2.5 rounded-full border border-[#1A1A1A] text-[10px] tracking-wide text-[#141414] disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isStudioOpen
                  ? 'bg-[#C6EC49] font-bold'
                  : 'bg-white hover:bg-[#E7F8C8]'
              }`}
            >
              STICKER STUDIO
            </button>
          </div>

          {/* ENTER pill button */}
          <button
            type="button"
            onClick={() => {
              asmrAudio.playUiClick('pill');
              onGenerate();
            }}
            disabled={isGenerating || !prompt.trim()}
            className="px-3 py-1 rounded-full border border-[#1A1A1A] bg-white text-[10.5px] font-medium tracking-wide text-[#141414] hover:bg-[#9CE023] disabled:opacity-45 disabled:hover:bg-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isGenerating ? 'PRINTING...' : 'ENTER'}
          </button>
        </div>
      </div>

      <p className="w-full text-[9.5px] leading-tight text-zinc-500 mt-1.5 px-0.5">
        By using this feature, you confirm that you have the necessary rights to any content that
        you upload. Do not generate content that infringes on others&apos; intellectual property or
        privacy rights. Your use of this generative AI service is subject to our{' '}
        <a
          href="https://policies.google.com/terms/generative-ai/use-policy"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-zinc-700"
        >
          Prohibited Use Policy
        </a>
        . Please note that uploads, including those from Google Workspace, may be used to develop
        and improve Google products and services in accordance with our{' '}
        <a
          href="https://ai.google.dev/gemini-api/terms"
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-zinc-700"
        >
          terms
        </a>
        .
      </p>
    </div>
  );
};

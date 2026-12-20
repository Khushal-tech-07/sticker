/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  GeneratedSticker,
  StickerPackPaletteColor,
  StickerPackResult,
} from '../types/sticker';
import {
  downloadStickerPng,
  prepareGeneratedImageSticker,
  rasterizeDieCutSticker,
} from '../utils/stickerRasterizer';
import { asmrAudio } from '../utils/asmrAudio';

interface ReadyPackItem {
  id: string;
  title: string;
  shortCaption: string;
  sticker: GeneratedSticker | null;
  error?: string;
}

interface PackBuilderPanelProps {
  selectedModelId: string;
  onPrintSticker: (sticker: GeneratedSticker) => void;
  onAddPackToRack: (stickers: GeneratedSticker[]) => void;
  onCloseStudio: () => void;
}

export const PackBuilderPanel: React.FC<PackBuilderPanelProps> = ({
  selectedModelId,
  onPrintSticker,
  onAddPackToRack,
  onCloseStudio,
}) => {
  const [theme, setTheme] = useState('');
  const [format, setFormat] = useState<'svg' | 'image'>('svg');
  const [isBuilding, setIsBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [packMeta, setPackMeta] = useState<{
    packTitle: string;
    artStyle: string;
    palette: StickerPackPaletteColor[];
  } | null>(null);
  const [packItems, setPackItems] = useState<ReadyPackItem[]>([]);

  const handleBuildPack = async () => {
    const trimmed = theme.trim();
    if (!trimmed) {
      setError('Enter a theme prompt first (e.g. "cozy matcha cafe" or "retro space skate").');
      return;
    }
    if (isBuilding) return;

    setError(null);
    setIsBuilding(true);
    asmrAudio.playUiClick('print');
    asmrAudio.startPrinterProcessing();

    try {
      const resp = await fetch('/api/generate-sticker-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          theme: trimmed,
          format,
          model: format === 'image' ? selectedModelId : 'gemini-helium',
        }),
      });

      const body = (await resp.json()) as StickerPackResult & { error?: string };
      if (!resp.ok) {
        throw new Error(body.error || 'Could not generate sticker pack.');
      }

      setPackMeta({
        packTitle: body.packTitle,
        artStyle: body.artStyle,
        palette: body.palette ?? [],
      });

      const rasterized = await Promise.all(
        (body.stickers ?? []).map(async (item): Promise<ReadyPackItem> => {
          if (item.error || (!item.svg && !item.imageBase64)) {
            return {
              id: item.id,
              title: item.title,
              shortCaption: item.shortCaption,
              sticker: null,
              error: item.error || 'Generation failed',
            };
          }
          try {
            if (item.imageBase64) {
              const sourceDataUrl = `data:${item.mimeType || 'image/png'};base64,${item.imageBase64}`;
              const prepared = await prepareGeneratedImageSticker(sourceDataUrl);
              return {
                id: item.id,
                title: item.title,
                shortCaption: item.shortCaption,
                sticker: {
                  id: item.id,
                  title: item.title,
                  prompt: item.prompt,
                  svg: '',
                  dataUrl: prepared.dataUrl,
                  aspectRatio: prepared.aspectRatio,
                  createdAt: Date.now(),
                },
              };
            }
            const svgMarkup = item.svg?.trim().startsWith('<svg')
              ? item.svg
              : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${item.svg || ''}</svg>`;
            const svgResult = await rasterizeDieCutSticker(svgMarkup);
            return {
              id: item.id,
              title: item.title,
              shortCaption: item.shortCaption,
              sticker: {
                id: item.id,
                title: item.title,
                prompt: item.prompt,
                svg: svgMarkup,
                dataUrl: svgResult.dataUrl,
                aspectRatio: svgResult.aspectRatio,
                createdAt: Date.now(),
              },
            };
          } catch (rasterErr: unknown) {
            return {
              id: item.id,
              title: item.title,
              shortCaption: item.shortCaption,
              sticker: null,
              error: rasterErr instanceof Error ? rasterErr.message : 'Rasterize failed',
            };
          }
        }),
      );

      setPackItems(rasterized);
      asmrAudio.stopPrinterProcessing();
      asmrAudio.playPaperPrint();
    } catch (err: unknown) {
      asmrAudio.stopPrinterProcessing();
      setError(err instanceof Error ? err.message : 'Pack generation failed.');
    } finally {
      setIsBuilding(false);
    }
  };

  const readyStickers = packItems
    .map((p) => p.sticker)
    .filter((s): s is GeneratedSticker => s !== null);

  return (
    <div role="tabpanel" className="flex flex-col gap-4 pt-1">
      {/* Prompt & Format Controls */}
      <div className="border border-[#1A1A1A] bg-[#f7f7f7] p-3.5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
              6-STICKER COORDINATED PACK
            </h2>
            <p className="text-[11px] text-zinc-600">
              One theme prompt designs 6 die-cut stickers sharing a unified color palette and art style.
            </p>
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Pack output format">
            <button
              type="button"
              data-pack-format="svg"
              aria-pressed={format === 'svg'}
              disabled={isBuilding}
              onClick={() => {
                asmrAudio.playUiClick('soft');
                setFormat('svg');
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer disabled:opacity-50 ${
                format === 'svg'
                  ? 'border-[#141414] bg-[#141414] text-white'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#141414]'
              }`}
            >
              VECTOR SVG
            </button>
            <button
              type="button"
              data-pack-format="image"
              aria-pressed={format === 'image'}
              disabled={isBuilding}
              onClick={() => {
                asmrAudio.playUiClick('soft');
                setFormat('image');
              }}
              className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer disabled:opacity-50 ${
                format === 'image'
                  ? 'border-[#141414] bg-[#141414] text-white'
                  : 'border-zinc-300 bg-white text-zinc-700 hover:border-[#141414]'
              }`}
            >
              PNG IMAGE
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
          <label className="flex-1 border border-[#1A1A1A] bg-white px-3 py-2 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-[#141414]">Pack theme prompt</span>
            <textarea
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
              onKeyDown={(e) => {
                asmrAudio.playKeystroke(e.key);
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isBuilding) {
                  e.preventDefault();
                  void handleBuildPack();
                }
              }}
              rows={2}
              maxLength={240}
              disabled={isBuilding}
              placeholder="e.g. cozy Tokyo midnight ramen bar, retro skate shop mascots, botanical desert greenhouse..."
              className="w-full resize-none bg-transparent text-[13px] leading-snug text-[#141414] placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
            />
          </label>
          <button
            type="button"
            disabled={isBuilding}
            onClick={() => void handleBuildPack()}
            className="px-5 py-3 rounded-xl border border-[#1A1A1A] bg-[#9CE023] text-[#141414] text-xs font-bold tracking-wider hover:bg-[#8ed01b] disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isBuilding ? 'BUILDING 6-PACK...' : 'GENERATE 6-PACK'}
          </button>
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2">
            {error}
          </p>
        )}
      </div>

      {/* Shared Art Style & Palette Swatches */}
      {packMeta && (
        <div className="border border-[#1A1A1A] bg-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-[#141414] uppercase tracking-wide">
              {packMeta.packTitle}
            </div>
            <p className="text-[11px] text-zinc-600 line-clamp-2 mt-0.5">{packMeta.artStyle}</p>
          </div>
          {packMeta.palette.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap" aria-label="Shared pack palette">
              {packMeta.palette.map((color) => (
                <div
                  key={`${color.name}-${color.hex}`}
                  title={`${color.name} (${color.hex})`}
                  className="flex items-center gap-1 border border-zinc-300 bg-[#fafafa] px-1.5 py-0.5"
                >
                  <span
                    className="w-3 h-3 border border-[#1A1A1A] shrink-0"
                    style={{ backgroundColor: color.hex }}
                  />
                  <span className="text-[10px] font-medium text-zinc-700 tabular-nums">
                    {color.hex}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2x3 Sticker Pack Grid */}
      {isBuilding ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-square border border-dashed border-zinc-300 bg-[#fafafa] flex flex-col items-center justify-center gap-2 p-4"
            >
              <div className="w-8 h-8 border-2 border-[#141414] border-t-transparent rounded-full animate-spin" />
              <span className="text-[11px] text-zinc-500">Sticker {idx + 1}/6</span>
            </div>
          ))}
        </div>
      ) : packItems.length > 0 ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {packItems.map((item) => (
              <div
                key={item.id}
                className="border border-[#1A1A1A] bg-[#fafafa] p-2.5 flex flex-col gap-2"
              >
                <div className="aspect-square bg-white border border-zinc-200 flex items-center justify-center p-2">
                  {item.sticker ? (
                    <img
                      src={item.sticker.dataUrl}
                      alt={item.title}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[11px] text-red-600 text-center px-2">
                      {item.error || 'Unavailable'}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#141414] truncate">{item.title}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{item.shortCaption}</div>
                </div>
                {item.sticker && (
                  <div className="flex items-center gap-1 mt-auto">
                    <button
                      type="button"
                      onClick={() => {
                        asmrAudio.playUiClick('print');
                        onPrintSticker(item.sticker!);
                        onCloseStudio();
                      }}
                      className="flex-1 py-1 text-[10px] font-bold border border-[#1A1A1A] bg-[#9CE023] text-[#141414] hover:bg-[#8ed01b] cursor-pointer"
                    >
                      PRINT
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        asmrAudio.playStickerStick();
                        onAddPackToRack([item.sticker!]);
                      }}
                      className="px-2 py-1 text-[10px] font-semibold border border-[#1A1A1A] bg-white text-[#141414] hover:bg-zinc-100 cursor-pointer"
                    >
                      RACK
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        asmrAudio.playUiClick('pill');
                        void downloadStickerPng(item.sticker!.dataUrl, item.title);
                      }}
                      className="px-2 py-1 text-[10px] border border-zinc-300 bg-white text-zinc-700 hover:border-[#1A1A1A] cursor-pointer"
                    >
                      PNG
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {readyStickers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-zinc-600">
                {readyStickers.length} of 6 stickers ready
              </span>
              <button
                type="button"
                onClick={() => {
                  asmrAudio.playPaperPrint();
                  onAddPackToRack(readyStickers);
                  onCloseStudio();
                }}
                className="px-4 py-2 rounded-full border border-[#1A1A1A] bg-[#141414] text-white text-xs font-bold tracking-wider hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
              >
                LOAD ALL {readyStickers.length} TO RACK
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="border border-dashed border-zinc-300 bg-[#fafafa] px-5 py-8 text-center">
          <p className="text-xs font-semibold text-[#141414]">
            Ready to build a matching 6-sticker sheet
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Type any theme above and click Generate 6-Pack to create a cohesive palette, art style, and 6 die-cut stickers ready to print or load onto the spinning rack.
          </p>
        </div>
      )}
    </div>
  );
};

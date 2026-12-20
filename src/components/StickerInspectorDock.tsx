/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  BackgroundSticker,
  OBJECT_SPECS,
  PlacedSticker,
  STICKER_FINISH_OPTIONS,
  StickerFinish,
  TargetObjectId,
} from '../types/sticker';
import { asmrAudio } from '../utils/asmrAudio';
import { downloadStickerPng } from '../utils/stickerRasterizer';

interface StickerInspectorDockProps {
  activeObjectId: TargetObjectId;
  selectedSticker: PlacedSticker | null;
  selectedBgSticker: BackgroundSticker | null;
  onUpdateSize: (id: string, sizeMm: number) => void;
  onUpdateRotation: (id: string, rotationDeg: number) => void;
  onUpdateFinish: (id: string, finish: StickerFinish) => void;
  onUpdateBgSize: (id: string, sizePx: number) => void;
  onUpdateBgRotation: (id: string, rotationDeg: number) => void;
  onUpdateBgFinish: (id: string, finish: StickerFinish) => void;
  onPickUpSticker: (id: string, clientX?: number, clientY?: number) => void;
  onPickUpBgSticker: (id: string, clientX?: number, clientY?: number) => void;
  onRemoveSticker: (id: string) => void;
  onRemoveBgSticker: (id: string) => void;
  onDeselect: () => void;
}

export const StickerInspectorDock: React.FC<StickerInspectorDockProps> = ({
  activeObjectId,
  selectedSticker,
  selectedBgSticker,
  onUpdateSize,
  onUpdateRotation,
  onUpdateFinish,
  onUpdateBgSize,
  onUpdateBgRotation,
  onUpdateBgFinish,
  onPickUpSticker,
  onPickUpBgSticker,
  onRemoveSticker,
  onRemoveBgSticker,
  onDeselect,
}) => {
  const spec = OBJECT_SPECS[activeObjectId];

  if (!selectedSticker && !selectedBgSticker) {
    return null;
  }

  const isBg = !selectedSticker && selectedBgSticker !== null;
  const activeId = selectedSticker ? selectedSticker.id : selectedBgSticker!.id;
  const activeTitle = selectedSticker ? selectedSticker.title : selectedBgSticker!.title;
  const activeDataUrl = selectedSticker ? selectedSticker.dataUrl : selectedBgSticker!.dataUrl;
  const activeFinish: StickerFinish =
    (selectedSticker ? selectedSticker.finish : selectedBgSticker!.finish) ?? 'glossy';
  const sizeValue = selectedSticker ? selectedSticker.sizeMm : selectedBgSticker!.sizePx;
  const sizeMin = isBg ? 36 : spec.minStickerMm;
  const sizeMax = isBg ? 220 : spec.maxStickerMm;
  const sizeUnit = isBg ? 'px' : 'mm';
  const rotationDeg = selectedSticker ? selectedSticker.rotationDeg : selectedBgSticker!.rotationDeg;

  return (
    <div
      data-selected-finish={activeFinish}
      className="pointer-events-auto border border-[#1A1A1A] bg-white px-3.5 py-2.5 flex flex-col gap-2 shadow-[0_3px_0_rgba(20,20,20,0.08)] max-w-[560px]"
    >
      {/* Row 1: Sticker preview + Material finish toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <img
            src={activeDataUrl}
            alt={activeTitle}
            className="w-7 h-7 object-contain border border-zinc-200 bg-[#fafafa] p-0.5 shrink-0"
          />
          <span className="text-xs font-semibold text-[#141414] truncate max-w-[116px]">
            {activeTitle}
          </span>
        </div>

        <div
          role="group"
          aria-label="Sticker material finish"
          className="flex items-center gap-1"
        >
          <span className="text-[10px] text-zinc-500 mr-1 tracking-wider">FINISH</span>
          {STICKER_FINISH_OPTIONS.map((opt) => {
            const isSelected = activeFinish === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-finish-option={opt.id}
                aria-pressed={isSelected}
                title={opt.description}
                onClick={() => {
                  asmrAudio.playStickerStick(opt.id);
                  if (isBg) onUpdateBgFinish(activeId, opt.id);
                  else onUpdateFinish(activeId, opt.id);
                }}
                className={`px-2 py-0.5 text-[10px] font-semibold tracking-wider border transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'border-[#141414] bg-[#141414] text-white'
                    : 'border-zinc-300 bg-[#fafafa] text-zinc-700 hover:border-[#141414] hover:text-[#141414]'
                }`}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Row 2: Size, Rotate & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1.5 border-t border-zinc-100">
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-[#141414]">
            <span className="text-[10px] text-zinc-500">SIZE</span>
            <input
              type="range"
              min={sizeMin}
              max={sizeMax}
              step={1}
              value={Math.round(sizeValue)}
              onChange={(e) => {
                asmrAudio.playSliderTick();
                const val = Number(e.target.value);
                if (isBg) onUpdateBgSize(activeId, val);
                else onUpdateSize(activeId, val);
              }}
              className="w-16 accent-[#141414] cursor-pointer"
            />
            <span className="tabular-nums font-semibold w-10 text-right text-[11px]">
              {Math.round(sizeValue)}
              {sizeUnit}
            </span>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-[#141414]">
            <span className="text-[10px] text-zinc-500">ROT</span>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={Math.round(rotationDeg)}
              onChange={(e) => {
                asmrAudio.playSliderTick();
                const val = Number(e.target.value);
                if (isBg) onUpdateBgRotation(activeId, val);
                else onUpdateRotation(activeId, val);
              }}
              className="w-16 accent-[#141414] cursor-pointer"
            />
            <span className="tabular-nums font-semibold w-8 text-right text-[11px]">
              {Math.round(rotationDeg)}°
            </span>
          </label>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              if (isBg) onPickUpBgSticker(activeId, e.clientX, e.clientY);
              else onPickUpSticker(activeId, e.clientX, e.clientY);
            }}
            title="Lift sticker back onto mouse to reposition"
            className="px-2 py-1 text-[10px] border border-[#1A1A1A] bg-white text-[#141414] font-medium hover:bg-zinc-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            PICK UP
          </button>
          <button
            type="button"
            onClick={() => {
              asmrAudio.playUiClick('pill');
              void downloadStickerPng(activeDataUrl, activeTitle);
            }}
            title="Save sticker as PNG"
            className="px-2 py-1 text-[10px] border border-[#1A1A1A] bg-white text-[#141414] font-medium hover:bg-zinc-100 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
          >
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={() => {
              asmrAudio.playUiClick('pill');
              if (isBg) onRemoveBgSticker(activeId);
              else onRemoveSticker(activeId);
            }}
            className="px-2 py-1 text-[10px] border border-red-300 text-red-700 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            REMOVE
          </button>
          <button
            type="button"
            onClick={() => {
              asmrAudio.playUiClick('pill');
              onDeselect();
            }}
            className="px-2.5 py-1 text-[10px] border border-[#1A1A1A] bg-[#9CE023] text-[#141414] font-semibold hover:bg-[#8ed01b] transition-colors cursor-pointer whitespace-nowrap"
          >
            DONE
          </button>
        </div>
      </div>
    </div>
  );
};

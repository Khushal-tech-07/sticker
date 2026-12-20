/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { OBJECT_SPECS, TargetObjectId } from '../types/sticker';

interface ObjectSelectorBarProps {
  activeObjectId: TargetObjectId;
  onSelectObject: (id: TargetObjectId) => void;
  stickerCounts: Record<TargetObjectId, number>;
}

const THUMB_SRC: Record<TargetObjectId, string> = {
  chromebook: '/assets/thumb-chromebook.png',
  laptop_lid: '/assets/thumb-laptop-lid.jpg',
  water_bottle: '/assets/thumb-water-bottle.jpg',
  skateboard: '/assets/thumb-skateboard.jpg',
  pixel: '/assets/thumb-pixel.png',
  mouthguard: '/assets/thumb-mouthguard.png',
};

const OBJECT_ORDER: TargetObjectId[] = [
  'chromebook',
  'laptop_lid',
  'water_bottle',
  'skateboard',
  'pixel',
  'mouthguard',
];

const ObjectThumb: React.FC<{ id: TargetObjectId }> = ({ id }) => (
  <img
    src={THUMB_SRC[id]}
    alt=""
    draggable={false}
    className="w-[40px] h-[40px] sm:w-[50px] sm:h-[50px] object-contain pointer-events-none select-none mix-blend-multiply"
  />
);

export const ObjectSelectorBar: React.FC<ObjectSelectorBarProps> = ({
  activeObjectId,
  onSelectObject,
  stickerCounts,
}) => {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        role="group"
        aria-label="3D target objects"
        className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-1.5 sm:gap-2"
      >
        {OBJECT_ORDER.map((id) => {
          const spec = OBJECT_SPECS[id];
          const isActive = activeObjectId === id;
          const count = stickerCounts[id] ?? 0;
          return (
            <button
              key={id}
              type="button"
              data-object-id={id}
              onClick={() => onSelectObject(id)}
              aria-pressed={isActive}
              aria-label={spec.label}
              title={`${spec.label} (${spec.dimensionsLabel})`}
              className={`relative w-[50px] h-[50px] sm:w-[62px] sm:h-[62px] flex items-center justify-center transition-colors duration-150 cursor-pointer bg-[#f5f5f5] shrink-0 ${
                isActive
                  ? 'border-2 border-[#141414] bg-white'
                  : 'border border-[#444444] hover:border-[#141414] hover:bg-white'
              }`}
            >
              <ObjectThumb id={id} />
              {count > 0 && (
                <span className="absolute top-0.5 right-0.5 text-[10px] font-bold tabular-nums text-[#141414] bg-[#9CE023] px-1 leading-tight border border-[#141414]">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 text-xs text-zinc-600 whitespace-nowrap">
        <span className="font-semibold text-[#141414]">
          {OBJECT_SPECS[activeObjectId].label}
        </span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">
          {OBJECT_SPECS[activeObjectId].dimensionsLabel}
        </span>
      </div>
    </div>
  );
};

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  buildA4SheetPlan,
  computeStickerDimensionsMm,
  computeTargetPixelSize,
} from './pdfExport.js';
import type { PlacedSticker } from '../types/sticker.js';

function makeSticker(id: string, sizeMm: number, aspectRatio = 1, finish: PlacedSticker['finish'] = 'glossy'): PlacedSticker {
  return {
    id,
    stickerId: `s-${id}`,
    prompt: 'test',
    title: `Sticker ${id}`,
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    objectId: 'laptop_lid',
    meshName: 'laptop_lid_top',
    localPoint: [0, 0, 0],
    localNormal: [0, 1, 0],
    sizeMm,
    rotationDeg: 0,
    aspectRatio,
    finish,
  };
}

test('computeStickerDimensionsMm preserves aspect ratio and clamps extreme values', () => {
  const wide = computeStickerDimensionsMm(60, 2, 2);
  assert.equal(wide.widthMm, 60);
  assert.equal(wide.heightMm, 30);

  const tall = computeStickerDimensionsMm(60, 0.5, 2);
  assert.equal(tall.widthMm, 30);
  assert.equal(tall.heightMm, 60);

  const tiny = computeStickerDimensionsMm(2, 1, 0);
  assert.equal(tiny.widthMm, 12);
  assert.equal(tiny.heightMm, 12);

  const huge = computeStickerDimensionsMm(400, 1, 3);
  assert.ok(huge.widthMm + 6 < A4_WIDTH_MM);
});

test('computeTargetPixelSize scales millimeter + bleed dimensions cleanly to DPI', () => {
  const px300 = computeTargetPixelSize(50.8, 50.8, 2, 300);
  const px150 = computeTargetPixelSize(50.8, 50.8, 2, 150);
  assert.ok(px300.widthPx > px150.widthPx);
  // 50.8 + 4 = 54.8 mm -> 54.8 / 25.4 * 300 ~= 647 px
  assert.equal(px300.widthPx, 647);
  assert.equal(px300.heightPx, 647);
});

test('buildA4SheetPlan returns empty single page when no stickers exist', () => {
  const plan = buildA4SheetPlan([]);
  assert.equal(plan.pageCount, 1);
  assert.equal(plan.placements.length, 0);
});

test('buildA4SheetPlan expands bleed boxes without overlapping adjacent stickers', () => {
  const stickers = [
    makeSticker('1', 50, 1, 'holographic'),
    makeSticker('2', 50, 1, 'glitter'),
    makeSticker('3', 50, 1.5, 'matte'),
  ];
  const plan = buildA4SheetPlan(stickers, { bleedMm: 3, includeCropMarks: true, dpi: 300 });
  assert.equal(plan.pageCount, 1);
  assert.equal(plan.placements.length, 3);

  for (const p of plan.placements) {
    assert.equal(p.bleedBox.widthMm, p.trimBox.widthMm + 6);
    assert.equal(p.bleedBox.heightMm, p.trimBox.heightMm + 6);
    // Outside crop mark start stays within A4 bounds
    assert.ok(p.trimBox.xMm - p.bleedMm - p.cropMarkOffsetMm >= 0);
    assert.ok(p.trimBox.xMm + p.trimBox.widthMm + p.bleedMm + p.cropMarkOffsetMm <= A4_WIDTH_MM);
    assert.ok(p.trimBox.yMm + p.trimBox.heightMm + p.bleedMm <= A4_HEIGHT_MM);
  }

  // Check pairwise non-overlap of bleed boxes on the same page
  for (let i = 0; i < plan.placements.length; i++) {
    for (let j = i + 1; j < plan.placements.length; j++) {
      const a = plan.placements[i];
      const b = plan.placements[j];
      if (a.page !== b.page) continue;
      const separatedX =
        a.bleedBox.xMm + a.bleedBox.widthMm <= b.bleedBox.xMm ||
        b.bleedBox.xMm + b.bleedBox.widthMm <= a.bleedBox.xMm;
      const separatedY =
        a.bleedBox.yMm + a.bleedBox.heightMm <= b.bleedBox.yMm ||
        b.bleedBox.yMm + b.bleedBox.heightMm <= a.bleedBox.yMm;
      assert.ok(separatedX || separatedY, `Bleed boxes overlapped for ${a.sticker.id} and ${b.sticker.id}`);
    }
  }
});

test('buildA4SheetPlan overflows onto multiple A4 pages cleanly', () => {
  const many = Array.from({ length: 12 }, (_, i) => makeSticker(String(i), 80, 1));
  const plan = buildA4SheetPlan(many, { bleedMm: 2, dpi: 150 });
  assert.ok(plan.pageCount >= 2);
  assert.equal(plan.placements.length, 12);
});

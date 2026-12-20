import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HAPTIC_PATTERNS,
  getFinishStickCueParams,
  getObjectTouchCueParams,
  safeVibrate,
} from './audioHaptics.js';
import type { StickerFinish, TargetObjectId } from '../types/sticker.js';

test('getFinishStickCueParams returns distinct acoustic profiles for all 4 finishes', () => {
  const finishes: StickerFinish[] = ['matte', 'glossy', 'holographic', 'glitter'];
  const cues = finishes.map((f) => getFinishStickCueParams(f));
  const accents = new Set(cues.map((c) => c.accentType));
  assert.equal(accents.size, 4);
  for (const cue of cues) {
    assert.ok(cue.bodyStartHz > cue.bodyEndHz);
    assert.ok(cue.bodyGain > 0);
  }
});

test('getObjectTouchCueParams returns distinct valid cues for all 6 3D objects', () => {
  const objects: TargetObjectId[] = [
    'chromebook',
    'laptop_lid',
    'water_bottle',
    'skateboard',
    'pixel',
    'mouthguard',
  ];
  const starts = new Set<number>();
  for (const id of objects) {
    const cue = getObjectTouchCueParams(id);
    assert.ok(cue.startHz > 0);
    assert.ok(cue.noiseQ > 0);
    starts.add(cue.startHz);
  }
  assert.equal(starts.size, 6);
});

test('safeVibrate respects disabled flag and missing navigator without throwing', () => {
  let calledWith: number | number[] | null = null;
  const mockNav = {
    vibrate: (p: number | number[]) => {
      calledWith = p;
      return true;
    },
  };

  assert.equal(safeVibrate(HAPTIC_PATTERNS.stickerStick, false, mockNav), false);
  assert.equal(calledWith, null);

  assert.equal(safeVibrate(HAPTIC_PATTERNS.paperToss, true, undefined), false);

  assert.equal(safeVibrate(HAPTIC_PATTERNS.stickerStick, true, mockNav), true);
  assert.deepEqual(calledWith, HAPTIC_PATTERNS.stickerStick);
});

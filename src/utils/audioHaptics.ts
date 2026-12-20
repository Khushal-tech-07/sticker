/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { StickerFinish, TargetObjectId } from '../types/sticker';

export interface AudioHapticSettings {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
}

export const AUDIO_PREFS_STORAGE_KEY = 'sticker-clicker-audio-prefs';

export const DEFAULT_AUDIO_PREFS: AudioHapticSettings = {
  soundEnabled: true,
  hapticsEnabled: true,
};

export type HapticEventId =
  | 'uiClick'
  | 'peelStart'
  | 'peelStep'
  | 'peelRelease'
  | 'stickerStick'
  | 'paperPrint'
  | 'paperSlide'
  | 'paperToss'
  | 'objectTouch'
  | 'rackTick'
  | 'caseLatch'
  | 'phoneNotify';

export const HAPTIC_PATTERNS: Record<HapticEventId, number | number[]> = {
  uiClick: 8,
  peelStart: 12,
  peelStep: 6,
  peelRelease: [14, 16, 10],
  stickerStick: [20, 14, 12],
  paperPrint: [18, 22, 18],
  paperSlide: 14,
  paperToss: [12, 20, 16, 18, 10],
  objectTouch: 10,
  rackTick: 5,
  caseLatch: [15, 18, 22],
  phoneNotify: [14, 30, 18],
};

export interface FinishStickCueParams {
  bodyStartHz: number;
  bodyEndHz: number;
  bodyDuration: number;
  bodyGain: number;
  crackleStartHz: number;
  crackleEndHz: number;
  crackleGain: number;
  rubStartHz: number;
  rubEndHz: number;
  rubGain: number;
  accentType: 'none' | 'vinyl_snap' | 'foil_shimmer' | 'glitter_chime';
  accentGain: number;
}

export function getFinishStickCueParams(
  finish: StickerFinish = 'glossy',
): FinishStickCueParams {
  switch (finish) {
    case 'matte':
      return {
        bodyStartHz: 135,
        bodyEndHz: 50,
        bodyDuration: 0.052,
        bodyGain: 0.22,
        crackleStartHz: 1900,
        crackleEndHz: 850,
        crackleGain: 0.11,
        rubStartHz: 1250,
        rubEndHz: 620,
        rubGain: 0.26,
        accentType: 'none',
        accentGain: 0,
      };
    case 'holographic':
      return {
        bodyStartHz: 175,
        bodyEndHz: 62,
        bodyDuration: 0.04,
        bodyGain: 0.24,
        crackleStartHz: 3700,
        crackleEndHz: 1650,
        crackleGain: 0.18,
        rubStartHz: 2300,
        rubEndHz: 1100,
        rubGain: 0.18,
        accentType: 'foil_shimmer',
        accentGain: 0.11,
      };
    case 'glitter':
      return {
        bodyStartHz: 168,
        bodyEndHz: 60,
        bodyDuration: 0.044,
        bodyGain: 0.23,
        crackleStartHz: 4200,
        crackleEndHz: 2050,
        crackleGain: 0.2,
        rubStartHz: 2000,
        rubEndHz: 980,
        rubGain: 0.2,
        accentType: 'glitter_chime',
        accentGain: 0.085,
      };
    case 'glossy':
    default:
      return {
        bodyStartHz: 160,
        bodyEndHz: 56,
        bodyDuration: 0.042,
        bodyGain: 0.25,
        crackleStartHz: 3200,
        crackleEndHz: 1400,
        crackleGain: 0.17,
        rubStartHz: 1800,
        rubEndHz: 880,
        rubGain: 0.22,
        accentType: 'vinyl_snap',
        accentGain: 0.12,
      };
  }
}

export interface ObjectTouchCueParams {
  oscType: 'sine' | 'triangle';
  startHz: number;
  endHz: number;
  duration: number;
  gain: number;
  noiseStartHz: number;
  noiseEndHz: number;
  noiseQ: number;
  noiseDuration: number;
  noiseGain: number;
  overtoneHz?: number;
  overtoneDuration?: number;
  overtoneGain?: number;
}

export function getObjectTouchCueParams(objectId: TargetObjectId): ObjectTouchCueParams {
  switch (objectId) {
    case 'pixel':
      return {
        oscType: 'sine',
        startHz: 520,
        endHz: 220,
        duration: 0.026,
        gain: 0.13,
        noiseStartHz: 3000,
        noiseEndHz: 2200,
        noiseQ: 2.4,
        noiseDuration: 0.015,
        noiseGain: 0.12,
      };
    case 'mouthguard':
      return {
        oscType: 'triangle',
        startHz: 285,
        endHz: 112,
        duration: 0.038,
        gain: 0.15,
        noiseStartHz: 1850,
        noiseEndHz: 1200,
        noiseQ: 1.8,
        noiseDuration: 0.02,
        noiseGain: 0.13,
      };
    case 'laptop_lid':
      return {
        oscType: 'sine',
        startHz: 210,
        endHz: 84,
        duration: 0.042,
        gain: 0.17,
        noiseStartHz: 1450,
        noiseEndHz: 950,
        noiseQ: 2.2,
        noiseDuration: 0.02,
        noiseGain: 0.12,
        overtoneHz: 620,
        overtoneDuration: 0.028,
        overtoneGain: 0.045,
      };
    case 'water_bottle':
      return {
        oscType: 'sine',
        startHz: 460,
        endHz: 390,
        duration: 0.095,
        gain: 0.14,
        noiseStartHz: 2600,
        noiseEndHz: 1800,
        noiseQ: 3.1,
        noiseDuration: 0.022,
        noiseGain: 0.11,
        overtoneHz: 980,
        overtoneDuration: 0.11,
        overtoneGain: 0.055,
      };
    case 'skateboard':
      return {
        oscType: 'triangle',
        startHz: 195,
        endHz: 78,
        duration: 0.052,
        gain: 0.18,
        noiseStartHz: 1250,
        noiseEndHz: 640,
        noiseQ: 1.45,
        noiseDuration: 0.03,
        noiseGain: 0.16,
        overtoneHz: 390,
        overtoneDuration: 0.035,
        overtoneGain: 0.05,
      };
    case 'chromebook':
    default:
      return {
        oscType: 'sine',
        startHz: 235,
        endHz: 92,
        duration: 0.036,
        gain: 0.15,
        noiseStartHz: 1650,
        noiseEndHz: 1100,
        noiseQ: 2.0,
        noiseDuration: 0.018,
        noiseGain: 0.12,
      };
  }
}

export function safeVibrate(
  pattern: number | number[],
  enabled: boolean,
  nav: { vibrate?: (p: number | number[]) => boolean } | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined,
): boolean {
  if (!enabled || !nav || typeof nav.vibrate !== 'function') {
    return false;
  }
  try {
    return Boolean(nav.vibrate(pattern));
  } catch {
    return false;
  }
}

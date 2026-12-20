/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { StickerFinish, TargetObjectId } from '../types/sticker';
import {
  AUDIO_PREFS_STORAGE_KEY,
  AudioHapticSettings,
  DEFAULT_AUDIO_PREFS,
  HAPTIC_PATTERNS,
  HapticEventId,
  getFinishStickCueParams,
  getObjectTouchCueParams,
  safeVibrate,
} from './audioHaptics';

class AsmrAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private adhesiveCrackleBuffer: AudioBuffer | null = null;
  private gearToothBuffer: AudioBuffer | null = null;
  private carriagePassBuffer: AudioBuffer | null = null;
  private lastSliderTickAt = 0;
  private lastRackTickAt = 0;
  private lastMouseDownAt = 0;
  private lastPeelStepAt = 0;
  private pointerDownPos: { x: number; y: number; time: number } | null = null;
  private printerHumStopFn: (() => void) | null = null;
  private unlocked = false;
  private settings: AudioHapticSettings = { ...DEFAULT_AUDIO_PREFS };
  private settingsListeners = new Set<(next: AudioHapticSettings) => void>();

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<AudioHapticSettings>;
          this.settings = {
            soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
            hapticsEnabled:
              typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
          };
        }
      } catch {
        // Ignore storage restrictions
      }
      const handleGlobalPointerDown = (e: PointerEvent) => {
        this.ensureContext();
        this.pointerDownPos = { x: e.clientX, y: e.clientY, time: performance.now() };
        this.playMouseClick('down');
      };

      const handleGlobalPointerUp = (e: PointerEvent) => {
        if (!this.pointerDownPos) return;
        const dist = Math.hypot(
          e.clientX - this.pointerDownPos.x,
          e.clientY - this.pointerDownPos.y,
        );
        const heldMs = performance.now() - this.pointerDownPos.time;
        this.pointerDownPos = null;
        // Subtle Razer micro-switch rebound click on taps & clicks
        if (dist <= 18 && heldMs <= 450) {
          this.playMouseClick('up');
        }
      };

      const unlockOnKey = () => {
        this.ensureContext();
        if (this.unlocked) {
          window.removeEventListener('keydown', unlockOnKey, true);
        }
      };

      window.addEventListener('pointerdown', handleGlobalPointerDown, {
        capture: true,
        passive: true,
      });
      window.addEventListener('pointerup', handleGlobalPointerUp, {
        capture: true,
        passive: true,
      });
      window.addEventListener('keydown', unlockOnKey, { capture: true, passive: true });
    }
  }

  public getSettings(): AudioHapticSettings {
    return { ...this.settings };
  }

  public setSettings(partial: Partial<AudioHapticSettings>): void {
    this.settings = {
      soundEnabled: partial.soundEnabled ?? this.settings.soundEnabled,
      hapticsEnabled: partial.hapticsEnabled ?? this.settings.hapticsEnabled,
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(AUDIO_PREFS_STORAGE_KEY, JSON.stringify(this.settings));
      } catch {
        // Ignore storage restrictions
      }
    }
    if (!this.settings.soundEnabled) {
      this.stopPrinterProcessing();
    }
    const snapshot = this.getSettings();
    this.settingsListeners.forEach((cb) => cb(snapshot));
  }

  public subscribeSettings(cb: (next: AudioHapticSettings) => void): () => void {
    this.settingsListeners.add(cb);
    return () => {
      this.settingsListeners.delete(cb);
    };
  }

  public toggleSound(): boolean {
    const next = !this.settings.soundEnabled;
    this.setSettings({ soundEnabled: next });
    if (next) {
      this.playUiClick('pill');
    }
    return next;
  }

  public toggleHaptics(): boolean {
    const next = !this.settings.hapticsEnabled;
    this.setSettings({ hapticsEnabled: next });
    if (next) {
      this.triggerHaptic('uiClick');
    }
    return next;
  }

  public triggerHaptic(event: HapticEventId): void {
    safeVibrate(HAPTIC_PATTERNS[event], this.settings.hapticsEnabled);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined' || !this.settings.soundEnabled) return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 14;
        compressor.ratio.value = 3.5;
        compressor.attack.value = 0.0015;
        compressor.release.value = 0.11;

        const outGain = this.ctx.createGain();
        outGain.gain.value = 1.08;
        compressor.connect(outGain);
        outGain.connect(this.ctx.destination);
        this.masterGain = compressor as unknown as GainNode;

        this.pinkNoiseBuffer = this.buildPinkNoiseBuffer(this.ctx);
        this.whiteNoiseBuffer = this.buildWhiteNoiseBuffer(this.ctx);
        this.adhesiveCrackleBuffer = this.buildAdhesiveCrackleBuffer(this.ctx);
        this.gearToothBuffer = this.buildGearToothBuffer(this.ctx);
        this.carriagePassBuffer = this.buildInkjetCarriagePassBuffer(this.ctx);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.ctx.state === 'running') {
        this.unlocked = true;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private buildPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.6);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.24));
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private buildWhiteNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 1.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Stochastic adhesive micro-fracture impulses + taut vinyl stretch hiss.
   * Produces realistic dry peeling crackle when shaped through bandpass filters.
   */
  private buildAdhesiveCrackleBuffer(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * 1.5);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);

    let env = 0;
    let polarity = 1;
    let nextCrackIn = Math.floor(sr * 0.004);
    let lpState = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Subtle continuous dry-tack hiss floor
      lpState = lpState * 0.58 + white * 0.42;
      let sample = white * 0.065 + lpState * 0.045;

      nextCrackIn--;
      if (nextCrackIn <= 0) {
        // Trigger a realistic microscopic adhesive fibril snap (0.35ms - 1.5ms)
        env = 0.35 + Math.random() * 0.65;
        polarity = Math.random() < 0.5 ? 1 : -1;
        // Irregular spacing between 2.5ms and 16ms so crackles sound organic, not pitched
        nextCrackIn = Math.floor(sr * (0.0025 + Math.pow(Math.random(), 1.4) * 0.014));
      }

      if (env > 0.002) {
        sample += polarity * env * (0.65 + white * 0.35);
        env *= 0.915;
      }

      data[i] = Math.max(-1, Math.min(1, sample * 0.95));
    }
    return buffer;
  }

  /**
   * Mechanical plastic printer gear-tooth & rubber platen friction buffer.
   */
  private buildGearToothBuffer(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * 1.2);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);

    let toothEnv = 0;
    let toothPeriod = Math.floor(sr / 48);
    let toothCounter = toothPeriod;
    let prev = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      prev = prev * 0.72 + white * 0.28;
      toothCounter--;
      if (toothCounter <= 0) {
        toothEnv = 0.42 + Math.random() * 0.58;
        // Slight mechanical tooth jitter (~42-56 Hz roller cadence)
        toothPeriod = Math.floor(sr / (42 + Math.random() * 14));
        toothCounter = toothPeriod;
      }

      const burst = toothEnv * (white * 0.68 + prev * 0.32);
      toothEnv *= 0.94;
      const bed = prev * 0.14;
      data[i] = Math.max(-1, Math.min(1, (burst + bed) * 0.85));
    }
    return buffer;
  }

  /**
   * Realistic desktop inkjet printhead carriage sweep waveform:
   * stepper acceleration -> belt-driven cruise with tooth jitter -> deceleration + ink spray micro-hiss.
   */
  private buildInkjetCarriagePassBuffer(ctx: AudioContext): AudioBuffer {
    const sr = ctx.sampleRate;
    const dur = 0.21;
    const length = Math.floor(sr * dur);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);

    let phase = 0;
    let beltPhase = 0;
    let lpNoise = 0;

    for (let i = 0; i < length; i++) {
      const u = i / length;
      // Smooth trapezoid acceleration/deceleration profile of a belt printhead
      const vel = Math.pow(Math.sin(Math.PI * u), 0.55);
      // Realistic stepper motor pitch sweep (~310 Hz idle -> ~670 Hz cruise)
      const motorHz = 310 + vel * 365;
      phase += (2 * Math.PI * motorHz) / sr;
      // Belt-tooth chatter modulation (~54 Hz)
      beltPhase += (2 * Math.PI * (48 + vel * 18)) / sr;
      const beltMod = 0.72 + 0.28 * Math.sin(beltPhase);

      // Stepper harmonic waveform (clipped rounded pulse, not sterile pure sine)
      const h1 = Math.sin(phase);
      const h2 = 0.45 * Math.sin(phase * 2 + 0.3);
      const h3 = 0.28 * Math.sin(phase * 3);
      const motor = (h1 + h2 + h3) * 0.38 * beltMod;

      const white = Math.random() * 2 - 1;
      lpNoise = lpNoise * 0.65 + white * 0.35;
      // Carriage slider friction + crisp piezo ink droplet spray in cruise region
      const nozzleGate = u > 0.14 && u < 0.86 ? 1 : 0.3;
      const friction = (white * 0.24 * nozzleGate + lpNoise * 0.28) * vel;

      // Envelope fades cleanly at endpoints
      const env = Math.min(1, u / 0.06) * Math.min(1, (1 - u) / 0.08);
      data[i] = Math.max(-1, Math.min(1, (motor + friction) * env * 0.92));
    }
    return buffer;
  }

  private connectWithPan(node: AudioNode, pan = 0): void {
    const ctx = this.ctx;
    const dest = this.masterGain;
    if (!ctx || !dest) return;
    if (typeof ctx.createStereoPanner === 'function' && Math.abs(pan) > 0.01) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.6, Math.min(0.6, pan));
      node.connect(panner);
      panner.connect(dest);
    } else {
      node.connect(dest);
    }
  }

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    durationSec: number,
    peakGain: number,
    delaySec = 0,
    pan = 0,
    filterHz = 2800,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delaySec;

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + durationSec);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(filterHz, t0);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.0025, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

    osc.connect(lp);
    lp.connect(gain);
    this.connectWithPan(gain, pan);

    osc.start(t0);
    osc.stop(t0 + durationSec + 0.015);
  }

  private playBufferFiltered(
    buffer: AudioBuffer | null,
    filterType: BiquadFilterType,
    startHz: number,
    endHz: number,
    q: number,
    durationSec: number,
    peakGain: number,
    delaySec = 0,
    pan = 0,
    attackSec = 0.004,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !buffer) return;
    const t0 = ctx.currentTime + delaySec;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const maxOffset = Math.max(0.01, buffer.duration - durationSec - 0.04);
    const offset = Math.random() * maxOffset;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(startHz, t0);
    if (endHz !== startHz) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endHz), t0 + durationSec);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(attackSec, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);

    src.connect(filter);
    filter.connect(gain);
    this.connectWithPan(gain, pan);

    src.start(t0, offset, durationSec + 0.02);
  }

  private playFilteredNoise(
    filterType: BiquadFilterType,
    startHz: number,
    endHz: number,
    q: number,
    durationSec: number,
    peakGain: number,
    delaySec = 0,
    pan = 0,
  ): void {
    this.playBufferFiltered(
      this.pinkNoiseBuffer,
      filterType,
      startHz,
      endHz,
      q,
      durationSec,
      peakGain,
      delaySec,
      pan,
      0.0045,
    );
  }

  /**
   * Razer optical/mechanical micro-switch mouse click (crisp actuation & subtle rebound).
   */
  public playMouseClick(phase: 'down' | 'up' = 'down'): void {
    const now = performance.now();
    if (phase === 'down') {
      if (now - this.lastMouseDownAt < 18) return;
      this.lastMouseDownAt = now;
      const jitter = 0.96 + Math.random() * 0.08;
      // Micro-switch sharp actuation snap + bright high-frequency transient + mouse shell click
      this.playTone('square', 2250 * jitter, 580 * jitter, 0.011, 0.11, 0, 0, 5600);
      this.playTone('sine', 420 * jitter, 165 * jitter, 0.019, 0.12, 0, 0, 1800);
      this.playFilteredNoise('bandpass', 4400 * jitter, 2500, 2.1, 0.012, 0.24, 0, 0);
    } else {
      const jitter = 0.96 + Math.random() * 0.08;
      // Lighter crisp micro-switch release return
      this.playTone('triangle', 2600 * jitter, 980 * jitter, 0.009, 0.06, 0, 0, 5800);
      this.playFilteredNoise('bandpass', 5200 * jitter, 3200, 2.4, 0.009, 0.11, 0, 0);
    }
  }

  /**
   * Everglide mechanical switch keyboard ASMR for prompt typing
   * (creamy polycarbonate housing thock + crisp PBT clack + subtle spring return).
   */
  public playKeystroke(key: string): void {
    const ignored = new Set([
      'Shift',
      'Control',
      'Alt',
      'Meta',
      'CapsLock',
      'Tab',
      'Escape',
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
    ]);
    if (ignored.has(key)) return;

    const jitter = 0.93 + Math.random() * 0.14;
    const pan = (Math.random() - 0.5) * 0.38;

    if (key === ' ') {
      // Deep Everglide stabilized spacebar thock + subtle wire return
      this.playTone('sine', 155 * jitter, 58 * jitter, 0.056, 0.28, 0, 0, 920);
      this.playTone('triangle', 680 * jitter, 220 * jitter, 0.014, 0.1, 0, 0, 2400);
      this.playFilteredNoise('bandpass', 1450 * jitter, 880, 1.5, 0.028, 0.22, 0, 0);
      this.playFilteredNoise('bandpass', 2600, 1750, 2.0, 0.012, 0.075, 0.052, 0);
      return;
    }

    if (key === 'Backspace' || key === 'Delete') {
      // Crisp stabilized backspace thock-clack
      this.playTone('triangle', 195 * jitter, 72 * jitter, 0.044, 0.24, 0, 0.14, 1200);
      this.playTone('sine', 960 * jitter, 340, 0.012, 0.1, 0, 0.14, 3200);
      this.playFilteredNoise('bandpass', 2150 * jitter, 1250, 2.0, 0.022, 0.2, 0, 0.14);
      return;
    }

    if (key === 'Enter') {
      // Punchy Everglide Enter bottom-out & clack return
      this.playTone('triangle', 230, 82, 0.052, 0.26, 0, 0.1, 1450);
      this.playTone('sine', 1180, 410, 0.014, 0.12, 0, 0.1, 3600);
      this.playFilteredNoise('bandpass', 2850, 1750, 2.2, 0.024, 0.24, 0, 0.1);
      this.playFilteredNoise('bandpass', 3600, 2200, 2.4, 0.011, 0.09, 0.048, 0.1);
      return;
    }

    // Standard Everglide marble-clack downstroke + delicate top-out upstroke
    this.playTone('sine', 235 * jitter, 88 * jitter, 0.038, 0.23, 0, pan, 1300);
    this.playTone('triangle', 1420 * jitter, 490 * jitter, 0.012, 0.11, 0, pan, 4200);
    this.playFilteredNoise('bandpass', 2750 * jitter, 1650 * jitter, 2.5, 0.017, 0.21, 0, pan);
    // Subtle housing upstroke return 44ms later
    this.playFilteredNoise('bandpass', 3600 * jitter, 2300, 2.4, 0.01, 0.07, 0.044, pan);
  }

  /**
   * Subtle accent chimes on special UI buttons (pairs with the global Razer mouse click).
   */
  public playUiClick(variant: 'pill' | 'tab' | 'print' | 'soft' = 'soft'): void {
    this.triggerHaptic('uiClick');
    const jitter = 0.96 + Math.random() * 0.08;
    if (variant === 'pill') {
      this.playTone('sine', 440 * jitter, 190 * jitter, 0.022, 0.065, 0, 0, 2200);
      return;
    }
    if (variant === 'tab') {
      this.playTone('triangle', 290 * jitter, 120 * jitter, 0.032, 0.08, 0, 0, 1600);
      return;
    }
    if (variant === 'print') {
      this.playTone('sine', 520, 220, 0.024, 0.08, 0, 0, 2400);
      this.playTone('sine', 660, 280, 0.028, 0.085, 0.03, 0, 2600);
      return;
    }
    this.playTone('sine', 340 * jitter, 145 * jitter, 0.018, 0.055, 0, 0, 1800);
  }

  /**
   * Helper to play one authentic desktop inkjet printhead pass + plastic rail stop + paper line-feed advance.
   */
  private playPrinterCarriagePass(delaySec = 0, reverse = false, fast = false): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.carriagePassBuffer) return;
    const pan = -0.22;
    const rate = fast ? 1.32 : reverse ? 0.94 : 1.04;
    const passDur = this.carriagePassBuffer.duration / rate;
    const t0 = ctx.currentTime + delaySec;

    // 1. Acoustic inkjet carriage pass shaped through a plastic-housing resonant bandpass
    const src = ctx.createBufferSource();
    src.buffer = this.carriagePassBuffer;
    src.playbackRate.setValueAtTime(rate, t0);

    const chassisFormant = ctx.createBiquadFilter();
    chassisFormant.type = 'bandpass';
    chassisFormant.frequency.setValueAtTime(reverse ? 1150 : 1380, t0);
    chassisFormant.Q.value = 0.85;

    const passGain = ctx.createGain();
    passGain.gain.setValueAtTime(0.46, t0);

    src.connect(chassisFormant);
    chassisFormant.connect(passGain);
    this.connectWithPan(passGain, pan);
    src.start(t0);

    // 2. Crisp rail-end carriage stop thuck + quick paper line-feed ratchet ("tik-zzt!")
    this.playTone('triangle', 170, 62, 0.024, 0.14, delaySec + passDur * 0.92, pan, 480);
    this.playBufferFiltered(
      this.gearToothBuffer,
      'bandpass',
      1350,
      780,
      1.9,
      0.048,
      0.24,
      delaySec + passDur * 0.95,
      pan,
      0.002,
    );
    this.playBufferFiltered(
      this.whiteNoiseBuffer,
      'bandpass',
      2900,
      2100,
      1.3,
      0.038,
      0.13,
      delaySec + passDur * 0.96,
      pan,
      0.003,
    );
  }

  /**
   * Realistic desktop printer initialization: solenoid clutch clack, rubber pickup rollers,
   * paper tray feed grab, and rhythmic inkjet carriage passes while generating.
   */
  public startPrinterProcessing(): void {
    this.stopPrinterProcessing();
    const ctx = this.ensureContext();
    if (!ctx) return;

    const pan = -0.22;

    // 1. Heavy plastic clutch solenoid engage clack + initial gear train zip
    this.playTone('triangle', 215, 72, 0.036, 0.22, 0, pan, 680);
    this.playBufferFiltered(this.gearToothBuffer, 'bandpass', 1550, 740, 1.7, 0.06, 0.28, 0, pan, 0.002);

    // 2. Rubber pickup roller grabs sheet from paper tray & feeds to head (dual stagger grab + paper snap)
    this.playBufferFiltered(this.gearToothBuffer, 'bandpass', 620, 1280, 1.4, 0.17, 0.24, 0.08, pan, 0.008);
    this.playBufferFiltered(this.whiteNoiseBuffer, 'bandpass', 2200, 3900, 1.15, 0.16, 0.2, 0.1, pan, 0.01);
    this.playBufferFiltered(this.pinkNoiseBuffer, 'bandpass', 1500, 3100, 1.0, 0.18, 0.24, 0.19, pan, 0.005);

    // 3. Quiet internal chassis fan/transformer airflow noise bed
    const bedSrc = this.whiteNoiseBuffer ? ctx.createBufferSource() : null;
    const bedGain = ctx.createGain();
    if (bedSrc && this.whiteNoiseBuffer) {
      bedSrc.buffer = this.whiteNoiseBuffer;
      bedSrc.loop = true;
      const bedLp = ctx.createBiquadFilter();
      bedLp.type = 'lowpass';
      bedLp.frequency.setValueAtTime(380, ctx.currentTime);
      bedGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      bedGain.gain.linearRampToValueAtTime(0.048, ctx.currentTime + 0.18);
      bedSrc.connect(bedLp);
      bedLp.connect(bedGain);
      this.connectWithPan(bedGain, pan);
      bedSrc.start();
    }

    // 4. First carriage printhead pass + steady alternating passes until printing completes
    this.playPrinterCarriagePass(0.36, false, false);
    let passCount = 1;
    let stopped = false;
    const passTimer = window.setInterval(() => {
      if (stopped) return;
      this.playPrinterCarriagePass(0, passCount % 2 === 1, false);
      passCount++;
    }, 310);

    this.printerHumStopFn = () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(passTimer);
      try {
        const now = ctx.currentTime;
        bedGain.gain.cancelScheduledValues(now);
        bedGain.gain.setValueAtTime(Math.max(0.0001, bedGain.gain.value), now);
        bedGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
        bedSrc?.stop(now + 0.09);
      } catch {
        // Ignore if already stopped
      }
    };
  }

  public stopPrinterProcessing(): void {
    if (this.printerHumStopFn) {
      const stop = this.printerHumStopFn;
      this.printerHumStopFn = null;
      stop();
    }
  }

  /**
   * Authentic detailed paper printing & output tray ejection:
   * rapid final printhead zips -> high-speed roller feed motor -> crisp coated cardstock slide
   * -> pinch-roller release snap & output flap settle.
   */
  public playPaperPrint(): void {
    this.triggerHaptic('paperPrint');
    const pan = -0.2;

    // 1. Two crisp rapid final inkjet carriage passes finishing the sticker
    this.playPrinterCarriagePass(0, false, true);
    this.playPrinterCarriagePass(0.185, true, true);

    // 2. High-speed paper eject stepper motor + gear train spinning the sheet out
    this.playTone('sawtooth', 310, 560, 0.18, 0.075, 0.35, pan, 1350);
    this.playTone('sawtooth', 560, 420, 0.34, 0.07, 0.53, pan, 1250);
    this.playBufferFiltered(
      this.gearToothBuffer,
      'bandpass',
      680,
      1280,
      1.3,
      0.52,
      0.28,
      0.35,
      pan,
      0.012,
    );

    // 3. Detailed multi-band coated paper sliding briskly out over plastic output guides
    this.playBufferFiltered(
      this.pinkNoiseBuffer,
      'bandpass',
      1180,
      2800,
      1.0,
      0.52,
      0.34,
      0.36,
      pan,
      0.014,
    );
    this.playBufferFiltered(
      this.whiteNoiseBuffer,
      'bandpass',
      3300,
      5800,
      1.15,
      0.48,
      0.24,
      0.38,
      pan,
      0.016,
    );
    this.playBufferFiltered(
      this.whiteNoiseBuffer,
      'highpass',
      5800,
      4300,
      0.8,
      0.44,
      0.11,
      0.4,
      pan,
      0.018,
    );

    // 4. Stiff sticker-paper trailing-edge snap free of pinch rollers (*thwip-ffft!*) + motor wind-down + flap click
    this.playBufferFiltered(
      this.whiteNoiseBuffer,
      'bandpass',
      2400,
      5100,
      1.25,
      0.082,
      0.28,
      0.86,
      pan,
      0.002,
    );
    this.playTone('triangle', 195, 74, 0.036, 0.16, 0.865, pan, 580);
    this.playBufferFiltered(
      this.gearToothBuffer,
      'bandpass',
      860,
      320,
      1.5,
      0.17,
      0.13,
      0.88,
      pan,
      0.008,
    );
    this.playBufferFiltered(
      this.pinkNoiseBuffer,
      'bandpass',
      1950,
      1100,
      2.0,
      0.026,
      0.16,
      1.03,
      pan,
      0.002,
    );
  }

  /**
   * Realistic vinyl corner catch + initial adhesive tack break off silicone backing paper.
   */
  public playStickerPeel(): void {
    this.triggerHaptic('peelStart');
    const pan = -0.08;
    // Tiny fingernail / fingertip catch on die-cut vinyl lip
    this.playBufferFiltered(this.whiteNoiseBuffer, 'bandpass', 3600, 2100, 1.8, 0.016, 0.11, 0, pan, 0.002);
    // Initial dry adhesive tack break (*tzk*)
    this.playBufferFiltered(
      this.adhesiveCrackleBuffer,
      'bandpass',
      2500,
      3900,
      1.85,
      0.055,
      0.25,
      0.006,
      pan,
      0.003,
    );
    // Soft waxy backing-paper flex
    this.playBufferFiltered(this.pinkNoiseBuffer, 'bandpass', 780, 1080, 1.3, 0.042, 0.11, 0.006, pan, 0.004);
  }

  /**
   * Realistic continuous vinyl-from-liner adhesive crackle & paper flex as you peel gradually.
   * Zero musical oscillators — pure micro-fracture pops + taut film stretch + liner flex.
   */
  public playStickerPeelStep(progress: number, speedNorm = 0.45): void {
    const now = performance.now();
    if (now - this.lastPeelStepAt < 26) return;
    this.lastPeelStepAt = now;
    if (progress > 0.08 && progress < 0.96 && now % 3 < 1) {
      this.triggerHaptic('peelStep');
    }

    const pan = -0.06;
    const clampSpeed = Math.max(0.15, Math.min(1, speedNorm));
    const jitter = 0.91 + Math.random() * 0.18;

    const crackleHz = (1950 + progress * 1950 + clampSpeed * 1250) * jitter;
    const crackleDur = 0.036 + (1 - clampSpeed) * 0.026;
    const crackleGain = 0.17 + clampSpeed * 0.11;

    // 1. Adhesive fibril micro-snaps (distinct delicate pops when slow, zippier fizz when fast)
    this.playBufferFiltered(
      this.adhesiveCrackleBuffer,
      'bandpass',
      crackleHz,
      crackleHz * 1.28,
      1.95,
      crackleDur,
      crackleGain,
      0,
      pan,
      0.002,
    );

    // 2. Taut vinyl membrane stretch sheen
    this.playBufferFiltered(
      this.whiteNoiseBuffer,
      'highpass',
      3800 + progress * 1700,
      4800 + progress * 1600,
      0.85,
      crackleDur * 0.9,
      0.06 + clampSpeed * 0.045,
      0,
      pan,
      0.003,
    );

    // 3. Subtle silicone-coated paper backing flex under peel line
    this.playBufferFiltered(
      this.pinkNoiseBuffer,
      'bandpass',
      (640 + progress * 260) * jitter,
      860 + progress * 300,
      1.25,
      crackleDur + 0.012,
      0.11,
      0,
      pan,
      0.004,
    );
  }

  /**
   * Dry elastic vinyl pop-free + last adhesive rip when the final edge lifts off the sheet.
   */
  public playStickerPeelRelease(): void {
    this.triggerHaptic('peelRelease');
    const pan = -0.04;
    // Escalating final adhesive tear crackle
    this.playBufferFiltered(
      this.adhesiveCrackleBuffer,
      'bandpass',
      2750,
      5900,
      1.65,
      0.082,
      0.32,
      0,
      pan,
      0.002,
    );
    // Crisp vinyl snap-back (*thwip!*) as tension lets go
    this.playBufferFiltered(
      this.whiteNoiseBuffer,
      'bandpass',
      3600,
      6200,
      1.4,
      0.026,
      0.19,
      0.028,
      pan,
      0.001,
    );
    this.playTone('sine', 240, 88, 0.022, 0.095, 0.028, pan, 680);
  }

  /**
   * Realistic cushioned fingertip press & material-specific seal when placing onto a 3D object or rack.
   */
  public playStickerStick(finish: StickerFinish = 'glossy'): void {
    this.triggerHaptic('stickerStick');
    const jitter = 0.95 + Math.random() * 0.1;
    const cue = getFinishStickCueParams(finish);
    // Soft fingertip pad contact thump
    this.playTone(
      'sine',
      cue.bodyStartHz * jitter,
      cue.bodyEndHz * jitter,
      cue.bodyDuration,
      cue.bodyGain,
      0,
      0,
      580,
    );
    // Dry adhesive tack seal & brief vinyl smoothing rub
    this.playBufferFiltered(
      this.adhesiveCrackleBuffer,
      'bandpass',
      cue.crackleStartHz,
      cue.crackleEndHz,
      1.5,
      0.034,
      cue.crackleGain,
      0.003,
      0,
      0.002,
    );
    this.playBufferFiltered(
      this.pinkNoiseBuffer,
      'bandpass',
      cue.rubStartHz,
      cue.rubEndHz,
      1.35,
      0.056,
      cue.rubGain,
      0.005,
      0,
      0.004,
    );

    if (cue.accentType === 'vinyl_snap') {
      this.playBufferFiltered(
        this.whiteNoiseBuffer,
        'highpass',
        3400,
        5200,
        1.1,
        0.024,
        cue.accentGain,
        0.014,
        0,
        0.002,
      );
    } else if (cue.accentType === 'foil_shimmer') {
      this.playTone('triangle', 1480 * jitter, 2260 * jitter, 0.095, cue.accentGain, 0.01, 0.04, 4800);
      this.playTone('sine', 2220 * jitter, 3120 * jitter, 0.11, cue.accentGain * 0.72, 0.024, -0.04, 5200);
    } else if (cue.accentType === 'glitter_chime') {
      this.playTone('sine', 2640 * jitter, 2580 * jitter, 0.075, cue.accentGain, 0.008, -0.08, 5400);
      this.playTone('sine', 3320 * jitter, 3260 * jitter, 0.09, cue.accentGain * 0.8, 0.03, 0.08, 5600);
      this.playTone('sine', 3960 * jitter, 3900 * jitter, 0.08, cue.accentGain * 0.65, 0.052, 0.0, 6000);
    }
  }

  /**
   * Whisper-soft micro-detent tick while dragging Size / Rotate sliders.
   */
  public playSliderTick(): void {
    const now = performance.now();
    if (now - this.lastSliderTickAt < 34) return;
    this.lastSliderTickAt = now;
    this.playTone('sine', 560, 310, 0.016, 0.075, 0, 0, 2100);
  }

  /**
   * Tactile clamshell front-button latch release & lid hinge swing for the 3D Mouthguard Case.
   */
  public playCaseLatch(isOpening: boolean): void {
    this.triggerHaptic('caseLatch');
    if (isOpening) {
      // 1. Crisp front button press & plastic clip unlatch snap
      this.playTone('triangle', 840, 230, 0.026, 0.22, 0, 0, 3200);
      this.playTone('sine', 1240, 480, 0.022, 0.16, 0.01, 0, 3600);
      this.playFilteredNoise('bandpass', 3200, 1900, 2.2, 0.024, 0.24, 0, 0);
      // 2. Suction lip unseal + hollow clamshell hinge pop open
      this.playTone('sine', 220, 440, 0.14, 0.11, 0.032, 0, 1600);
      this.playFilteredNoise('bandpass', 850, 2300, 1.35, 0.19, 0.22, 0.032, 0);
    } else {
      // 1. Lid swing down air whoosh
      this.playFilteredNoise('bandpass', 1800, 680, 1.35, 0.11, 0.19, 0, 0);
      // 2. Hollow lime-plastic case rim shut thud + crisp front latch CLICK-LOCK
      this.playTone('triangle', 320, 96, 0.056, 0.28, 0.088, 0, 1500);
      this.playTone('sine', 1150, 410, 0.02, 0.17, 0.095, 0, 3600);
      this.playFilteredNoise('bandpass', 2900, 1450, 2.0, 0.032, 0.27, 0.092, 0);
    }
  }

  /**
   * Smooth damped aluminum hinge glide + cushioned magnetic lip shut/unseal for the Chromebook laptop.
   */
  public playLaptopLid(isOpening: boolean): void {
    this.triggerHaptic('caseLatch');
    if (isOpening) {
      // Soft magnetic gasket lift + precision silk hinge glide up
      this.playTone('sine', 260, 440, 0.045, 0.09, 0, 0, 1700);
      this.playFilteredNoise('bandpass', 900, 1850, 1.4, 0.2, 0.18, 0.02, 0);
      this.playTone('triangle', 380, 560, 0.14, 0.055, 0.03, 0, 1900);
    } else {
      // Smooth lid descent glide + soft rubber-gasket magnetic thup onto deck
      this.playFilteredNoise('bandpass', 1550, 620, 1.3, 0.16, 0.17, 0, 0);
      this.playTone('sine', 165, 58, 0.068, 0.28, 0.145, 0, 720);
      this.playFilteredNoise('bandpass', 1200, 520, 1.6, 0.045, 0.22, 0.145, 0);
      this.playTone('triangle', 420, 160, 0.024, 0.09, 0.15, 0, 1600);
    }
  }

  /**
   * Tactile glass screen tap + warm two-note Pixel message notification chime.
   */
  public playPhoneNotification(): void {
    this.triggerHaptic('phoneNotify');
    // Soft haptic pulse & glass tap
    this.playTone('sine', 190, 88, 0.028, 0.14, 0, 0, 900);
    this.playFilteredNoise('bandpass', 2800, 1900, 2.2, 0.015, 0.11, 0, 0);
    // Warm modern two-tone crystalline notification bell (F5 -> C6)
    this.playTone('sine', 698.46, 695, 0.15, 0.14, 0.016, 0.05, 3600);
    this.playTone('triangle', 1396.91, 1390, 0.09, 0.045, 0.016, 0.05, 4200);
    this.playTone('sine', 1046.5, 1044, 0.24, 0.17, 0.092, 0.05, 4400);
    this.playTone('triangle', 2093, 2085, 0.14, 0.042, 0.092, 0.05, 4800);
  }

  /**
   * Material-authentic touch tap when clicking/touching the 3D object itself.
   */
  public playObjectTouch(objectId: TargetObjectId): void {
    this.triggerHaptic('objectTouch');
    const jitter = 0.95 + Math.random() * 0.1;
    const cue = getObjectTouchCueParams(objectId);
    this.playTone(
      cue.oscType,
      cue.startHz * jitter,
      cue.endHz * jitter,
      cue.duration,
      cue.gain,
      0,
      0,
      Math.max(1200, cue.startHz * 4),
    );
    this.playFilteredNoise(
      'bandpass',
      cue.noiseStartHz,
      cue.noiseEndHz,
      cue.noiseQ,
      cue.noiseDuration,
      cue.noiseGain,
    );
    if (cue.overtoneHz && cue.overtoneDuration && cue.overtoneGain) {
      this.playTone(
        'sine',
        cue.overtoneHz * jitter,
        cue.overtoneHz * 0.92 * jitter,
        cue.overtoneDuration,
        cue.overtoneGain,
        0.004,
        0,
        3600,
      );
    }
  }

  /**
   * Subtle metallic wire touch when grabbing the spinning postcard rack.
   */
  public playRackTouch(): void {
    this.triggerHaptic('objectTouch');
    this.playTone('sine', 820, 540, 0.05, 0.085, 0, 0.25, 2800);
    this.playFilteredNoise('bandpass', 2900, 2100, 2.6, 0.026, 0.11, 0, 0.25);
  }

  /**
   * Delicate bearing tick while manually spinning the wire postcard rack.
   */
  public playRackSpinTick(): void {
    const now = performance.now();
    if (now - this.lastRackTickAt < 75) return;
    this.lastRackTickAt = now;
    this.triggerHaptic('rackTick');
    this.playTone('sine', 660, 430, 0.02, 0.055, 0, 0.25, 2100);
  }

  /**
   * Crisp cardstock lift / release-paper slide when taking the printed sheet off the printer.
   */
  public playPaperSlide(): void {
    this.triggerHaptic('paperSlide');
    // Crisp coated paper rub + air lift + delicate cardstock corner flex
    this.playFilteredNoise('bandpass', 1350, 3400, 1.35, 0.15, 0.28, 0, -0.15);
    this.playFilteredNoise('highpass', 3300, 2400, 0.9, 0.09, 0.14, 0.02, -0.15);
    this.playTone('sine', 220, 360, 0.06, 0.085, 0, -0.15, 1400);
  }

  /**
   * Paper crinkle + wire-basket clatter & bounce when tossing a sheet into the paper bin.
   */
  public playPaperToss(): void {
    this.triggerHaptic('paperToss');
    this.playFilteredNoise('bandpass', 2350, 1200, 1.4, 0.16, 0.28, 0, 0.22);
    this.playFilteredNoise('highpass', 3650, 2450, 0.9, 0.11, 0.15, 0.038, 0.22);
    // Secondary crumple settle + wire mesh bounce ring
    this.playFilteredNoise('bandpass', 1900, 950, 1.6, 0.08, 0.14, 0.115, 0.22);
    this.playTone('sine', 960, 580, 0.08, 0.11, 0.055, 0.22, 2800);
    this.playTone('sine', 1380, 1020, 0.06, 0.045, 0.12, 0.24, 3400);
    this.playTone('triangle', 300, 125, 0.055, 0.14, 0.06, 0.22, 1400);
  }
}

export const asmrAudio = new AsmrAudioEngine();

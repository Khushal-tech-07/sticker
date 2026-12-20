/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

function finalizeColorTexture(canvas: HTMLCanvasElement, maxAnisotropy = 4): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export const CHROMEBOOK_DECK_SPAN = {
  width: 3.18,
  depth: 2.18,
} as const;

export const CHROMEBOOK_KB_BOUNDS = {
  left: -1.24,
  right: 1.24,
  top: -0.73,
  bottom: 0.2,
  width: 2.48,
  depth: 0.93,
} as const;

export interface ChromebookKeyRect {
  label: string;
  cx: number;
  cz: number;
  width: number;
  depth: number;
}

export function getChromebookKeyRects(): ChromebookKeyRect[] {
  const rows: {
    z: number;
    depth: number;
    keys: { label: string; w: number; splitArrows?: boolean }[];
  }[] = [
    {
      z: -0.665,
      depth: 0.095,
      keys: [
        { label: 'esc', w: 0.155 },
        { label: '_back', w: 0.165 },
        { label: '_fwd', w: 0.165 },
        { label: '_reload', w: 0.165 },
        { label: '_full', w: 0.165 },
        { label: '_win', w: 0.165 },
        { label: '_dim', w: 0.165 },
        { label: '_bright', w: 0.165 },
        { label: '_mute', w: 0.165 },
        { label: '_volDown', w: 0.165 },
        { label: '_volUp', w: 0.165 },
        { label: '_lock', w: 0.165 },
        { label: '_power', w: 0.165 },
      ],
    },
    {
      z: -0.525,
      depth: 0.125,
      keys: [
        { label: '`', w: 0.15 },
        { label: '1', w: 0.155 },
        { label: '2', w: 0.155 },
        { label: '3', w: 0.155 },
        { label: '4', w: 0.155 },
        { label: '5', w: 0.155 },
        { label: '6', w: 0.155 },
        { label: '7', w: 0.155 },
        { label: '8', w: 0.155 },
        { label: '9', w: 0.155 },
        { label: '0', w: 0.155 },
        { label: '-', w: 0.155 },
        { label: '=', w: 0.155 },
        { label: 'backspace', w: 0.255 },
      ],
    },
    {
      z: -0.37,
      depth: 0.125,
      keys: [
        { label: 'tab', w: 0.225 },
        { label: 'q', w: 0.155 },
        { label: 'w', w: 0.155 },
        { label: 'e', w: 0.155 },
        { label: 'r', w: 0.155 },
        { label: 't', w: 0.155 },
        { label: 'y', w: 0.155 },
        { label: 'u', w: 0.155 },
        { label: 'i', w: 0.155 },
        { label: 'o', w: 0.155 },
        { label: 'p', w: 0.155 },
        { label: '[', w: 0.155 },
        { label: ']', w: 0.155 },
        { label: '\\', w: 0.18 },
      ],
    },
    {
      z: -0.215,
      depth: 0.125,
      keys: [
        { label: '_search', w: 0.265 },
        { label: 'a', w: 0.155 },
        { label: 's', w: 0.155 },
        { label: 'd', w: 0.155 },
        { label: 'f', w: 0.155 },
        { label: 'g', w: 0.155 },
        { label: 'h', w: 0.155 },
        { label: 'j', w: 0.155 },
        { label: 'k', w: 0.155 },
        { label: 'l', w: 0.155 },
        { label: ';', w: 0.155 },
        { label: "'", w: 0.155 },
        { label: 'enter', w: 0.305 },
      ],
    },
    {
      z: -0.06,
      depth: 0.125,
      keys: [
        { label: 'shift', w: 0.345 },
        { label: 'z', w: 0.155 },
        { label: 'x', w: 0.155 },
        { label: 'c', w: 0.155 },
        { label: 'v', w: 0.155 },
        { label: 'b', w: 0.155 },
        { label: 'n', w: 0.155 },
        { label: 'm', w: 0.155 },
        { label: ',', w: 0.155 },
        { label: '.', w: 0.155 },
        { label: '/', w: 0.155 },
        { label: 'shift', w: 0.38 },
      ],
    },
    {
      z: 0.098,
      depth: 0.13,
      keys: [
        { label: 'ctrl', w: 0.22 },
        { label: 'alt', w: 0.195 },
        { label: '', w: 0.91 },
        { label: 'alt', w: 0.195 },
        { label: 'ctrl', w: 0.215 },
        { label: '_left', w: 0.145 },
        { label: '_upDown', w: 0.15, splitArrows: true },
        { label: '_right', w: 0.145 },
      ],
    },
  ];

  const rects: ChromebookKeyRect[] = [];
  const gap = 0.02;
  rows.forEach((row) => {
    const sumW = row.keys.reduce((s, k) => s + k.w, 0) + gap * (row.keys.length - 1);
    const scaleX = CHROMEBOOK_KB_BOUNDS.width / sumW;
    let cursor = CHROMEBOOK_KB_BOUNDS.left;
    row.keys.forEach((k) => {
      const kw = k.w * scaleX;
      const cx = cursor + kw / 2;
      if (k.splitArrows) {
        const halfD = (row.depth - 0.014) / 2;
        rects.push({
          label: '_up',
          cx,
          cz: row.z - halfD / 2 - 0.007,
          width: kw,
          depth: halfD,
        });
        rects.push({
          label: '_down',
          cx,
          cz: row.z + halfD / 2 + 0.007,
          width: kw,
          depth: halfD,
        });
      } else {
        rects.push({
          label: k.label,
          cx,
          cz: row.z,
          width: kw,
          depth: row.depth,
        });
      }
      cursor += kw + gap * scaleX;
    });
  });

  return rects;
}

export function createChromebookScreenTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  // Deep obsidian black powered-off display glass
  const bg = ctx.createLinearGradient(0, 0, 1024, 640);
  bg.addColorStop(0, '#0c0d11');
  bg.addColorStop(0.45, '#050608');
  bg.addColorStop(1, '#020305');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 640);

  // Faint diagonal glass specular whisper so the dark display plane reads distinctly
  const sheen = ctx.createLinearGradient(80, 30, 820, 560);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
  sheen.addColorStop(0.35, 'rgba(255, 255, 255, 0.012)');
  sheen.addColorStop(0.6, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 1024, 640);

  // Subtle dark hairline around display edges
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 1022, 638);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createChromebookLidTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 700;
  const ctx = canvas.getContext('2d')!;

  // Clean matte silver-white anodized aluminum finish (matching CLOSED TOP reference)
  const lidGrad = ctx.createLinearGradient(0, 0, 1024, 700);
  lidGrad.addColorStop(0, '#eef0f3');
  lidGrad.addColorStop(0.55, '#e7e9ed');
  lidGrad.addColorStop(1, '#dfe2e7');
  ctx.fillStyle = lidGrad;
  ctx.fillRect(0, 0, 1024, 700);

  // Subtle micro-matte aluminum grain
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  for (let y = 0; y < 700; y += 3) {
    ctx.fillRect(0, y, 1024, 1);
  }

  // Chrome emblem + "chromebook" wordmark in upper-left when viewed from -Z rear
  // (flipped horizontally so it reads forward from behind the laptop)
  ctx.save();
  ctx.translate(938, 72);
  ctx.scale(-1, 1);

  const cx = 14;
  const cy = 0;
  const rOut = 12;
  const rIn = 5.2;

  const drawSector = (startA: number, endA: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, startA, endA);
    ctx.arc(cx, cy, rIn, endA, startA, true);
    ctx.closePath();
    ctx.fill();
  };

  drawSector(-Math.PI * 0.85, -Math.PI * 0.12, '#ea4335');
  drawSector(-Math.PI * 0.12, Math.PI * 0.55, '#fbbc04');
  drawSector(Math.PI * 0.55, Math.PI * 1.15, '#34a853');

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, rIn + 1.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#4285f4';
  ctx.beginPath();
  ctx.arc(cx, cy, rIn - 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#7b8088';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('chromebook', 34, 1);

  ctx.restore();

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createChromebookDeckTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1404;
  const ctx = canvas.getContext('2d')!;

  const toX = (wx: number) =>
    ((wx + CHROMEBOOK_DECK_SPAN.width / 2) / CHROMEBOOK_DECK_SPAN.width) * canvas.width;
  const toY = (wz: number) =>
    ((wz + CHROMEBOOK_DECK_SPAN.depth / 2) / CHROMEBOOK_DECK_SPAN.depth) * canvas.height;
  const toW = (ww: number) => (ww / CHROMEBOOK_DECK_SPAN.width) * canvas.width;
  const toH = (wd: number) => (wd / CHROMEBOOK_DECK_SPAN.depth) * canvas.height;

  // Matte light silver anodized aluminum deck
  const deckGrad = ctx.createLinearGradient(0, 0, 2048, 1404);
  deckGrad.addColorStop(0, '#ecedf0');
  deckGrad.addColorStop(0.55, '#e6e8ec');
  deckGrad.addColorStop(1, '#dfe2e7');
  ctx.fillStyle = deckGrad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle aluminum micro-grain
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  for (let y = 0; y < canvas.height; y += 4) {
    ctx.fillRect(0, y, canvas.width, 1);
  }

  // Dark high-contrast recessed keyboard well behind the 3D keycaps
  const kbPad = 0.03;
  const kx = toX(CHROMEBOOK_KB_BOUNDS.left - kbPad);
  const ky = toY(CHROMEBOOK_KB_BOUNDS.top - kbPad);
  const kw = toW(CHROMEBOOK_KB_BOUNDS.width + kbPad * 2);
  const kh = toH(CHROMEBOOK_KB_BOUNDS.depth + kbPad * 2);

  ctx.fillStyle = '#525864';
  ctx.beginPath();
  ctx.roundRect(kx, ky, kw, kh, 14);
  ctx.fill();

  ctx.strokeStyle = '#383d46';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Flanking stereo speaker grille perforations (left and right of keyboard)
  [-1.405, 1.405].forEach((sideX) => {
    const cols = 7;
    const rows = 27;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const dotX = toX(sideX + (c - (cols - 1) / 2) * 0.022);
        const dotY = toY(-0.7 + r * 0.0325);
        ctx.fillStyle = '#7c828d';
        ctx.beginPath();
        ctx.arc(dotX, dotY, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  // Monochrome gray Chrome emblem + "chromebook" on left palmrest (below ctrl/alt)
  const logoX = toX(-1.21);
  const logoY = toY(0.38);
  ctx.save();
  ctx.translate(logoX, logoY);

  ctx.strokeStyle = '#7b808a';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(0, 0, 13, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#7b808a';
  ctx.beginPath();
  ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(0, -5.2);
  ctx.lineTo(11.5, -5.2);
  ctx.moveTo(-4.5, 2.6);
  ctx.lineTo(-10.5, -7.2);
  ctx.moveTo(4.5, 2.6);
  ctx.lineTo(-1.2, 12.2);
  ctx.stroke();

  ctx.fillStyle = '#6e737d';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('chromebook', 22, 1);
  ctx.restore();

  // High-contrast recessed trackpad border & matte surface (centered front palmrest)
  const tpW = toW(1.04);
  const tpH = toH(0.67);
  const tpX = toX(-0.52);
  const tpY = toY(0.295);

  // Outer recessed dark bevel seam
  ctx.fillStyle = '#8b919d';
  ctx.beginPath();
  ctx.roundRect(tpX - 3, tpY - 3, tpW + 6, tpH + 6, 18);
  ctx.fill();

  // Trackpad glass plate with subtle tone contrast from palmrest
  const tpGrad = ctx.createLinearGradient(tpX, tpY, tpX, tpY + tpH);
  tpGrad.addColorStop(0, '#d9dde4');
  tpGrad.addColorStop(1, '#d3d7df');
  ctx.fillStyle = tpGrad;
  ctx.beginPath();
  ctx.roundRect(tpX, tpY, tpW, tpH, 15);
  ctx.fill();

  // Crisp inner highlight & dark contour line
  ctx.strokeStyle = '#747a86';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createChromebookKeyboardTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 768;
  const ctx = canvas.getContext('2d')!;

  // Base corner color used for keycap vertical side walls
  ctx.fillStyle = '#aeb4bf';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const rects = getChromebookKeyRects();
  const toX = (wx: number) =>
    ((wx - CHROMEBOOK_KB_BOUNDS.left) / CHROMEBOOK_KB_BOUNDS.width) * canvas.width;
  const toY = (wz: number) =>
    ((wz - CHROMEBOOK_KB_BOUNDS.top) / CHROMEBOOK_KB_BOUNDS.depth) * canvas.height;
  const toW = (ww: number) => (ww / CHROMEBOOK_KB_BOUNDS.width) * canvas.width;
  const toH = (wd: number) => (wd / CHROMEBOOK_KB_BOUNDS.depth) * canvas.height;

  const drawKeyIcon = (label: string, cx: number, cy: number) => {
    ctx.strokeStyle = '#2b2f37';
    ctx.fillStyle = '#2b2f37';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (label === '_back') {
      ctx.beginPath();
      ctx.moveTo(cx + 10, cy);
      ctx.lineTo(cx - 10, cy);
      ctx.moveTo(cx - 3, cy - 6);
      ctx.lineTo(cx - 10, cy);
      ctx.lineTo(cx - 3, cy + 6);
      ctx.stroke();
    } else if (label === '_fwd') {
      ctx.beginPath();
      ctx.moveTo(cx - 10, cy);
      ctx.lineTo(cx + 10, cy);
      ctx.moveTo(cx + 3, cy - 6);
      ctx.lineTo(cx + 10, cy);
      ctx.lineTo(cx + 3, cy + 6);
      ctx.stroke();
    } else if (label === '_reload') {
      ctx.beginPath();
      ctx.arc(cx, cy, 8, -0.4, Math.PI * 1.65);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 5, cy - 8);
      ctx.lineTo(cx + 9, cy - 2);
      ctx.lineTo(cx + 2, cy - 2);
      ctx.stroke();
    } else if (label === '_full') {
      ctx.strokeRect(cx - 9, cy - 6, 18, 12);
    } else if (label === '_win') {
      ctx.strokeRect(cx - 10, cy - 6, 12, 12);
      ctx.beginPath();
      ctx.moveTo(cx + 6, cy - 6);
      ctx.lineTo(cx + 6, cy + 6);
      ctx.moveTo(cx + 10, cy - 6);
      ctx.lineTo(cx + 10, cy + 6);
      ctx.stroke();
    } else if (label === '_dim' || label === '_bright') {
      const r = label === '_bright' ? 5.2 : 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3));
        ctx.lineTo(cx + Math.cos(a) * (r + 6), cy + Math.sin(a) * (r + 6));
        ctx.stroke();
      }
    } else if (label === '_mute' || label === '_volDown' || label === '_volUp') {
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 3);
      ctx.lineTo(cx - 4, cy - 3);
      ctx.lineTo(cx + 1, cy - 7);
      ctx.lineTo(cx + 1, cy + 7);
      ctx.lineTo(cx - 4, cy + 3);
      ctx.lineTo(cx - 8, cy + 3);
      ctx.closePath();
      ctx.fill();
      if (label === '_mute') {
        ctx.beginPath();
        ctx.moveTo(cx + 5, cy - 4);
        ctx.lineTo(cx + 11, cy + 4);
        ctx.moveTo(cx + 11, cy - 4);
        ctx.lineTo(cx + 5, cy + 4);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(cx + 3, cy, 5, -0.7, 0.7);
        ctx.stroke();
        if (label === '_volUp') {
          ctx.beginPath();
          ctx.arc(cx + 3, cy, 9, -0.7, 0.7);
          ctx.stroke();
        }
      }
    } else if (label === '_lock') {
      ctx.strokeRect(cx - 6, cy - 1, 12, 9);
      ctx.beginPath();
      ctx.arc(cx, cy - 1, 4, Math.PI, 0);
      ctx.stroke();
    } else if (label === '_power') {
      ctx.beginPath();
      ctx.arc(cx, cy + 1, 7, -0.9, Math.PI + 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    } else if (label === '_search') {
      ctx.beginPath();
      ctx.arc(cx - 2, cy - 2, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 3, cy + 3);
      ctx.lineTo(cx + 9, cy + 9);
      ctx.stroke();
    } else if (label === '_left') {
      ctx.beginPath();
      ctx.moveTo(cx + 4, cy - 6);
      ctx.lineTo(cx - 4, cy);
      ctx.lineTo(cx + 4, cy + 6);
      ctx.stroke();
    } else if (label === '_right') {
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 6);
      ctx.lineTo(cx + 4, cy);
      ctx.lineTo(cx - 4, cy + 6);
      ctx.stroke();
    } else if (label === '_up') {
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy + 3);
      ctx.lineTo(cx, cy - 3);
      ctx.lineTo(cx + 6, cy + 3);
      ctx.stroke();
    } else if (label === '_down') {
      ctx.beginPath();
      ctx.moveTo(cx - 6, cy - 3);
      ctx.lineTo(cx, cy + 3);
      ctx.lineTo(cx + 6, cy - 3);
      ctx.stroke();
    }
  };

  rects.forEach((r) => {
    const x = toX(r.cx - r.width / 2);
    const y = toY(r.cz - r.depth / 2);
    const w = toW(r.width);
    const h = toH(r.depth);

    // Keycap top surface with crisp dark contrast border
    const keyGrad = ctx.createLinearGradient(x, y, x, y + h);
    keyGrad.addColorStop(0, '#e2e5ea');
    keyGrad.addColorStop(1, '#d3d7df');
    ctx.fillStyle = keyGrad;
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = '#4f5561';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);

    // Inner subtle highlight bevel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x + 5, y + 5, w - 10, h - 10);

    if (!r.label) return;
    if (r.label.startsWith('_')) {
      drawKeyIcon(r.label, x + w / 2, y + h / 2);
    } else {
      const isModifier = r.label.length > 1;
      ctx.fillStyle = '#262a32';
      ctx.font = isModifier
        ? '600 19px system-ui, -apple-system, sans-serif'
        : '600 26px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.label, x + w / 2, y + h / 2 + 1);
    }
  });

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createChromebookBottomTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1404;
  const ctx = canvas.getContext('2d')!;

  const toX = (wx: number) =>
    ((wx + CHROMEBOOK_DECK_SPAN.width / 2) / CHROMEBOOK_DECK_SPAN.width) * canvas.width;
  const toY = (wz: number) =>
    ((wz + CHROMEBOOK_DECK_SPAN.depth / 2) / CHROMEBOOK_DECK_SPAN.depth) * canvas.height;
  const toW = (ww: number) => (ww / CHROMEBOOK_DECK_SPAN.width) * canvas.width;
  const toH = (wd: number) => (wd / CHROMEBOOK_DECK_SPAN.depth) * canvas.height;

  // Matte silver anodized underbase
  const bg = ctx.createRadialGradient(1024, 702, 120, 1024, 702, 1250);
  bg.addColorStop(0, '#eaecf0');
  bg.addColorStop(0.75, '#e2e5ea');
  bg.addColorStop(1, '#d8dce2');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle recessed perimeter bottom cover plate seam
  const seamPad = 0.08;
  const sx = toX(-CHROMEBOOK_DECK_SPAN.width / 2 + seamPad);
  const sy = toY(-CHROMEBOOK_DECK_SPAN.depth / 2 + seamPad);
  const sw = toW(CHROMEBOOK_DECK_SPAN.width - seamPad * 2);
  const sh = toH(CHROMEBOOK_DECK_SPAN.depth - seamPad * 2);
  ctx.strokeStyle = '#b4b9c2';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(sx, sy, sw, sh, 46);
  ctx.stroke();

  // Tiny perimeter mounting screw recesses
  const screwPositions: [number, number][] = [
    [-1.44, -0.94],
    [0, -0.94],
    [1.44, -0.94],
    [-1.44, 0.94],
    [0, 0.94],
    [1.44, 0.94],
  ];
  screwPositions.forEach(([px, pz]) => {
    const x = toX(px);
    const y = toY(pz);
    ctx.fillStyle = '#aeb3bc';
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7b808a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x + 3, y);
    ctx.moveTo(x, y - 3);
    ctx.lineTo(x, y + 3);
    ctx.stroke();
  });

  // Subtle lower speaker/vent slots near front-left and front-right edges
  [-1.12, 1.12].forEach((vx) => {
    const x = toX(vx - 0.14);
    const y = toY(0.76);
    const w = toW(0.28);
    ctx.fillStyle = '#8b909a';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 9, 4.5);
    ctx.fill();
  });

  // Subtle rear hinge vent cutout seam
  const hingeCutX = toX(-1.12);
  const hingeCutY = toY(-1.02);
  ctx.fillStyle = '#c5c9d2';
  ctx.fillRect(hingeCutX, hingeCutY, toW(2.24), 10);

  // Regulatory markings & compliance icons near bottom-center
  ctx.save();
  ctx.translate(canvas.width / 2, toY(0.62));
  ctx.fillStyle = '#8a909a';
  ctx.textAlign = 'center';
  ctx.font = '500 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('Designed by Google   •   Model G-CB01   •   Input 15V ⎓ 3A', 0, -24);
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText('CE   FC   EAC   UL   ♻', 0, 14);
  ctx.restore();

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createPixelBackTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Warm Porcelain satin matte glass
  const grad = ctx.createLinearGradient(0, 0, 512, 1024);
  grad.addColorStop(0, '#f4f1ea');
  grad.addColorStop(0.5, '#efece4');
  grad.addColorStop(1, '#e8e4db');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 1024);

  // Authentic geometric Google 'G' emblem (flipped horizontally since back plate faces -Z)
  ctx.save();
  ctx.translate(256, 540);
  ctx.scale(-3.15, 3.15);
  ctx.translate(-12, -12);
  const googleG = new Path2D(
    'M12.24 10.285V14.4h6.806c-.275 1.765-2.056 5.174-6.806 5.174-4.095 0-7.439-3.389-7.439-7.574s3.345-7.574 7.439-7.574c2.33 0 3.891.989 4.785 1.849l3.254-3.138C18.189 1.186 15.479 0 12.24 0c-6.635 0-12 5.365-12 12s5.365 12 12 12c6.926 0 11.52-4.869 11.52-11.726 0-.788-.085-1.39-.189-1.989H12.24z',
  );
  ctx.fillStyle = '#bab5aa';
  ctx.fill(googleG);
  ctx.restore();

  return finalizeColorTexture(canvas, maxAnisotropy);
}

function drawPixelPunchHoleCamera(ctx: CanvasRenderingContext2D): void {
  // Top-center punch-hole selfie camera (dark housing with subtle blue optical lens tint)
  ctx.fillStyle = '#010102';
  ctx.beginPath();
  ctx.arc(256, 52, 12.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#243658';
  ctx.beginPath();
  ctx.arc(256, 52, 5.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(180, 210, 255, 0.35)';
  ctx.beginPath();
  ctx.arc(254.2, 50.2, 1.6, 0, Math.PI * 2);
  ctx.fill();
}

export function drawPixelScreenOff(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Deep obsidian black OLED front glass & bezel
  const bezelGrad = ctx.createLinearGradient(0, 0, 512, 1024);
  bezelGrad.addColorStop(0, '#090a0d');
  bezelGrad.addColorStop(0.5, '#050608');
  bezelGrad.addColorStop(1, '#08090c');
  ctx.fillStyle = bezelGrad;
  ctx.fillRect(0, 0, 512, 1024);

  const pad = 16;
  const w = 512 - pad * 2;
  const h = 1024 - pad * 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, w, h, 46);
  ctx.clip();

  const oledGrad = ctx.createLinearGradient(0, 0, 512, 1024);
  oledGrad.addColorStop(0, '#0c0d11');
  oledGrad.addColorStop(0.38, '#050608');
  oledGrad.addColorStop(1, '#030406');
  ctx.fillStyle = oledGrad;
  ctx.fillRect(pad, pad, w, h);

  // Subtle diagonal glass highlight whisper
  const sheen = ctx.createLinearGradient(40, 60, 440, 620);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
  sheen.addColorStop(0.35, 'rgba(255, 255, 255, 0.012)');
  sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(pad, pad, w, h);

  drawPixelPunchHoleCamera(ctx);
  ctx.restore();
}

export function drawPixelScreenNotification(
  canvas: HTMLCanvasElement,
  message: string,
  sender = 'Messages',
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Outer obsidian glass bezel
  ctx.fillStyle = '#07080b';
  ctx.fillRect(0, 0, 512, 1024);

  const pad = 16;
  const w = 512 - pad * 2;
  const h = 1024 - pad * 2;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, w, h, 46);
  ctx.clip();

  // Luminous Pixel porcelain-aurora lock screen wallpaper
  const wallGrad = ctx.createLinearGradient(0, pad, 512, 1024 - pad);
  wallGrad.addColorStop(0, '#1e2238');
  wallGrad.addColorStop(0.32, '#3a4b7c');
  wallGrad.addColorStop(0.66, '#7b74c9');
  wallGrad.addColorStop(1, '#f0b8c9');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(pad, pad, w, h);

  const glow = ctx.createRadialGradient(290, 480, 20, 260, 440, 360);
  glow.addColorStop(0, 'rgba(255, 232, 204, 0.52)');
  glow.addColorStop(0.5, 'rgba(181, 224, 248, 0.24)');
  glow.addColorStop(1, 'rgba(24, 28, 52, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(pad, pad, w, h);

  // Subtle status bar (time & battery/signal indicators)
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const timeText = `${hh}:${mm}`;
  const dateText = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('5G', 48, 54);

  // Battery pill
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(430, 45, 34, 17, 4);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.roundRect(433, 48, 25, 11, 2.5);
  ctx.fill();

  // Large Pixel lock-screen clock
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.textAlign = 'center';
  ctx.font = '700 102px system-ui, -apple-system, sans-serif';
  ctx.fillText(timeText, 256, 206);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.font = '500 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(dateText, 256, 274);

  // Word-wrap the notification message cleanly inside the banner card
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  const maxTextW = 338;
  const words = message.split(' ');
  const lines: string[] = [];
  let currentLine = '';
  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxTextW) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }
  if (currentLine) lines.push(currentLine);

  const cardX = 36;
  const cardY = 342;
  const cardW = 512 - cardX * 2;
  const lineHeight = 34;
  const cardH = Math.max(122, 82 + lines.length * lineHeight);

  // Soft elevation shadow behind notification card
  ctx.save();
  ctx.shadowColor = 'rgba(10, 12, 26, 0.34)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 30);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 30);
  ctx.stroke();

  // Message app badge icon
  const iconCx = cardX + 38;
  const iconCy = cardY + 38;
  ctx.fillStyle = '#0047FF';
  ctx.beginPath();
  ctx.arc(iconCx, iconCy, 19, 0, Math.PI * 2);
  ctx.fill();

  // Crisp white chat bubble glyph inside badge
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(iconCx - 9, iconCy - 7, 18, 12, 5);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(iconCx - 4, iconCy + 4);
  ctx.lineTo(iconCx - 8, iconCy + 9);
  ctx.lineTo(iconCx + 1, iconCy + 5);
  ctx.closePath();
  ctx.fill();

  // Sender & "now" timestamp
  ctx.fillStyle = '#52525b';
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(sender, iconCx + 28, iconCy);

  ctx.fillStyle = '#71717a';
  ctx.font = '500 17px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('now', cardX + cardW - 24, iconCy);

  // Notification message body
  ctx.fillStyle = '#111827';
  ctx.font = '600 26px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    ctx.fillText(line, cardX + 26, cardY + 72 + idx * lineHeight);
  });

  // Bottom home gesture bar & lock-screen shortcut pills
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  ctx.beginPath();
  ctx.arc(76, 940, 22, 0, Math.PI * 2);
  ctx.arc(436, 940, 22, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.roundRect(190, 976, 132, 6, 3);
  ctx.fill();

  drawPixelPunchHoleCamera(ctx);
  ctx.restore();
}

export function createPixelScreenTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  drawPixelScreenOff(canvas);
  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createLimeMouthguardCaseTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Vibrant lime green molded polypropylene finish
  const grad = ctx.createRadialGradient(256, 220, 40, 256, 256, 340);
  grad.addColorStop(0, '#aae82e');
  grad.addColorStop(0.6, '#99d81c');
  grad.addColorStop(1, '#84c210');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle molded matte micro-grain
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % 512;
    const y = (i * 137) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeColorTexture(canvas, maxAnisotropy);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  grad.addColorStop(0, 'rgba(20, 20, 26, 0.24)');
  grad.addColorStop(0.55, 'rgba(20, 20, 26, 0.08)');
  grad.addColorStop(1, 'rgba(20, 20, 26, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Anodized brushed space-gray aluminum texture for the closed Laptop Lid target.
 */
export function createLaptopLidTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, '#969ca5');
  grad.addColorStop(0.45, '#828892');
  grad.addColorStop(1, '#6d737d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Ultra-fine anodized bead-blast grain (no harsh horizontal lines or border box)
  for (let i = 0; i < 9000; i++) {
    const x = (i * 151 + ((i * 7) % 31)) % 512;
    const y = (i * 97 + ((i * 13) % 53)) % 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.018)';
    ctx.fillRect(x, y, 2, 1);
  }

  // Soft diffused center studio sheen
  const sheen = ctx.createRadialGradient(230, 200, 16, 256, 256, 360);
  sheen.addColorStop(0, 'rgba(255,255,255,0.1)');
  sheen.addColorStop(0.65, 'rgba(255,255,255,0.015)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.05)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 512, 512);

  return finalizeColorTexture(canvas, maxAnisotropy);
}

/**
 * Powder-coated matte slate-teal insulated flask texture with subtle isotropic finish.
 */
export function createWaterBottleTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#4f707a');
  grad.addColorStop(0.5, '#42616a');
  grad.addColorStop(1, '#344f58');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Fine isotropic powder-coat stippling (soft low-contrast specks so UV wraps seamlessly)
  for (let i = 0; i < 8000; i++) {
    const x = (i * 173 + ((i * 29) % 127)) % 512;
    const y = (i * 227 + ((i * 17) % 113)) % 512;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.022)';
    ctx.fillRect(x, y, 1, 1);
  }

  return finalizeColorTexture(canvas, maxAnisotropy);
}

/**
 * Warm satin 7-ply natural golden maple wood grain for the skateboard bottom deck.
 */
export function createSkateboardDeckTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  const baseGrad = ctx.createLinearGradient(0, 0, 512, 0);
  baseGrad.addColorStop(0, '#b5743c');
  baseGrad.addColorStop(0.28, '#cb8a4f');
  baseGrad.addColorStop(0.5, '#c18046');
  baseGrad.addColorStop(0.75, '#d19256');
  baseGrad.addColorStop(1, '#b06f37');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 1024);

  // Flowing longitudinal maple grain fibers
  ctx.lineCap = 'round';
  for (let i = 0; i < 110; i++) {
    const xBase = (i / 110) * 512;
    const waveFreq = 0.004 + ((i * 13) % 7) * 0.0012;
    const waveAmp = 4 + ((i * 17) % 14);
    const phase = (i * 1.9) % (Math.PI * 2);
    ctx.beginPath();
    ctx.strokeStyle =
      i % 3 === 0
        ? 'rgba(110, 56, 20, 0.22)'
        : i % 3 === 1
          ? 'rgba(248, 204, 148, 0.14)'
          : 'rgba(88, 44, 16, 0.15)';
    ctx.lineWidth = 1.2 + (i % 4) * 0.85;
    for (let y = 0; y <= 1024; y += 24) {
      const x = xBase + Math.sin(y * waveFreq + phase) * waveAmp;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Subtle cathedrals/knots
  for (let k = 0; k < 5; k++) {
    const cx = 90 + ((k * 113) % 330);
    const cy = 180 + ((k * 211) % 680);
    ctx.strokeStyle = 'rgba(102, 52, 18, 0.18)';
    ctx.lineWidth = 1.6;
    for (let r = 1; r <= 4; r++) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 6, r * 26, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  return finalizeColorTexture(canvas, maxAnisotropy);
}

/**
 * Gritty charcoal silicon-carbide skateboard grip tape texture.
 */
export function createSkateboardGripTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#232428';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 14000; i++) {
    const x = (i * 109 + ((i * i) % 97)) % 512;
    const y = (i * 211 + ((i * 19) % 83)) % 512;
    const pick = i % 5;
    ctx.fillStyle =
      pick === 0
        ? 'rgba(255,255,255,0.12)'
        : pick === 1
          ? 'rgba(200,205,212,0.08)'
          : pick === 2
            ? 'rgba(0,0,0,0.34)'
            : 'rgba(110,114,122,0.09)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeColorTexture(canvas, maxAnisotropy);
}


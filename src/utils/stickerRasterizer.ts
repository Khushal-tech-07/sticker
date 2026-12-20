/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ReferenceImagePayload } from '../types/sticker';

const RASTER_SIZE = 768;
const BORDER_RADIUS_PX = 20;

export type StickerShapeMode = 'diecut' | 'stamp' | 'oval' | 'none';

export interface RasterizeStickerOptions {
  shape?: StickerShapeMode;
}

/**
 * Converts a generated SVG sticker into a high-resolution transparent PNG
 * wrapped in a smooth die-cut white vinyl border ('diecut'), a rectangular
 * white perforated stamp border ('stamp'), an oval white border ('oval'),
 * or borderless ('none').
 */
export async function rasterizeDieCutSticker(
  svgMarkup: string,
  options: RasterizeStickerOptions = {},
): Promise<{
  dataUrl: string;
  aspectRatio: number;
}> {
  const img = await loadSvgImage(svgMarkup);

  if (options.shape === 'stamp') {
    return rasterizeStampSticker(img);
  }
  if (options.shape === 'oval') {
    return rasterizeOvalLithoSticker(img);
  }

  const workCanvas = document.createElement('canvas');
  workCanvas.width = RASTER_SIZE;
  workCanvas.height = RASTER_SIZE;
  const ctx = workCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context.');
  }

  // Draw base SVG centered preserving aspect ratio with room for die-cut border
  const pad = options.shape === 'none' ? 24 : 64;
  const maxDraw = RASTER_SIZE - pad * 2;
  const natW = img.naturalWidth || 512;
  const natH = img.naturalHeight || 512;
  const fitScale = maxDraw / Math.max(natW, natH);
  const drawW = natW * fitScale;
  const drawH = natH * fitScale;
  const drawX = (RASTER_SIZE - drawW) / 2;
  const drawY = (RASTER_SIZE - drawH) / 2;
  ctx.clearRect(0, 0, RASTER_SIZE, RASTER_SIZE);
  ctx.drawImage(img, drawX, drawY, drawW, drawH);

  // Create pure-white silhouette canvas by tinting the rasterized alpha
  const silhouetteCanvas = document.createElement('canvas');
  silhouetteCanvas.width = RASTER_SIZE;
  silhouetteCanvas.height = RASTER_SIZE;
  const silCtx = silhouetteCanvas.getContext('2d');
  if (!silCtx) {
    throw new Error('Could not initialize silhouette canvas.');
  }

  silCtx.drawImage(workCanvas, 0, 0);
  silCtx.globalCompositeOperation = 'source-in';
  silCtx.fillStyle = '#ffffff';
  silCtx.fillRect(0, 0, RASTER_SIZE, RASTER_SIZE);
  silCtx.globalCompositeOperation = 'source-over';

  // Build dilated die-cut border by stamping the white silhouette around a circle
  const stickerCanvas = document.createElement('canvas');
  stickerCanvas.width = RASTER_SIZE;
  stickerCanvas.height = RASTER_SIZE;
  const outCtx = stickerCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Could not initialize output sticker canvas.');
  }

  if (options.shape !== 'none') {
    // Subtle darker outer hairline (vinyl die-cut edge)
    const outlineCanvas = document.createElement('canvas');
    outlineCanvas.width = RASTER_SIZE;
    outlineCanvas.height = RASTER_SIZE;
    const edgeCtx = outlineCanvas.getContext('2d');
    if (edgeCtx) {
      const edgeSteps = 28;
      const edgeRadius = BORDER_RADIUS_PX + 2.5;
      for (let i = 0; i < edgeSteps; i++) {
        const angle = (i / edgeSteps) * Math.PI * 2;
        edgeCtx.drawImage(
          silhouetteCanvas,
          Math.cos(angle) * edgeRadius,
          Math.sin(angle) * edgeRadius,
        );
      }
      edgeCtx.globalCompositeOperation = 'source-in';
      edgeCtx.fillStyle = '#c8c8d0';
      edgeCtx.fillRect(0, 0, RASTER_SIZE, RASTER_SIZE);
      edgeCtx.globalCompositeOperation = 'source-over';
      outCtx.drawImage(outlineCanvas, 0, 0);
    }

    // Stamp pure white die-cut border
    const steps = 36;
    for (let r = BORDER_RADIUS_PX; r >= 6; r -= 7) {
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        outCtx.drawImage(
          silhouetteCanvas,
          Math.cos(angle) * r,
          Math.sin(angle) * r,
        );
      }
    }
    outCtx.drawImage(silhouetteCanvas, 0, 0);
  }

  // Composite the crisp colored illustration on top
  outCtx.drawImage(workCanvas, 0, 0);

  // Find tight alpha bounding box so sticker size in mm reflects true artwork bounds
  const imageData = outCtx.getImageData(0, 0, RASTER_SIZE, RASTER_SIZE);
  const { data } = imageData;
  let minX = RASTER_SIZE;
  let minY = RASTER_SIZE;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < RASTER_SIZE; y += 2) {
    for (let x = 0; x < RASTER_SIZE; x += 2) {
      const alpha = data[(y * RASTER_SIZE + x) * 4 + 3];
      if (alpha > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return {
      dataUrl: stickerCanvas.toDataURL('image/png'),
      aspectRatio: 1,
    };
  }

  const cropPad = 10;
  const sx = Math.max(0, minX - cropPad);
  const sy = Math.max(0, minY - cropPad);
  const sw = Math.min(RASTER_SIZE - sx, maxX - minX + cropPad * 2);
  const sh = Math.min(RASTER_SIZE - sy, maxY - minY + cropPad * 2);
  const side = Math.max(sw, sh);

  // Center the cropped sticker inside a square PNG canvas so UV mapping has zero distortion
  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = RASTER_SIZE;
  finalCanvas.height = RASTER_SIZE;
  const finalCtx = finalCanvas.getContext('2d');
  if (!finalCtx) {
    return {
      dataUrl: stickerCanvas.toDataURL('image/png'),
      aspectRatio: 1,
    };
  }

  const scale = (RASTER_SIZE - 24) / side;
  const destW = sw * scale;
  const destH = sh * scale;
  const destX = (RASTER_SIZE - destW) / 2;
  const destY = (RASTER_SIZE - destH) / 2;

  finalCtx.drawImage(stickerCanvas, sx, sy, sw, sh, destX, destY, destW, destH);

  return {
    dataUrl: finalCanvas.toDataURL('image/png'),
    aspectRatio: sw / sh,
  };
}

/**
 * Renders a rectangular stamp-shaped sticker with scalloped perforated white borders,
 * subtle inner stamp detailing, and soft pastel paper texture over the generated scene.
 */
function rasterizeStampSticker(img: HTMLImageElement): {
  dataUrl: string;
  aspectRatio: number;
} {
  const stampW = 556;
  const stampH = 644;
  const stampX = Math.round((RASTER_SIZE - stampW) / 2);
  const stampY = Math.round((RASTER_SIZE - stampH) / 2);
  const toothR = 8.5;

  // Build perforated stamp silhouette mask
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = RASTER_SIZE;
  maskCanvas.height = RASTER_SIZE;
  const mCtx = maskCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Could not initialize stamp mask canvas.');
  }

  mCtx.fillStyle = '#ffffff';
  mCtx.fillRect(stampX, stampY, stampW, stampH);

  // Punch semi-circular stamp perforations along all 4 rectangular edges
  mCtx.globalCompositeOperation = 'destination-out';
  const punchCountX = 18;
  const punchCountY = 21;
  const stepX = stampW / punchCountX;
  const stepY = stampH / punchCountY;

  for (let i = 1; i < punchCountX; i++) {
    const cx = stampX + i * stepX;
    mCtx.beginPath();
    mCtx.arc(cx, stampY, toothR, 0, Math.PI * 2);
    mCtx.fill();
    mCtx.beginPath();
    mCtx.arc(cx, stampY + stampH, toothR, 0, Math.PI * 2);
    mCtx.fill();
  }

  for (let j = 1; j < punchCountY; j++) {
    const cy = stampY + j * stepY;
    mCtx.beginPath();
    mCtx.arc(stampX, cy, toothR, 0, Math.PI * 2);
    mCtx.fill();
    mCtx.beginPath();
    mCtx.arc(stampX + stampW, cy, toothR, 0, Math.PI * 2);
    mCtx.fill();
  }
  mCtx.globalCompositeOperation = 'source-over';

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = RASTER_SIZE;
  finalCanvas.height = RASTER_SIZE;
  const outCtx = finalCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Could not initialize stamp output canvas.');
  }

  // Subtle hairline outer contour around perforated teeth
  const edgeCanvas = document.createElement('canvas');
  edgeCanvas.width = RASTER_SIZE;
  edgeCanvas.height = RASTER_SIZE;
  const edgeCtx = edgeCanvas.getContext('2d');
  if (edgeCtx) {
    const steps = 20;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      edgeCtx.drawImage(maskCanvas, Math.cos(a) * 2.4, Math.sin(a) * 2.4);
    }
    edgeCtx.globalCompositeOperation = 'source-in';
    edgeCtx.fillStyle = '#c6c6cf';
    edgeCtx.fillRect(0, 0, RASTER_SIZE, RASTER_SIZE);
    edgeCtx.globalCompositeOperation = 'source-over';
    outCtx.drawImage(edgeCanvas, 0, 0);
  }

  // Crisp pure white rectangular perforated stamp body
  outCtx.drawImage(maskCanvas, 0, 0);

  // Subtle detailed inner border frame on the white stamp margin
  const framePad = 24;
  outCtx.save();
  outCtx.strokeStyle = 'rgba(205, 203, 212, 0.72)';
  outCtx.lineWidth = 1.5;
  outCtx.strokeRect(
    stampX + framePad,
    stampY + framePad,
    stampW - framePad * 2,
    stampH - framePad * 2,
  );
  // Tiny stamp corner tick marks
  outCtx.strokeStyle = 'rgba(182, 180, 192, 0.78)';
  outCtx.lineWidth = 1.25;
  const tick = 7;
  const fx1 = stampX + framePad;
  const fy1 = stampY + framePad;
  const fx2 = stampX + stampW - framePad;
  const fy2 = stampY + stampH - framePad;
  outCtx.beginPath();
  outCtx.moveTo(fx1 - tick, fy1);
  outCtx.lineTo(fx1, fy1);
  outCtx.lineTo(fx1, fy1 - tick);
  outCtx.moveTo(fx2 + tick, fy1);
  outCtx.lineTo(fx2, fy1);
  outCtx.lineTo(fx2, fy1 - tick);
  outCtx.moveTo(fx1 - tick, fy2);
  outCtx.lineTo(fx1, fy2);
  outCtx.lineTo(fx1, fy2 + tick);
  outCtx.moveTo(fx2 + tick, fy2);
  outCtx.lineTo(fx2, fy2);
  outCtx.lineTo(fx2, fy2 + tick);
  outCtx.stroke();
  outCtx.restore();

  // Inner rectangular artwork window (fits full artwork cleanly inside frame, zero untrimmed edges)
  const borderMargin = 34;
  const artX = stampX + borderMargin;
  const artY = stampY + borderMargin;
  const artW = stampW - borderMargin * 2;
  const artH = stampH - borderMargin * 2;

  outCtx.save();
  outCtx.beginPath();
  outCtx.rect(artX, artY, artW, artH);
  outCtx.clip();

  // Soft pastel cream background inside the stamp art window
  outCtx.fillStyle = '#fffdf8';
  outCtx.fillRect(artX, artY, artW, artH);

  // Scale generated SVG artwork to fill the rectangular window cleanly without untrimmed borders
  const imgW = img.width || 512;
  const imgH = img.height || 512;
  // Map inner ~86% safe area of the SVG into the rectangular art window so scenes fill edge-to-edge
  const srcCrop = 0.07;
  const sx = imgW * srcCrop;
  const sy = imgH * srcCrop;
  const sw = imgW * (1 - srcCrop * 2);
  const sh = imgH * (1 - srcCrop * 2);
  const coverScale = Math.max(artW / sw, artH / sh);
  const drawW = sw * coverScale;
  const drawH = sh * coverScale;
  const drawX = artX + (artW - drawW) / 2;
  const drawY = artY + (artH - drawH) / 2;
  outCtx.drawImage(img, sx, sy, sw, sh, drawX, drawY, drawW, drawH);

  // Subtle pastel / pencil-crayon paper tooth grain overlay
  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = 128;
  grainCanvas.height = 128;
  const gCtx = grainCanvas.getContext('2d');
  if (gCtx) {
    const gData = gCtx.createImageData(128, 128);
    for (let i = 0; i < gData.data.length; i += 4) {
      const v = 228 + Math.floor(Math.random() * 27);
      gData.data[i] = v;
      gData.data[i + 1] = v - 2;
      gData.data[i + 2] = v;
      gData.data[i + 3] = Math.random() > 0.45 ? 24 : 8;
    }
    gCtx.putImageData(gData, 0, 0);
    const pattern = outCtx.createPattern(grainCanvas, 'repeat');
    if (pattern) {
      outCtx.fillStyle = pattern;
      outCtx.fillRect(artX, artY, artW, artH);
    }
  }

  // Delicate diffused white border haze just inside the art window edge
  const edgeFade = 12;
  const topGrad = outCtx.createLinearGradient(0, artY, 0, artY + edgeFade);
  topGrad.addColorStop(0, 'rgba(255,255,255,0.52)');
  topGrad.addColorStop(1, 'rgba(255,255,255,0)');
  outCtx.fillStyle = topGrad;
  outCtx.fillRect(artX, artY, artW, edgeFade);

  const botGrad = outCtx.createLinearGradient(0, artY + artH, 0, artY + artH - edgeFade);
  botGrad.addColorStop(0, 'rgba(255,255,255,0.52)');
  botGrad.addColorStop(1, 'rgba(255,255,255,0)');
  outCtx.fillStyle = botGrad;
  outCtx.fillRect(artX, artY + artH - edgeFade, artW, edgeFade);

  const leftGrad = outCtx.createLinearGradient(artX, 0, artX + edgeFade, 0);
  leftGrad.addColorStop(0, 'rgba(255,255,255,0.52)');
  leftGrad.addColorStop(1, 'rgba(255,255,255,0)');
  outCtx.fillStyle = leftGrad;
  outCtx.fillRect(artX, artY, edgeFade, artH);

  const rightGrad = outCtx.createLinearGradient(artX + artW, 0, artX + artW - edgeFade, 0);
  rightGrad.addColorStop(0, 'rgba(255,255,255,0.52)');
  rightGrad.addColorStop(1, 'rgba(255,255,255,0)');
  outCtx.fillStyle = rightGrad;
  outCtx.fillRect(artX + artW - edgeFade, artY, edgeFade, artH);

  outCtx.restore();

  return {
    dataUrl: finalCanvas.toDataURL('image/png'),
    aspectRatio: stampW / stampH,
  };
}

/**
 * Renders an oval sticker over transparent alpha background with a crisp white
 * die-cut rim and centered Japandi electric-blue lithography artwork inside.
 */
function rasterizeOvalLithoSticker(img: HTMLImageElement): {
  dataUrl: string;
  aspectRatio: number;
} {
  const cx = RASTER_SIZE / 2;
  const cy = RASTER_SIZE / 2;
  const outerRx = 278;
  const outerRy = 332;
  const borderMargin = 20;
  const artRx = outerRx - borderMargin;
  const artRy = outerRy - borderMargin;

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = RASTER_SIZE;
  finalCanvas.height = RASTER_SIZE;
  const outCtx = finalCanvas.getContext('2d');
  if (!outCtx) {
    throw new Error('Could not initialize oval sticker canvas.');
  }

  // Subtle hairline outer contour around the oval die-cut sticker
  outCtx.save();
  outCtx.beginPath();
  outCtx.ellipse(cx, cy, outerRx + 2.5, outerRy + 2.5, 0, 0, Math.PI * 2);
  outCtx.fillStyle = '#c8ccd6';
  outCtx.fill();

  // Pure white oval sticker base
  outCtx.beginPath();
  outCtx.ellipse(cx, cy, outerRx, outerRy, 0, 0, Math.PI * 2);
  outCtx.fillStyle = '#ffffff';
  outCtx.fill();
  outCtx.restore();

  // Clip inner oval artwork window so every ink mark fits inside the oval frame with zero untrimmed edges
  outCtx.save();
  outCtx.beginPath();
  outCtx.ellipse(cx, cy, artRx, artRy, 0, 0, Math.PI * 2);
  outCtx.clip();

  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(cx - artRx, cy - artRy, artRx * 2, artRy * 2);

  // Align the SVG's inner 368x444 oval (rx=184, ry=222 in 512x512) neatly inside the inner oval window
  const imgW = img.width || 512;
  const imgH = img.height || 512;
  const svgOvalW = imgW * (368 / 512);
  const svgOvalH = imgH * (444 / 512);
  const scale = Math.min((artRx * 2) / svgOvalW, (artRy * 2) / svgOvalH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  outCtx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);

  // Subtle faint lithographic stone/paper tooth texture
  const grainCanvas = document.createElement('canvas');
  grainCanvas.width = 128;
  grainCanvas.height = 128;
  const gCtx = grainCanvas.getContext('2d');
  if (gCtx) {
    const gData = gCtx.createImageData(128, 128);
    for (let i = 0; i < gData.data.length; i += 4) {
      const speck = Math.random() > 0.92;
      gData.data[i] = speck ? 210 : 255;
      gData.data[i + 1] = speck ? 222 : 255;
      gData.data[i + 2] = 255;
      gData.data[i + 3] = speck ? 18 : 0;
    }
    gCtx.putImageData(gData, 0, 0);
    const pattern = outCtx.createPattern(grainCanvas, 'repeat');
    if (pattern) {
      outCtx.fillStyle = pattern;
      outCtx.fillRect(cx - artRx, cy - artRy, artRx * 2, artRy * 2);
    }
  }

  outCtx.restore();

  return {
    dataUrl: finalCanvas.toDataURL('image/png'),
    aspectRatio: outerRx / outerRy,
  };
}

/**
 * Downscales and prepares an uploaded image file as a base64 ReferenceImagePayload
 * for multimodal sticker generation.
 */
export async function prepareReferenceImage(file: File): Promise<ReferenceImagePayload> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read uploaded reference image.'));
      el.src = objectUrl;
    });

    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round((img.width || 512) * scale));
    const height = Math.max(1, Math.round((img.height || 512) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not process reference image.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const previewUrl = canvas.toDataURL(mimeType, mimeType === 'image/jpeg' ? 0.88 : undefined);
    const data = previewUrl.split(',')[1] || '';

    return {
      name: file.name || 'reference',
      mimeType,
      data,
      previewUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Loads an already-made sticker image (PNG/WebP/SVG/etc.), trims transparent margins,
 * and centers it inside a crisp 768x768 transparent PNG ready for printing & 3D decals.
 */
export async function prepareUploadedStickerPng(file: File): Promise<{
  dataUrl: string;
  aspectRatio: number;
  title: string;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read uploaded sticker image.'));
      el.src = objectUrl;
    });

    const rawW = img.naturalWidth || img.width || 512;
    const rawH = img.naturalHeight || img.height || 512;
    const sampleScale = Math.min(1, RASTER_SIZE / Math.max(rawW, rawH));
    const sw = Math.max(1, Math.round(rawW * sampleScale));
    const sh = Math.max(1, Math.round(rawH * sampleScale));

    const workCanvas = document.createElement('canvas');
    workCanvas.width = sw;
    workCanvas.height = sh;
    const wCtx = workCanvas.getContext('2d');
    if (!wCtx) {
      throw new Error('Could not process uploaded sticker image.');
    }
    wCtx.clearRect(0, 0, sw, sh);
    wCtx.drawImage(img, 0, 0, sw, sh);

    const { data } = wCtx.getImageData(0, 0, sw, sh);
    let minX = sw;
    let minY = sh;
    let maxX = 0;
    let maxY = 0;

    for (let y = 0; y < sh; y += 2) {
      for (let x = 0; x < sw; x += 2) {
        if (data[(y * sw + x) * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const cropPad = 6;
    const sx = maxX > minX ? Math.max(0, minX - cropPad) : 0;
    const sy = maxY > minY ? Math.max(0, minY - cropPad) : 0;
    const cropW = maxX > minX ? Math.min(sw - sx, maxX - minX + cropPad * 2) : sw;
    const cropH = maxY > minY ? Math.min(sh - sy, maxY - minY + cropPad * 2) : sh;
    const side = Math.max(cropW, cropH);

    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = RASTER_SIZE;
    finalCanvas.height = RASTER_SIZE;
    const finalCtx = finalCanvas.getContext('2d');
    if (!finalCtx) {
      throw new Error('Could not initialize output sticker canvas.');
    }

    const fitScale = (RASTER_SIZE - 28) / side;
    const destW = cropW * fitScale;
    const destH = cropH * fitScale;
    const destX = (RASTER_SIZE - destW) / 2;
    const destY = (RASTER_SIZE - destH) / 2;
    finalCtx.clearRect(0, 0, RASTER_SIZE, RASTER_SIZE);
    finalCtx.drawImage(workCanvas, sx, sy, cropW, cropH, destX, destY, destW, destH);

    const rawName = (file.name || 'Uploaded Sticker')
      .replace(/\.[^/.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();

    return {
      dataUrl: finalCanvas.toDataURL('image/png'),
      aspectRatio: cropW / cropH,
      title: rawName || 'Uploaded Sticker',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Normalizes a generated raster sticker image (e.g. from Nano Banana 3 or
 * Gemini image models) into a tight, centered 768x768 transparent PNG.
 * Preserves native alpha transparency; if the returned image has an opaque
 * solid-white background around the edges, softly knocks out the connected exterior white.
 */
export async function prepareGeneratedImageSticker(sourceDataUrl: string): Promise<{
  dataUrl: string;
  aspectRatio: number;
}> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode generated sticker image.'));
    el.src = sourceDataUrl;
  });

  const rawW = img.naturalWidth || img.width || RASTER_SIZE;
  const rawH = img.naturalHeight || img.height || RASTER_SIZE;
  const sampleScale = Math.min(1, RASTER_SIZE / Math.max(rawW, rawH));
  const sw = Math.max(1, Math.round(rawW * sampleScale));
  const sh = Math.max(1, Math.round(rawH * sampleScale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = sw;
  workCanvas.height = sh;
  const wCtx = workCanvas.getContext('2d');
  if (!wCtx) {
    throw new Error('Could not process generated sticker image.');
  }
  wCtx.clearRect(0, 0, sw, sh);
  wCtx.drawImage(img, 0, 0, sw, sh);

  const imgData = wCtx.getImageData(0, 0, sw, sh);
  const { data } = imgData;

  let hasTransparency = false;
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] < 245) {
      hasTransparency = true;
      break;
    }
  }

  // If image has no alpha channel transparency and corners are solid near-white,
  // flood-fill exterior white pixels cleanly to alpha = 0
  if (!hasTransparency) {
    const isNearWhite = (idx: number) =>
      data[idx] >= 240 && data[idx + 1] >= 240 && data[idx + 2] >= 240;
    const cornerOffsets = [
      0,
      (sw - 1) * 4,
      (sh - 1) * sw * 4,
      ((sh - 1) * sw + (sw - 1)) * 4,
    ];
    if (cornerOffsets.every((offset) => isNearWhite(offset))) {
      const visited = new Uint8Array(sw * sh);
      const queue = new Int32Array(sw * sh);
      let head = 0;
      let tail = 0;

      const pushIfWhite = (x: number, y: number) => {
        if (x < 0 || x >= sw || y < 0 || y >= sh) return;
        const p = y * sw + x;
        if (visited[p]) return;
        const idx = p * 4;
        if (data[idx] >= 236 && data[idx + 1] >= 236 && data[idx + 2] >= 236) {
          visited[p] = 1;
          queue[tail++] = p;
        }
      };

      for (let x = 0; x < sw; x++) {
        pushIfWhite(x, 0);
        pushIfWhite(x, sh - 1);
      }
      for (let y = 0; y < sh; y++) {
        pushIfWhite(0, y);
        pushIfWhite(sw - 1, y);
      }

      while (head < tail) {
        const p = queue[head++];
        data[p * 4 + 3] = 0;
        const px = p % sw;
        const py = (p - px) / sw;
        pushIfWhite(px + 1, py);
        pushIfWhite(px - 1, py);
        pushIfWhite(px, py + 1);
        pushIfWhite(px, py - 1);
      }
      wCtx.putImageData(imgData, 0, 0);
    }
  }

  let minX = sw;
  let minY = sh;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < sh; y += 2) {
    for (let x = 0; x < sw; x += 2) {
      if (data[(y * sw + x) * 4 + 3] > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const cropPad = 6;
  const sx = maxX > minX ? Math.max(0, minX - cropPad) : 0;
  const sy = maxY > minY ? Math.max(0, minY - cropPad) : 0;
  const cropW = maxX > minX ? Math.min(sw - sx, maxX - minX + cropPad * 2) : sw;
  const cropH = maxY > minY ? Math.min(sh - sy, maxY - minY + cropPad * 2) : sh;
  const side = Math.max(cropW, cropH);

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = RASTER_SIZE;
  finalCanvas.height = RASTER_SIZE;
  const finalCtx = finalCanvas.getContext('2d');
  if (!finalCtx) {
    return { dataUrl: sourceDataUrl, aspectRatio: sw / sh };
  }

  const fitScale = (RASTER_SIZE - 28) / side;
  const destW = cropW * fitScale;
  const destH = cropH * fitScale;
  const destX = (RASTER_SIZE - destW) / 2;
  const destY = (RASTER_SIZE - destH) / 2;
  finalCtx.clearRect(0, 0, RASTER_SIZE, RASTER_SIZE);
  finalCtx.drawImage(workCanvas, sx, sy, cropW, cropH, destX, destY, destW, destH);

  return {
    dataUrl: finalCanvas.toDataURL('image/png'),
    aspectRatio: cropW / cropH,
  };
}

function loadSvgImage(svgMarkup: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to render generated sticker SVG.'));
    };
    img.src = url;
  });
}

function buildSafePngFilename(title?: string): string {
  const base = (title ?? 'sticker')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'sticker'}.png`;
}

export async function downloadStickerPng(dataUrl: string, title?: string): Promise<void> {
  if (!dataUrl) return;
  const filename = buildSafePngFilename(title);

  const triggerDownload = (href: string, revokeAfter = false) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    if (revokeAfter) {
      window.setTimeout(() => URL.revokeObjectURL(href), 1500);
    }
  };

  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();

    if (blob.type === 'image/png') {
      const objectUrl = URL.createObjectURL(blob);
      triggerDownload(objectUrl, true);
      return;
    }

    const bitmapUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode sticker image.'));
        el.src = bitmapUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || RASTER_SIZE;
      canvas.height = img.naturalHeight || RASTER_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        triggerDownload(dataUrl);
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const pngBlob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );
      if (pngBlob) {
        const pngUrl = URL.createObjectURL(pngBlob);
        triggerDownload(pngUrl, true);
        return;
      }
    } finally {
      URL.revokeObjectURL(bitmapUrl);
    }
  } catch {
    // Fall back to direct data URL download
  }

  triggerDownload(dataUrl);
}


/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import {
  createRateLimiter,
  getGeminiApiKey,
  isProductionRuntime,
  redactApiKey,
  requireAllowedOrigin,
  resolveAllowedModel,
  safeErrorStatus,
  stripBodyMiddleware,
} from './server/security';

const DEFAULT_MODEL = 'gemini-nano-banana-3';
const HELPER_TEXT_MODEL = 'gemini-3-flash-preview';
const ALLOWED_MODELS = new Set<string>([
  'gemini-nano-banana-3',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-3-pro-image',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-lite-image',
]);

const app = express();
app.set('trust proxy', 2);
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '12mb' }));
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.use('/api', stripBodyMiddleware);
app.use('/api', requireAllowedOrigin);

const connectionRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  maxConcurrent: 4,
});

const generateRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 24,
  maxConcurrent: 4,
});

function getGeminiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();

  if (!apiKey) {
    throw new Error(
      'API key is not configured. Please set GEMINI_API_KEY in your environment variables.',
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withTransientRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = /503|UNAVAILABLE|high demand|overloaded|ETIMEDOUT|ECONNRESET/i.test(msg);
      if (!isTransient || attempt >= maxRetries) {
        throw err;
      }
      const delayMs = 650 * Math.pow(2, attempt);
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

function sanitizeSvgContent(raw: string): string {
  let cleaned = raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*(?:"https?:[^"]*"|'https?:[^']*')/gi, '');

  // If the model wrapped it in an outer <svg>, extract the inner markup
  const svgMatch = cleaned.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  if (svgMatch) {
    cleaned = svgMatch[1];
  }
  return cleaned.trim();
}

const STICKER_SYSTEM_INSTRUCTION = `You are a master sticker illustrator creating charming, tactile, die-cut vinyl sticker artwork in clean SVG.

Design rules for svgBody (valid SVG inner elements placed inside <svg viewBox="0 0 512 512">):
1. Canvas & Safe Zone: Design centered within x: 64..448, y: 64..448 (leave ~64px margin on all sides for the die-cut white vinyl border added afterwards). Do NOT draw a background rectangle or white outline yourself — keep the background completely transparent!
2. Aesthetic: Cute, bold, graphic illustrated sticker style with:
   - Expressive dark outlines (stroke="#231942" or "#1D1B26", stroke-width="7" to "10", stroke-linecap="round", stroke-linejoin="round").
   - Rich multi-layered fills, <defs> linearGradient / radialGradient shading, specular highlight ellipses, rosy cheeks, subtle texture dots/scales/stripes, and charming personality.
   - Crisp readable silhouette even at small sticker sizes (30mm to 80mm).
3. Complexity: Use 12 to 35 clean, well-crafted SVG primitives (<path>, <circle>, <ellipse>, <rect>, <polygon>, <g>, <defs>/<linearGradient>). Never use <text> unless essential to the prompt (e.g. a tiny banner word); prefer pure illustration.
4. Safety: No <script>, no external URLs, no event handlers, valid XML attributes.`;

const BOLD_STYLE_PROMPT = `Style: abstract simplified version of scene in reference image / or reinterpretation if the reference is a sketch, bold colors (like #FA8FC5, #B5EFF0, #FEF553, and so on); painted with pencil crayons, watercolor crayons and soft pastels, diffused borders, dreamy aesthetic, blurred motions

High detailed flat sticker over white background, full sticker in the middle, no untrimmed edges. Adjust the sticker and scene so it fits perfectly inside the frame

Sticker shape: rectangular and with white detailed borders, like a stamp`;

const BOLD_SYSTEM_INSTRUCTION = `You are an expressive contemporary pastel & crayon illustrator creating dreamy, abstract-simplified rectangular stamp artwork in clean SVG.

Design rules for svgBody (valid SVG inner elements placed inside <svg viewBox="0 0 512 512">):
1. Rectangular Frame & Clipping: Wrap the entire scene inside a <g clip-path="url(#stampWindow)"> where <clipPath id="stampWindow"><rect x="36" y="20" width="440" height="472" rx="4" /></clipPath> is defined in <defs>. Fill the whole 440x472 rectangular window with rich layered atmosphere and color so there are zero untrimmed edges or gaps, and do NOT draw a white postage-stamp outer border yourself (the detailed perforated white stamp border is added around your rectangular frame afterwards).
2. Aesthetic — Pastel, Pencil Crayon, Watercolor Crayon & Blurred Motion:
   - Abstract simplified reinterpretation of the prompt and/or reference image (if a sketch is provided, reimagine it boldly into a vibrant painterly composition).
   - Palette: Bold luminous colors anchored around bubblegum pink (#FA8FC5), icy aqua (#B5EFF0), and butter yellow (#FEF553), paired with warm coral (#FF8B60), soft lilac (#C7B8FF), fresh mint (#9CE023), and deep berry/indigo accents (#2B2340) for contrast.
   - Diffused borders & blurred motion: Use <defs> <filter id="dreamyBlur"><feGaussianBlur stdDeviation="8" /></filter>, softer <filter id="softGlow"><feGaussianBlur stdDeviation="3.5" /></filter>, translucent overlapping <radialGradient> & <linearGradient> blooms, sweeping blurred motion ribbons, sketchy pencil-crayon hatched lines (stroke-linecap="round", varied opacity), and dreamy pastel clouds/halos.
   - Compose the scene so every key focal form sits cleanly inside x: 56..456, y: 40..472 without getting cut off awkwardly.
3. Complexity: Use 18 to 45 expressive layered SVG primitives (<path>, <circle>, <ellipse>, <rect>, <polygon>, <g>, <defs>, <filter>, <clipPath>, <linearGradient>, <radialGradient>). Avoid text unless explicitly requested.
4. Safety: No <script>, no external URLs, no event handlers, valid XML attributes.`;

const LITHOGRAPHY_STYLE_PROMPT = `Style: japandi simplified hand-crafted lithography in electric blue over white of reference image or sketch, imperfect, subtle mistakes, true ink

High detailed flat sticker over alpha background, full sticker in the middle, no untrimmed edges. Adjust the sticker and scene so it fits perfectly inside the frame

Sticker shape: oval`;

const LITHOGRAPHY_SYSTEM_INSTRUCTION = `You are a master Japandi printmaker crafting simplified, hand-inked electric-blue lithography oval sticker artwork in clean SVG.

Design rules for svgBody (valid SVG inner elements placed inside <svg viewBox="0 0 512 512">):
1. Oval Frame & Clipping: Wrap the composition inside <g clip-path="url(#lithoOval)"> where <clipPath id="lithoOval"><ellipse cx="256" cy="256" rx="184" ry="222" /></clipPath> is defined in <defs>. Keep the outer area outside the oval transparent and do NOT draw a white outer die-cut border yourself (the oval die-cut white border is added afterwards). Fill the oval background with crisp pure white (#ffffff) or subtle negative space so the full scene sits cleanly inside the frame with zero untrimmed edges.
2. Aesthetic — Japandi Simplified Hand-Crafted Lithography, Electric Blue True Ink & Subtle Imperfections:
   - Monochrome electric-blue printmaking palette over pure white: deep electric cobalt (#0047FF), vivid true ink blue (#0E56FF), darker pressed ink (#002DB3), and subtle lighter ink wash/misregistration tints (#4D84FF, #9BB9FF at low opacity). No other hues.
   - Simplified Japandi forms: calm, wabi-sabi minimalism with expressive negative space, bold graphic silhouettes, rhythmic dry-brush contour lines, stippled stone-litho ink speckles, and hand-carved hatching strokes (stroke-linecap="round", varied stroke-width="2.5" to "8").
   - Imperfect, subtle mistakes, true ink: introduce subtle authentic printmaker character—slight 1.5–3px ink misregistration echoes in faint blue, slightly uneven hand-drawn outlines, tiny ink flecks/breaks in linework, and organic asymmetry.
   - Compose the subject centered cleanly within x: 96..416, y: 68..444 so the entire sticker scene fits harmoniously inside the oval frame.
3. Complexity: Use 16 to 45 crisp SVG primitives (<path>, <circle>, <ellipse>, <rect>, <polygon>, <g>, <defs>, <clipPath>). Avoid <text> unless explicitly requested.
4. Safety: No <script>, no external URLs, no event handlers, valid XML attributes.`;

interface IncomingReferenceImage {
  mimeType?: unknown;
  data?: unknown;
}

const STUDIO_STYLE_PROMPTS: Record<string, { label: string; direction: string }> = {
  customizable: {
    label: 'fully customizable',
    direction:
      'Create a bespoke die-cut sticker illustration faithfully following the user text, shape, additional notes, and/or reference image.',
  },
  feeling_lucky: {
    label: "i'm feeling lucky",
    direction:
      'Randomizer across all sticker styles with two distinct styles and naive deadpan fun subjects/phrases.',
  },
  felt_patch: {
    label: 'felt patch',
    direction:
      'Style preset FELT PATCH: simple minimal handmade felt appliqué iron-on patch with loosely layered cut wool felt, deadpan humor, and zero stitches.',
  },
  text: {
    label: 'text',
    direction:
      'Style preset TEXT: hand-stamped foam letter typography on craft felt or bleached B&W photo print, flat-bed scanned with zero border or drop shadow.',
  },
  dot_image: {
    label: 'dot image',
    direction:
      'Style preset DOT IMAGE: hand-cut paper stippling (pointillism) window cutout on cream paper with extreme close-up subject bleeding past irregular asymmetric edges.',
  },
  tarot: {
    label: 'tarot',
    direction:
      'Style preset TAROT: early 1900s Art Nouveau lithograph tarot card allegory in 7:12 proportion on aged cream card stock with Roman numeral and serif title cartouche.',
  },
  chinese_new_year: {
    label: 'chinese new year',
    direction:
      'Style preset CHINESE NEW YEAR: 1950s-1970s Hong Kong firecracker label chromolithograph with photographic cutout medallion, peonies, sunburst rays, and Traditional Chinese banner.',
  },
  finish_line: {
    label: 'Finish line',
    direction:
      'Style preset FINISH LINE: bold cartoon racing pennant banner on a tilted flagpole with checkered borders, jagged flames on the trailing edge, and chunky black-outlined lettering.',
  },
};

type StickerAspectRatio =
  | '1:1'
  | '3:4'
  | '4:3'
  | '9:16'
  | '16:9'
  | '1:4'
  | '1:8'
  | '4:1'
  | '8:1';

type StickerThinkingStr = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';
type StickerQuality = '1K' | '2K' | '4K';
type StickerToolId =
  | 'googleSearch'
  | 'imageSearch'
  | 'urlContext'
  | 'googleMaps'
  | 'codeExecution';

interface StudioModelDescriptor {
  id: string;
  name: string;
  description: string;
  mode: 'image' | 'svg';
  availableInApi: boolean;
  requiresPaidKey: boolean;
  supportsAspectRatio: boolean;
  supportedAspectRatios: StickerAspectRatio[];
  supportsResolution: boolean;
  supportedResolutions: StickerQuality[];
  defaultResolution?: StickerQuality;
  supportsThinking: boolean;
  supportedThinkingLevels: StickerThinkingStr[];
  defaultThinkingLevel: StickerThinkingStr;
  supportedTools: StickerToolId[];
}

const STANDARD_ASPECT_RATIOS: StickerAspectRatio[] = ['1:1', '3:4', '4:3', '9:16', '16:9'];
const EXTENDED_ASPECT_RATIOS: StickerAspectRatio[] = [
  '1:1',
  '3:4',
  '4:3',
  '9:16',
  '16:9',
  '1:4',
  '1:8',
  '4:1',
  '8:1',
];

function formatModelDisplayName(rawModelId: string): string {
  const cleaned = rawModelId.replace(/^models\//, '').trim();
  if (cleaned.toLowerCase() === 'gemini-nano-banana-3') {
    return 'Nano Banana 3';
  }
  return cleaned;
}

function getModelCapabilities(
  rawId: string,
  displayName?: string,
  description?: string,
): StudioModelDescriptor {
  const id = rawId.replace(/^models\//, '').trim();
  const lower = id.toLowerCase();

  if (lower === 'gemini-nano-banana-3') {
    return {
      id,
      name: 'Nano Banana 3',
      description:
        description || 'Nano Banana 3 image generation · native transparent PNG · 1K / 2K / 4K',
      mode: 'image',
      availableInApi: true,
      requiresPaidKey: false,
      supportsAspectRatio: true,
      supportedAspectRatios: EXTENDED_ASPECT_RATIOS,
      supportsResolution: true,
      supportedResolutions: ['1K', '2K', '4K'],
      defaultResolution: '2K',
      supportsThinking: true,
      supportedThinkingLevels: ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH'],
      defaultThinkingLevel: 'MINIMAL',
      supportedTools: ['googleSearch', 'imageSearch'],
    };
  }

  if (lower.includes('nano-banana-2.1')) {
    return {
      id,
      name: displayName || id,
      description:
        description ||
        'High-quality image generation · 1K / 2K / 4K · Web & Image Search',
      mode: 'image',
      availableInApi: true,
      requiresPaidKey: false,
      supportsAspectRatio: true,
      supportedAspectRatios: EXTENDED_ASPECT_RATIOS,
      supportsResolution: true,
      supportedResolutions: ['1K', '2K', '4K'],
      supportsThinking: true,
      supportedThinkingLevels: ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'],
      defaultThinkingLevel: 'LOW',
      supportedTools: ['googleSearch', 'imageSearch'],
    };
  }

  if (lower.includes('3-pro-image')) {
    return {
      id,
      name: displayName || id,
      description:
        description || 'Pro image generation · 1K / 2K / 4K · Google Search grounding',
      mode: 'image',
      availableInApi: true,
      requiresPaidKey: false,
      supportsAspectRatio: true,
      supportedAspectRatios: EXTENDED_ASPECT_RATIOS,
      supportsResolution: true,
      supportedResolutions: ['1K', '2K', '4K'],
      supportsThinking: true,
      supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
      defaultThinkingLevel: 'LOW',
      supportedTools: ['googleSearch'],
    };
  }

  if (lower.includes('image')) {
    return {
      id,
      name: displayName || id,
      description: description || 'Fast raster image generation',
      mode: 'image',
      availableInApi: true,
      requiresPaidKey: false,
      supportsAspectRatio: true,
      supportedAspectRatios: STANDARD_ASPECT_RATIOS,
      supportsResolution: false,
      supportedResolutions: [],
      supportsThinking: true,
      supportedThinkingLevels: ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'],
      defaultThinkingLevel: 'LOW',
      supportedTools: [],
    };
  }

  // Text / Multimodal reasoning models generating crisp die-cut vector SVG
  const isFlashLite = lower.includes('flash-lite');
  const isThinkingCapable = lower.includes('gemini-3') || lower.includes('2.5');

  const supportedThinkingLevels: StickerThinkingStr[] = isFlashLite
    ? ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH']
    : isThinkingCapable
      ? ['LOW', 'MEDIUM', 'HIGH']
      : [];

  const supportedTools: StickerToolId[] = isThinkingCapable
    ? ['googleSearch', 'urlContext', 'googleMaps', 'codeExecution']
    : ['googleSearch'];

  return {
    id,
    name: displayName || id,
    description: description || 'Vector SVG die-cut sticker illustration',
    mode: 'svg',
    availableInApi: true,
    requiresPaidKey: false,
    supportsAspectRatio: true,
    supportedAspectRatios: STANDARD_ASPECT_RATIOS,
    supportsResolution: false,
    supportedResolutions: [],
    supportsThinking: isThinkingCapable,
    supportedThinkingLevels,
    defaultThinkingLevel: 'LOW',
    supportedTools,
  };
}

function modelPriorityScore(id: string): number {
  const lower = id.toLowerCase();
  if (lower === 'gemini-nano-banana-3') return 0;
  if (lower === 'gemini-nano-banana-2.1') return 1;
  if (lower === 'gemini-3-pro-image') return 2;
  if (lower === 'gemini-3.1-flash-lite-image') return 3;
  if (lower === 'gemini-3-flash-preview') return 10;
  if (lower === 'gemini-3.1-flash-lite') return 11;
  if (lower === 'gemini-2.5-flash') return 12;
  return 20;
}

function mapThinkingLevel(raw: unknown): ThinkingLevel {
  switch (typeof raw === 'string' ? raw.toUpperCase() : '') {
    case 'MINIMAL':
      return ThinkingLevel.MINIMAL;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    case 'XHIGH':
      return ThinkingLevel.XHIGH;
    case 'LOW':
    default:
      return ThinkingLevel.LOW;
  }
}

function getSvgFrameForAspectRatio(ratio: StickerAspectRatio): {
  width: number;
  height: number;
  safeBox: string;
} {
  switch (ratio) {
    case '3:4':
      return { width: 384, height: 512, safeBox: 'x: 48..336, y: 64..448' };
    case '4:3':
      return { width: 512, height: 384, safeBox: 'x: 64..448, y: 48..336' };
    case '9:16':
      return { width: 288, height: 512, safeBox: 'x: 36..252, y: 64..448' };
    case '16:9':
      return { width: 512, height: 288, safeBox: 'x: 64..448, y: 36..252' };
    case '1:1':
    default:
      return { width: 512, height: 512, safeBox: 'x: 64..448, y: 64..448' };
  }
}

function extractStickerJson(
  rawText: string,
  fallbackTitle: string,
): { title?: string; svgBody?: string } {
  const trimmed = rawText.trim();
  if (!trimmed) return {};

  const tryParse = (candidate: string) => {
    try {
      return JSON.parse(candidate) as { title?: string; svgBody?: string };
    } catch {
      return null;
    }
  };

  const direct = tryParse(trimmed);
  if (direct) return direct;

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    const parsedFence = tryParse(fenced[1].trim());
    if (parsedFence) return parsedFence;
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    const sliced = tryParse(trimmed.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  if (/<svg[\s>]|<path[\s>]|<circle[\s>]|<g[\s>]/i.test(trimmed)) {
    return { title: fallbackTitle, svgBody: trimmed };
  }

  return {};
}

interface GroundingSource {
  title: string;
  uri: string;
  kind: 'web' | 'maps';
}

function extractGroundingSources(response: unknown): GroundingSource[] {
  const candidates = (response as { candidates?: Array<{ groundingMetadata?: { groundingChunks?: unknown[] } }> })
    ?.candidates;
  const chunks = candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];

  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const c = chunk as {
      web?: { uri?: string; title?: string };
      maps?: { uri?: string; title?: string };
    };
    const webUri = typeof c?.web?.uri === 'string' ? c.web.uri.trim() : '';
    if (webUri && /^https?:\/\//i.test(webUri) && !seen.has(webUri)) {
      seen.add(webUri);
      sources.push({
        title: c.web?.title?.trim() || webUri,
        uri: webUri,
        kind: 'web',
      });
    }
    const mapsUri = typeof c?.maps?.uri === 'string' ? c.maps.uri.trim() : '';
    if (mapsUri && /^https?:\/\//i.test(mapsUri) && !seen.has(mapsUri)) {
      seen.add(mapsUri);
      sources.push({
        title: c.maps?.title?.trim() || mapsUri,
        uri: mapsUri,
        kind: 'maps',
      });
    }
  }
  return sources.slice(0, 8);
}

function buildFullyCustomizablePrompt(params: {
  rawPrompt: string;
  stickerText: string;
  cardOrObject: string;
  stickerShape: string;
  additionalNotes: string;
  hasReference: boolean;
  noText?: boolean;
}): string {
  const textVal = params.noText
    ? 'NONE — render NO text, NO words, NO letters, NO numbers anywhere on the sticker (pure illustration/object only)'
    : params.stickerText || 'none';
  const modeVal = params.cardOrObject.trim().toUpperCase().startsWith('OBJECT')
    ? 'OBJECT'
    : 'CARD';
  const shapeVal =
    params.stickerShape ||
    (params.hasReference
      ? modeVal === 'OBJECT'
        ? 'the object shown in the attached reference image'
        : 'inspired by the attached reference image'
      : 'none');

  const modeBlock =
    modeVal === 'OBJECT'
      ? params.noText
        ? `MODE: OBJECT
OBJECT = a real everyday object
(fruit, candy, cheap toy, food, insect, small household item). Photographed realistically with a glossy feeling, completely blank with NO printed text or label. The object fits perfectly onto the edges of the
png, filling the whole png surface`
        : `MODE: OBJECT
OBJECT = a real everyday object
(fruit, candy, cheap toy, food, insect, small household item). Photographed realistically with a glossy feeling, with the text printed directly on its surface like a product label or ink stamp, following the photographed object's natural curvature and shape. The object fits perfectly onto the edges of the
png, filling the whole png surface`
      : params.noText
        ? `MODE: CARD
CARD = a flat printed paper (oval, rounded
rectangle, ticket stub, matchbook, luggage tag, badge) with a bold single-colour halftone or risograph illustration and NO text.`
        : `MODE: CARD
CARD = a flat printed paper (oval, rounded
rectangle, ticket stub, matchbook, luggage tag, badge). Text is the dominant element. At most one illustration in single-colour halftone or risograph print,
loosely related to the phrase.`;

  const textLine = params.noText
    ? 'NO TEXT, NO LETTERS, NO NUMBERS anywhere on the sticker.'
    : `TEXT, rendered exactly as written, same spelling, punctuation and capitalization, no other words anywhere: ${textVal}`;

  const referenceBlock = params.hasReference
    ? modeVal === 'OBJECT'
      ? '\n\nREFERENCE IMAGE: Base the photographed object directly on the subject/object shown in the attached reference image, preserving its recognizable silhouette, surface character, and details while keeping the glossy photographed object aesthetic.'
      : '\n\nREFERENCE IMAGE: Incorporate the subject, motif, or visual elements from the attached reference image directly into the card’s halftone/risograph illustration and layout.'
    : '';

  const parts: string[] = [
    `Single die-cut png, isolated and centered, no border.

${textLine}

${modeBlock}

SHAPE OVERRIDE: ${shapeVal}${referenceBlock}

STYLE: 2000s print ephemera crossed with ironic gen-z merch. Offset and risograph print feel,
slight ink misregistration, visible halftone dots, subtle matte paper grain. Typography from one of these families (arial, archivo narrow, a stretched out EB
Garamond), sometimes mix two of them, maximum two per sticker; slight blurred texture of text --no text outline, no text shadow--. Palette limited to two or
three flat colours from powder blue, butter yellow, bubblegum pink, tomato red-orange, acid yellow, cream, black, lime green. Strong contrast between text and base.

FINISH: no border. No drop shadow, no reflections, no glossy plastic, no 3D bevel. Cut-out textured paper quality`,
  ];

  parts.push(
    'Output on a completely transparent PNG background (no checkerboard pattern, no table or studio backdrop).',
  );
  if (params.rawPrompt) {
    parts.push(`ADDITIONAL SUBJECT: ${params.rawPrompt}`);
  }
  if (params.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${params.additionalNotes}`);
  }
  if (params.hasReference) {
    parts.push(
      'CRITICAL: Carefully inspect the attached reference image and make sure its recognizable subject, shape, and visual identity clearly carry into the generated sticker.',
    );
  }

  return parts.join('\n\n');
}

function buildFeltPatchPrompt(params: {
  rawPrompt: string;
  stickerSubject: string;
  stickerShape: string;
  additionalNotes: string;
  hasReference: boolean;
}): string {
  const rawSubj = (params.stickerSubject || params.rawPrompt).trim();
  const subjectVal = params.hasReference
    ? rawSubj
      ? `${rawSubj} (directly based on and depicting the subject shown in the attached reference image)`
      : 'the exact subject, character, or object shown in the attached reference image, reinterpreted with a deadpan funny expression or pose'
    : rawSubj || 'a quirky deadpan character';
  const shapeVal = params.stickerShape || "Following the subject's silhouette";

  const parts: string[] = [
    `Single iron-on patch on a transparent background (PNG with alpha channel), isolated, centered, cropped tight to the patch outline.

SUBJECT (with a deadpan funny expression or pose): ${subjectVal} 

SHAPE:  ${shapeVal}

TECHNIQUE: simple minimal handmade felt appliqué patch, loosely layered cut pieces of soft wool felt, slightly uneven cutting, deadpan humor, no stitches.

DESIGN: simple, flat, charming, naive deadpan humor illustration of the subject, reduced to a few clear shapes, thick readable areas of colour. Slightly vintage, like a 1970s to 1990s fun humour patch. Palette of three to five colours from tomato red, grass green, sky blue, navy, sunflower yellow, orange, soft pink, cream, chocolate brown, black, white.

PHOTOGRAPHY: realistic product photo of a real physical patch, straight from above, soft even diffuse light, visible fabric and thread texture, slight natural thickness at the edges, sharp focus.

FINISH: no text, no letters, no numbers, no logos anywhere on the patch. Original design, not resembling any existing character or brand. No drop shadow, no background, nothing else in frame.`,
  ];

  if (params.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${params.additionalNotes}`);
  }
  if (params.hasReference) {
    parts.push(
      'REFERENCE IMAGE: Preserve the recognizable subject, silhouette, features, and character from the attached reference image while translating it into cut wool felt appliqué.',
    );
  }

  return parts.join('\n\n');
}

function buildTextStickerPrompt(params: {
  rawPrompt: string;
  stickerText: string;
  textBgType: string;
  textBgDetail: string;
  stickerShape: string;
  additionalNotes: string;
  hasReference: boolean;
}): string {
  const textVal = (params.stickerText || params.rawPrompt || 'none').toLowerCase();
  const isPhoto = params.textBgType === 'photo';
  const rawBg = params.textBgDetail.trim();
  const detailVal = isPhoto
    ? params.hasReference
      ? rawBg
        ? `${rawBg}, using the attached reference image directly`
        : 'the attached reference image'
      : rawBg || 'everyday snapshot'
    : params.hasReference && !rawBg
      ? 'a soft craft felt colour sampled directly from the dominant tone of the attached reference image'
      : rawBg || 'cream';
  const shapeVal = params.stickerShape || 'Rectangle';

  const backgroundClause = isPhoto
    ? `a photo (${detailVal}). The photo is a bleached scanned bw, high-key, low-contrast print with soft grain, and the lettering is sponged directly on top of it as if painted onto the printed photo.`
    : `a felt colour (${detailVal}), a single sheet of soft craft felt in that colour, visible fibrous texture, slightly irregular cut edges.`;

  const parts: string[] = [
    `Single rectangular sticker on a transparent background (PNG with alpha channel), isolated, centered, cropped tight to the rectangle with clean straight edges.

TEXT, all lowercase, rendered exactly as written, same spelling, punctuation, no other words anywhere: ${textVal}
BACKGROUND: ${backgroundClause}
SHAPE: ${shapeVal}

LETTERING: chunky rounded bold sans-serif in lowercase, each letter stamped one by one by hand with a separate foam letter stamp dabbed in paint. Every letter is placed independently: its own slight rotation of a few degrees in either direction, its own small vertical offset above or below the line, slightly different size, irregular gaps between letters, some letters nearly touching their neighbour and others drifting apart. Pressure varies letter to letter: some are dense and saturated, others pale, patchy and only half-loaded with paint, with mottled stippled texture, small voids and soft fuzzy edges. Dots of the i sit a little off-centre. Lines of text are short, one to three words, loosely left-aligned with each line starting at a slightly different point.

INK COLOUR: one colour chosen to sit on the background with soft but readable contrast, in the spirit of bright orange-tomato red, bright pink, butter-yellow, lime-green, electric blue.

LOOK: flat-bed scanned, straight on, even flat light, no perspective, true colours, slight scanner softness.

FINISH: no watermark, no signature, no handle, no border, no drop shadow, nothing else in frame.`,
  ];

  if (params.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${params.additionalNotes}`);
  }
  if (params.hasReference) {
    parts.push(
      isPhoto
        ? 'REFERENCE IMAGE: Use the attached reference image itself as the scanned, bleached high-key B&W photo background under the painted stamped letters.'
        : 'REFERENCE IMAGE: Draw visual inspiration, felt tone, and paint ink mood from the attached reference image while keeping the rectangular felt background and stamped lettering style.',
    );
  }

  return parts.join('\n\n');
}

const DOT_IMAGE_SHAPE_MAP: Record<string, string> = {
  'asymmetrical star':
    'asymmetrical star (irregular hand-cut five-pointed star: asymmetric, points of uneven length and width, one point noticeably longer and sharper than the others, the whole star slightly tilted)',
  'irregular vertical oval':
    'irregular hand-cut vertical oval (asymmetric, uneven hand-scissored sides of varying curve and width, one end slightly narrower, gently tilted)',
  'irregular horizontal oval':
    'irregular hand-cut horizontal oval (asymmetric, uneven hand-scissored curve of varying height and width, slightly lopsided, gently tilted)',
  'irregular rectangle':
    'irregular hand-cut rectangle (asymmetric, uneven side lengths and widths, slightly skewed non-90-degree corners, gently tilted)',
  'irregular square':
    'irregular hand-cut square (asymmetric, sides of uneven length and slightly off-kilter angles, hand-scissored edges, gently tilted)',
  'irregular circle':
    'irregular hand-cut circle (asymmetric organic round cutout, uneven radius and slightly flattened segments, hand-scissored wobble)',
  'asymmetrical heart':
    'asymmetrical heart (irregular hand-cut heart: asymmetric lobes of uneven size and width, tip noticeably off-centre and sharper, slightly tilted)',
  'irregular polygon':
    'irregular hand-cut organic polygon (asymmetric multi-sided paper cutout with facets of uneven length and width, slightly tilted)',
};

function buildDotImagePrompt(params: {
  rawPrompt: string;
  stickerSubject: string;
  stickerShape: string;
  additionalNotes: string;
  hasReference: boolean;
}): string {
  const shapeKey = params.stickerShape.trim();
  const shapeVal =
    DOT_IMAGE_SHAPE_MAP[shapeKey] ||
    shapeKey ||
    DOT_IMAGE_SHAPE_MAP['asymmetrical star'];
  const rawSubj = (params.stickerSubject || params.rawPrompt).trim();
  const subjectVal = params.hasReference
    ? rawSubj
      ? `${rawSubj} (drawn directly from the attached reference image)`
      : 'an extreme close-up of the subject shown in the attached reference image'
    : rawSubj || 'close-up expressive animal eye';

  const parts: string[] = [
    `Single hand-cut paper png on a transparent background (PNG with alpha channel), isolated, centered.

SHAPE: ${shapeVal} 

IMAGE INSIDE: ${subjectVal}

COMPOSITION: the shape is a window cut out of a larger drawing. The subject is drawn in extreme close-up, larger than the shape, and is cropped by its edges, bleeding out on several sides, never fully contained or centred inside it. Off-centre, tight, intimate framing. Areas of the shape not covered by the subject are filled with solid flat black ink.

TECHNIQUE: black ink stippling (pointillism) by hand with a fine pen on warm off-white cream paper. Tone built only from dot density: dense dots for shadows, sparse dots for highlights, untouched paper for the brightest areas. Deep solid black for eyes, mouths, cavities and darkest shadows. High contrast, realistic anatomy, tattoo flash and xeroxed zine sensibility. No colour, no grey wash, no hatching lines, no outlines around the subject.

CUT: cut by hand with scissors along the subject shape, edges clean but slightly irregular. Paper flat, matte, faint paper texture.

FINISH: no text, no signature, no drop shadow, no background, nothing else in frame.`,
  ];

  if (params.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${params.additionalNotes}`);
  }
  if (params.hasReference) {
    parts.push(
      'REFERENCE IMAGE: Render the exact subject from the attached reference image in tight extreme close-up pointillism ink stippling so it crops and bleeds past the hand-cut shape window.',
    );
  }

  return parts.join('\n\n');
}

function buildTarotPrompt(params: {
  rawPrompt: string;
  stickerSubject: string;
  stickerText: string;
  additionalNotes: string;
  hasReference: boolean;
  noText?: boolean;
}): string {
  const rawSubj = (params.stickerSubject || params.rawPrompt).trim();
  const subjectVal = params.hasReference
    ? rawSubj
      ? `${rawSubj} (incorporating the subject/figure/object from the attached reference image)`
      : 'the subject, character, or object shown in the attached reference image, transformed into a solemn tarot allegory'
    : rawSubj || 'a solitary wise owl perched on a key';
  const titleVal = (params.stickerText || 'THE ORACLE').trim().toUpperCase();
  const titleBlock = params.noText
    ? 'NO TEXT, NO LETTERS, NO NUMBERS anywhere on the card (leave the bottom cartouche blank or omit it completely; pure symbolic illustration only).'
    : `TITLE, rendered exactly as written, in capitals, no other words anywhere on the card: ${titleVal}\nThe only other characters allowed are a small Roman numeral at the top centre.`;

  const parts: string[] = [
    `Single tarot card sticker on a transparent background (PNG with alpha channel), isolated, centered, card seen straight on, cropped tight to the card edges.

SUBJECT: ${subjectVal}
${titleBlock}

INTERPRETATION: turn the subject into a tarot allegory. One central figure or symbolic object, staged frontally and calmly like a stage tableau, with a few symbolic attributes around it and a simple stylised setting (sky, sun, moon, stars, hills, water, clouds, a low wall or throne). Solemn, slightly naive, mysterious, never comic. An original card, not a copy of any existing tarot card.

ILLUSTRATION: early 1900s hand-drawn tarot illustration in the tradition of Art Nouveau-era occult decks, printed by lithography. Bold black ink outlines of even weight, fine engraved hatching and cross-hatching for shading, otherwise flat areas of colour. Limited muted palette: mustard yellow, pale sky blue, brick red, sage green, dusty pink, flesh, warm grey, cream. Colours slightly misregistered, spilling a little past the outlines, softly faded.

CARD LAYOUT: tall vertical card in a 7:12 proportion. A thin black frame line around the illustration, with a narrow cream margin outside it. ${params.noText ? 'Clean purely illustrative layout with zero letters or numerals.' : 'Roman numeral small and centred at the top. Title at the bottom in a plain rectangular cartouche, classic serif capitals, centred.'}

MATERIAL: printed on slightly aged cream card stock, faint paper grain, very subtle wear at the corners, gently rounded corners. Flat, scanned look, even light, no perspective.

FINISH: no drop shadow, no background, no extra symbols or text, nothing else in frame.`,
  ];

  if (params.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${params.additionalNotes}`);
  }
  if (params.hasReference) {
    parts.push(
      'REFERENCE IMAGE: Stage the recognizable subject, pose, or emblem from the attached reference image as the central tarot allegory figure/object.',
    );
  }

  return parts.join('\n\n');
}

async function translateToVintageChinese(
  sourceText: string,
  refImage?: { mimeType: string; data: string } | null,
): Promise<string> {
  const trimmed = sourceText.trim();
  if (!trimmed && !refImage) {
    return '吉祥如意';
  }

  const prompt = trimmed
    ? `Translate "${trimmed}" into Traditional Chinese for a vintage Hong Kong firecracker label. Do not translate literally: adapt it into a short idiomatic phrase of 2 to 6 characters, in the tone of a New Year blessing, an auspicious saying or an old brand name, keeping the original meaning or its spirit. Use only common, real characters. Output only the characters, nothing else.`
    : 'Look at the attached reference image and create a short auspicious Traditional Chinese phrase (2 to 6 characters) suitable for a vintage 1960s Hong Kong firecracker or New Year poster label featuring this subject. Use only common, real Traditional Chinese characters. Output only the characters, nothing else.';

  const contentsPayload =
    !trimmed && refImage
      ? { parts: [{ inlineData: refImage }, { text: prompt }] }
      : prompt;

  const response = await withTransientRetry(() =>
    getGeminiClient().models.generateContent({
      model: HELPER_TEXT_MODEL,
      contents: contentsPayload,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    }),
  );
  const rawOutput = (response.text ?? '').trim();

  // Keep only Traditional Chinese / CJK Unified Ideographs characters (2 to 6 characters max)
  const cjkOnly = rawOutput.replace(/[^\u4E00-\u9FFF\u3400-\u4DBF]/g, '').slice(0, 6);
  if (!cjkOnly) {
    throw new Error('Could not translate phrase into Traditional Chinese characters.');
  }
  return cjkOnly;
}

function buildChineseNewYearPrompt(params: {
  rawPrompt: string;
  stickerSubject: string;
  chineseText: string;
  additionalNotes: string;
  hasReference: boolean;
  noText?: boolean;
}): string {
  const rawSubj = (params.stickerSubject || params.rawPrompt).trim();
  const subjectVal = params.hasReference
    ? rawSubj
      ? `${rawSubj} (using the attached reference image as the collaged photograph)`
      : 'the exact subject shown in the attached reference image, cut out and collaged as a real photograph inside the medallion'
    : rawSubj || 'a lucky golden tangerine';
  const textLine = params.noText
    ? 'NO TEXT, NO LETTERS, NO CHARACTERS anywhere on the print (keep any ribbon banner decorative or omit text completely).'
    : `CHINESE TEXT, copy these exact Traditional Chinese characters stroke by stroke, no other characters, no English, no extra punctuation: “${params.chineseText}”`;

  const parts: string[] = [
    `Single vintage Chinese png on a transparent background (PNG with alpha channel), isolated, centered.

SUBJECT: ${subjectVal}

${textLine}

COMPOSITION: 1950s to 1970s Hong Kong firecracker label and Chinese New Year poster. The subject sits in a central medallion, either a circle or an ornate keyhole-shaped cartouche, framed by a thin band of small white pearls or a gold rim. Behind it, radiating sunburst rays in alternating vermilion red and bubblegum pink. Around the medallion, golden-yellow baroque scrollwork, large peonies, plum blossoms and leaves. ${params.noText ? 'Purely ornamental medallion and florals with no written characters.' : 'The Chinese text sits in a pink or red ribbon banner or rounded cartouche above or below the medallion, in bold traditional brush-style or Song-style characters.'}

SUBJECT TREATMENT: the subject is a real photograph cut out and collaged into the illustrated frame.

PRINT: chromolithograph and cheap offset print. Saturated flat colours: vermilion red, sunflower yellow, bubblegum pink, turquoise, cobalt blue, leaf green, cream. Visible halftone dots in the gradients, colour misregistration, ink spilling past the outlines, no borders.

MATERIAL: thin aged paper, grainy and textured, rectangular. Flat, scanned look, even light, no perspective, no border.

FINISH: no drop shadow, no background, nothing else in frame.`,
  ];

  if (params.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${params.additionalNotes}`);
  }
  if (params.hasReference) {
    parts.push(
      'REFERENCE IMAGE: Place the attached reference image itself as the cut-out collaged photograph inside the central medallion.',
    );
  }

  return parts.join('\n\n');
}

let cachedFinishLineBase64: string | null = null;
async function getFinishLineBase64(): Promise<string> {
  if (cachedFinishLineBase64) return cachedFinishLineBase64;
  const candidates = [
    path.resolve(process.cwd(), 'public/assets/finish-line-flag.png'),
    path.resolve(process.cwd(), 'dist/assets/finish-line-flag.png'),
  ];
  for (const assetPath of candidates) {
    try {
      const buf = await fs.readFile(assetPath);
      cachedFinishLineBase64 = buf.toString('base64');
      return cachedFinishLineBase64;
    } catch {
      // Try next candidate path
    }
  }
  throw new Error('Finish line reference asset not found.');
}

function buildFinishLinePrompt(params: {
  stickerText: string;
  finishLineColors: string[];
  additionalNotes: string;
  hasUserReference: boolean;
  noText?: boolean;
}): string {
  const bannerText = params.stickerText || 'final_FINAL_v2.jpeg';
  const mainColour =
    params.finishLineColors.length > 0
      ? params.finishLineColors.join(', ')
      : 'vermilion red, flame yellow, electric purple';
  const textLine = params.noText
    ? 'NO TEXT, NO WORDS, NO LETTERS anywhere on the flag (keep the waving field pure solid colour with flames and checkered stripes).'
    : `TEXT, rendered exactly as written, same spelling, punctuation, underscores and capitalization, no other words anywhere: "${bannerText}"`;

  const parts: string[] = [
    `Single die-cut vector sticker on a transparent background (PNG with alpha channel), isolated, cropped tight to the sticker outline, wide horizontal format.

${textLine}
MAIN COLOUR: ${mainColour}

DESIGN: a long waving pennant flag attached on the left to a short slanted flagpole with metal end caps and clamps. The flag ripples in gentle waves from left to right. Along its top and bottom edges runs a continuous black-and-white checkered racing stripe that follows the waves without gaps or breaks, all the way to where the flames begin. The right end of the flag dissolves into stylised hot rod flames trailing behind it. The flag's main field is ${mainColour}. The flames are built from two or three tones that harmonise with ${mainColour}, getting lighter towards the tips. The flagpole is a contrasting accent colour.

${params.noText ? 'SURFACE: clean solid flag field with bold minimal cel-shading folds and zero lettering.' : "TYPOGRAPHY: the text runs along the flag in a bold blackletter (gothic) typeface, white fill with a thick dark navy outline, following the flag's wave, large enough to fill most of the flag's height, kept fully inside the flag and clear of the flames."}

STYLE: clean cartoon vector illustration, thick uniform dark navy outlines on every shape, flat colours with only minimal cel-shading in the folds, hot rod, racing and early 2000s skate merch aesthetic, crisp edges.

CUT: thin, even white die-cut border around the whole silhouette, including the pole and every flame tip.

FINISH: no drop shadow, no gradient background, no texture, nothing else in frame.`,
  ];

  if (params.additionalNotes) {
    parts.push(`ADDITIONAL NOTES: ${params.additionalNotes}`);
  }
  if (params.hasUserReference) {
    parts.push(
      'REFERENCE IMAGE: Incorporate the visual motif, emblem/mascot, colour accents, or recognizable graphic element from the attached reference image into this waving racing pennant sticker (e.g. as an integrated emblem/patch on the flag, flagpole finial, or motif alongside the lettering) while preserving the checkered pennant, flames, and die-cut vector look.',
    );
  }

  return parts.join('\n\n');
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface LuckyGeneratedSpec {
  subject: string;
  text: string;
  cardOrObject: 'CARD' | 'OBJECT';
  shape: string;
  textBgType: 'felt_colour' | 'photo';
  textBgDetail: string;
  finishLineColors: string[];
}

interface LuckyVariantPrompt {
  styleId: string;
  styleLabel: string;
  title: string;
  prompt: string;
}

async function generateFeelingLuckyVariantPrompts(params: {
  count: number;
  includeText: boolean;
  rawPrompt: string;
  additionalNotes: string;
  refImage: { mimeType: string; data: string } | null;
}): Promise<LuckyVariantPrompt[]> {
  const hasReference = Boolean(params.refImage);
  const stylePool = params.includeText
    ? (['customizable', 'text', 'tarot', 'chinese_new_year', 'finish_line'] as const)
    : (['felt_patch', 'dot_image', 'customizable', 'tarot', 'chinese_new_year', 'finish_line'] as const);

  const chosenStyles = shuffleArray(stylePool).slice(0, params.count);
  const subjectCategories = shuffleArray([
    'everyday household object or cheap plastic trinket',
    'food, fruit, pastry, condiment, or drink',
    'quirky animal, bird, frog, cat, or insect',
    'small absurd everyday scene or vignette',
    'flowers, weird mushrooms, cactus, or potted plant',
    'nostalgic retro item (cassette, lighter, key, matchbox, disposable camera)',
  ]).slice(0, params.count);

  const dotShapes = Object.keys(DOT_IMAGE_SHAPE_MAP);
  const patchShapes = [
    'Vertical oval',
    'Horizontal oval',
    'Rectangle',
    'Square',
    "Following the subject's silhouette",
    'Circle',
    'Heart',
    'Star',
  ];

  const entropy = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const plannerPrompt = `You are a weird, charming indie sticker zine art director (entropy seed: ${entropy}).
Generate ${params.count} completely distinct, playful, surprising sticker concepts for these exact style slots:
${chosenStyles
  .map(
    (style, idx) =>
      hasReference
        ? `Slot ${idx + 1}: style="${style}" (adapt the attached reference image into this style)`
        : `Slot ${idx + 1}: style="${style}", subject category="${subjectCategories[idx]}"`,
  )
  .join('\n')}
${params.rawPrompt ? `Optional user hint: "${params.rawPrompt}"` : ''}
${params.additionalNotes ? `Optional notes: "${params.additionalNotes}"` : ''}

Rules:
- ${
    hasReference
      ? 'REFERENCE IMAGE ATTACHED: Look closely at the attached reference image. Every slot MUST adapt, depict, and preserve the recognizable subject, object, character, or scene shown in the attached reference image, framed specifically for that slot’s sticker style (do NOT invent an unrelated subject).'
      : 'Each slot MUST have a completely different concrete visual "subject" drawn strictly from its assigned subject category (never repeat themes between slots).'
  }
- ${
    params.includeText
      ? `Each slot MUST include a short original "text" in a naive deadpan fun voice (quirky, lowercase/mixed-case/chaotic punctuation, dry polite absurdity), matching the exact spirit of examples like:
"I need your wifi pw", "Are u ok?", "will you buy me some ice-cream?", "Thinking here…", "If you read this say hi", "hahahahahaha no.", "wake me up before the meeting", "i only drink coffee and tears", "You are SO cool!!!!!!!!", "be gentle to me, please".
Invent fresh, original phrases in this exact tone—do NOT reuse those exact examples.`
      : 'Set "text" to an empty string "" for every slot.'
  }
- For slot "cardOrObject": pick "CARD" or "OBJECT" randomly.
- For slot "shape":
  - If style is "dot_image", pick ONE exact key from: ${dotShapes.join(', ')}.
  - If style is "felt_patch" or "text", pick ONE exact key from: ${patchShapes.join(', ')}.
  - If style is "customizable", invent a fun die-cut shape or object name (e.g. "sugar packet", "plastic bread clip", "luggage tag", "lemon", "ticket stub", "matchbox").
  - Otherwise set "shape" to "".
- For slot "textBgType": ${hasReference ? 'choose "photo" or "felt_colour" that best showcases the attached reference image.' : 'choose "felt_colour" or "photo".'}
- For slot "textBgDetail": if "felt_colour", give a vivid felt colour name (e.g. "butter yellow", "acid lime", "dusty pink", "cobalt blue"); if "photo", ${hasReference ? 'describe the attached reference image as a short B&W snapshot description' : 'give a short evocative everyday B&W photo scene (e.g. "two pigeons sharing a fry", "empty laundromat at night", "messy kitchen sink")'}.
- For slot "finishLineColors": pick 2 or 3 distinct vibrant colours (e.g. ["cobalt blue", "acid lime", "cream white"]).`;

  const plannerContents = params.refImage
    ? { parts: [{ inlineData: params.refImage }, { text: plannerPrompt }] }
    : plannerPrompt;

  const response = await withTransientRetry(() =>
    getGeminiClient().models.generateContent({
      model: HELPER_TEXT_MODEL,
      contents: plannerContents,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              text: { type: Type.STRING },
              cardOrObject: { type: Type.STRING },
              shape: { type: Type.STRING },
              textBgType: { type: Type.STRING },
              textBgDetail: { type: Type.STRING },
              finishLineColors: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'subject',
              'text',
              'cardOrObject',
              'shape',
              'textBgType',
              'textBgDetail',
              'finishLineColors',
            ],
          },
        },
      },
    }),
  );
  const rawJson = (response.text ?? '[]').trim();

  let parsedSpecs: LuckyGeneratedSpec[] = [];
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      parsedSpecs = parsed;
    }
  } catch {
    const match = rawJson.match(/\[[\s\S]*\]/);
    if (match) {
      parsedSpecs = JSON.parse(match[0]);
    }
  }

  if (!Array.isArray(parsedSpecs) || parsedSpecs.length === 0) {
    throw new Error('Could not randomize sticker ideas. Please try again.');
  }

  const results: LuckyVariantPrompt[] = [];
  for (let i = 0; i < chosenStyles.length; i++) {
    const styleId = chosenStyles[i];
    const spec = parsedSpecs[i] ?? parsedSpecs[0];
    const styleLabel = STUDIO_STYLE_PROMPTS[styleId]?.label ?? styleId.replace(/_/g, ' ');
    const subject = (spec?.subject || 'sleepy pigeon').trim();
    const text = params.includeText ? (spec?.text || 'Are u ok?').trim() : '';
    const noText = !params.includeText;

    let prompt: string;
    if (styleId === 'customizable') {
      const mode = spec?.cardOrObject === 'OBJECT' ? 'OBJECT' : 'CARD';
      const shape =
        (spec?.shape || '').trim() || (mode === 'OBJECT' ? subject : 'rounded ticket stub');
      prompt = buildFullyCustomizablePrompt({
        rawPrompt: subject,
        stickerText: text,
        cardOrObject: mode,
        stickerShape: shape,
        additionalNotes: params.additionalNotes,
        hasReference,
        noText,
      });
    } else if (styleId === 'felt_patch') {
      const shape = patchShapes.includes(spec?.shape)
        ? spec.shape
        : patchShapes[Math.floor(Math.random() * patchShapes.length)];
      prompt = buildFeltPatchPrompt({
        rawPrompt: '',
        stickerSubject: subject,
        stickerShape: shape,
        additionalNotes: params.additionalNotes,
        hasReference,
      });
    } else if (styleId === 'text') {
      const bgType = spec?.textBgType === 'photo' ? 'photo' : 'felt_colour';
      const bgDetail =
        (spec?.textBgDetail || '').trim() ||
        (bgType === 'photo' ? subject : 'butter yellow');
      const shape = patchShapes.includes(spec?.shape)
        ? spec.shape
        : 'Rectangle';
      prompt = buildTextStickerPrompt({
        rawPrompt: '',
        stickerText: text,
        textBgType: bgType,
        textBgDetail: bgDetail,
        stickerShape: shape,
        additionalNotes: params.additionalNotes,
        hasReference,
      });
    } else if (styleId === 'dot_image') {
      const shape = dotShapes.includes(spec?.shape)
        ? spec.shape
        : dotShapes[Math.floor(Math.random() * dotShapes.length)];
      prompt = buildDotImagePrompt({
        rawPrompt: '',
        stickerSubject: subject,
        stickerShape: shape,
        additionalNotes: params.additionalNotes,
        hasReference,
      });
    } else if (styleId === 'tarot') {
      prompt = buildTarotPrompt({
        rawPrompt: '',
        stickerSubject: subject,
        stickerText: text,
        additionalNotes: params.additionalNotes,
        hasReference,
        noText,
      });
    } else if (styleId === 'chinese_new_year') {
      const chineseText = params.includeText
        ? await translateToVintageChinese(text || subject, params.refImage)
        : '';
      prompt = buildChineseNewYearPrompt({
        rawPrompt: '',
        stickerSubject: subject,
        chineseText,
        additionalNotes: params.additionalNotes,
        hasReference,
        noText,
      });
    } else {
      const colors = Array.isArray(spec?.finishLineColors)
        ? spec.finishLineColors.filter((c) => typeof c === 'string' && c.trim()).slice(0, 3)
        : ['vermilion red', 'flame yellow', 'electric purple'];
      prompt = buildFinishLinePrompt({
        stickerText: text,
        finishLineColors: colors,
        additionalNotes: params.additionalNotes,
        hasUserReference: hasReference,
        noText,
      });
    }

    const labelSummary = (text || subject).slice(0, 34);
    results.push({
      styleId,
      styleLabel,
      title: `${styleLabel} · ${labelSummary}`.slice(0, 48),
      prompt,
    });
  }

  return results;
}

function buildDeriveTitle(
  rawPrompt: string,
  stickerText: string,
  stickerShape: string,
  additionalNotes: string,
  studioStyle: string,
  cardOrObject?: string,
  stickerSubject?: string,
  textBgDetail?: string,
): string {
  const candidate =
    rawPrompt ||
    stickerSubject ||
    stickerText ||
    textBgDetail ||
    additionalNotes ||
    stickerShape ||
    cardOrObject ||
    (studioStyle && studioStyle !== 'customizable' ? studioStyle.replace(/_/g, ' ') : '') ||
    'Sticker';
  return candidate.replace(/\s+/g, ' ').trim().slice(0, 48);
}

async function discoverApiModels(): Promise<{
  models: StudioModelDescriptor[];
  totalApiModelsCount: number;
}> {
  const ai = getGeminiClient();
  const discoveredMap = new Map<string, StudioModelDescriptor>();
  let totalApiModelsCount = 0;

  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    totalApiModelsCount += 1;
    const rawName = (m.name || '').replace(/^models\//, '').trim();
    if (!rawName || !ALLOWED_MODELS.has(rawName)) continue;

    if (!discoveredMap.has(rawName)) {
      discoveredMap.set(
        rawName,
        getModelCapabilities(
          rawName,
          m.displayName || rawName,
          m.description || undefined,
        ),
      );
    }
  }

  if (!discoveredMap.has(DEFAULT_MODEL)) {
    try {
      const primaryModel = await ai.models.get({ model: DEFAULT_MODEL });
      const primaryId = (primaryModel.name || DEFAULT_MODEL).replace(/^models\//, '').trim();
      if (ALLOWED_MODELS.has(primaryId)) {
        discoveredMap.set(
          primaryId,
          getModelCapabilities(
            primaryId,
            primaryModel.displayName || primaryId,
            primaryModel.description || undefined,
          ),
        );
      }
    } catch {
      // Include default primary descriptor when API connectivity succeeded
      discoveredMap.set(DEFAULT_MODEL, getModelCapabilities(DEFAULT_MODEL));
    }
  }

  if (discoveredMap.size === 0) {
    discoveredMap.set(DEFAULT_MODEL, getModelCapabilities(DEFAULT_MODEL));
    discoveredMap.set(HELPER_TEXT_MODEL, getModelCapabilities(HELPER_TEXT_MODEL));
  }

  const models = Array.from(discoveredMap.values()).sort((a, b) => {
    const scoreDiff = modelPriorityScore(a.id) - modelPriorityScore(b.id);
    return scoreDiff !== 0 ? scoreDiff : a.id.localeCompare(b.id);
  });

  return { models, totalApiModelsCount };
}

app.all('/api/studio/connection', connectionRateLimiter, async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const { models, totalApiModelsCount } = await discoverApiModels();
    res.json({
      connected: true,
      checkedAt: Date.now(),
      models,
      totalApiModelsCount,
    });
  } catch (err: unknown) {
    const rawMessage = redactApiKey(err, getGeminiApiKey());
    let friendlyError = 'Could not connect to the Gemini API.';
    if (/not configured/i.test(rawMessage)) {
      friendlyError = 'GEMINI_API_KEY is not configured on the server.';
    } else if (/API_KEY|PERMISSION_DENIED|401|403/i.test(rawMessage)) {
      friendlyError = 'The configured Gemini API key was rejected or lacks permissions.';
    } else if (/503|UNAVAILABLE|fetch failed|ECONN/i.test(rawMessage)) {
      friendlyError = 'Could not reach the Gemini service. Please try again.';
    }
    res.json({
      connected: false,
      checkedAt: Date.now(),
      error: friendlyError,
      models: [],
      totalApiModelsCount: 0,
    });
  }
});

app.post('/api/generate-sticker', generateRateLimiter, async (req, res) => {
  try {
    const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const rawStudioStyle =
      typeof req.body?.studioStyle === 'string' ? req.body.studioStyle.trim() : '';
    const stickerText =
      typeof req.body?.stickerText === 'string' ? req.body.stickerText.trim() : '';
    const cardOrObject =
      typeof req.body?.cardOrObject === 'string' ? req.body.cardOrObject.trim() : '';
    const stickerSubject =
      typeof req.body?.stickerSubject === 'string' ? req.body.stickerSubject.trim() : '';
    const textBgType =
      typeof req.body?.textBgType === 'string' && req.body.textBgType.trim() === 'photo'
        ? 'photo'
        : 'felt_colour';
    const textBgDetail =
      typeof req.body?.textBgDetail === 'string' ? req.body.textBgDetail.trim() : '';
    const stickerShape =
      typeof req.body?.stickerShape === 'string' ? req.body.stickerShape.trim() : '';
    const additionalNotes =
      typeof req.body?.additionalNotes === 'string' ? req.body.additionalNotes.trim() : '';
    const finishLineColors: string[] = Array.isArray(req.body?.finishLineColors)
      ? req.body.finishLineColors
          .filter((c: unknown): c is string => typeof c === 'string' && c.trim().length > 0)
          .map((c: string) => c.trim().slice(0, 40))
          .slice(0, 3)
      : [];

    const rawPreviewCount = Number(req.body?.previewCount);
    const requestedPreviewCount = rawPreviewCount === 2 ? 2 : 1;

    const rawModel = typeof req.body?.model === 'string' ? req.body.model.trim() : '';
    const cleanedModel = rawModel.replace(/^models\//, '');
    if (cleanedModel && !ALLOWED_MODELS.has(cleanedModel)) {
      res.status(400).json({ error: 'Selected model is invalid or unsupported.' });
      return;
    }

    const selectedModel = resolveAllowedModel(cleanedModel, ALLOWED_MODELS, DEFAULT_MODEL);
    const capabilities = getModelCapabilities(selectedModel);

    const rawAspectRatio =
      typeof req.body?.aspectRatio === 'string' ? req.body.aspectRatio.trim() : '';
    const selectedAspectRatio: StickerAspectRatio =
      capabilities.supportedAspectRatios.includes(rawAspectRatio as StickerAspectRatio)
        ? (rawAspectRatio as StickerAspectRatio)
        : '1:1';

    const rawThinking =
      typeof req.body?.thinkingLevel === 'string'
        ? (req.body.thinkingLevel.toUpperCase() as StickerThinkingStr)
        : capabilities.defaultThinkingLevel;
    const clampedThinkingStr: StickerThinkingStr =
      capabilities.supportedThinkingLevels.includes(rawThinking)
        ? rawThinking
        : capabilities.defaultThinkingLevel;
    const selectedThinkingLevel = mapThinkingLevel(clampedThinkingStr);

    const rawQuality = typeof req.body?.quality === 'string' ? req.body.quality.toUpperCase() : '';
    const defaultQuality: StickerQuality = capabilities.defaultResolution ?? '1K';
    const selectedQuality: StickerQuality =
      rawQuality === '1K' || rawQuality === '2K' || rawQuality === '4K'
        ? rawQuality
        : defaultQuality;

    const rawTools: unknown[] = Array.isArray(req.body?.tools) ? req.body.tools : [];
    const requestedTools: StickerToolId[] = rawTools
      .filter((t): t is StickerToolId => typeof t === 'string')
      .filter((t) => capabilities.supportedTools.includes(t));

    // Per SDK rules: googleMaps cannot be combined with googleSearch or urlContext
    const hasMaps = requestedTools.includes('googleMaps');
    const activeTools: StickerToolId[] = hasMaps
      ? requestedTools.filter((t) => t !== 'googleSearch' && t !== 'urlContext')
      : requestedTools;

    const rawStyleMode = req.body?.styleMode;
    const styleMode: 'default' | 'bold' | 'lithography' =
      rawStyleMode === 'lithography'
        ? 'lithography'
        : rawStyleMode === 'bold' || Boolean(req.body?.boldMode)
          ? 'bold'
          : 'default';
    const refInput = req.body?.referenceImage as IncomingReferenceImage | null | undefined;

    let validatedRef: { mimeType: string; data: string } | null = null;
    if (refInput && typeof refInput === 'object') {
      const rawMime = typeof refInput.mimeType === 'string' ? refInput.mimeType.trim().toLowerCase() : '';
      const rawData = typeof refInput.data === 'string' ? refInput.data.trim() : '';
      if (rawData) {
        const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
        if (!/^image\/(png|jpeg|webp|gif)$/.test(normalizedMime)) {
          res.status(400).json({ error: 'Reference image must be PNG, JPEG, WebP, or GIF.' });
          return;
        }
        if (rawData.length > 7_500_000) {
          res.status(400).json({ error: 'Reference image is too large.' });
          return;
        }
        validatedRef = { mimeType: normalizedMime, data: rawData };
      }
    }

    const activePreset = rawStudioStyle ? STUDIO_STYLE_PROMPTS[rawStudioStyle] : undefined;
    const isCustomizablePreset = rawStudioStyle === 'customizable';
    const isFeltPatchPreset = rawStudioStyle === 'felt_patch';
    const isTextPreset = rawStudioStyle === 'text';
    const isDotImagePreset = rawStudioStyle === 'dot_image';
    const isTarotPreset = rawStudioStyle === 'tarot';
    const isChineseNewYearPreset = rawStudioStyle === 'chinese_new_year';
    const isFinishLinePreset = rawStudioStyle === 'finish_line';
    const isFeelingLuckyPreset = rawStudioStyle === 'feeling_lucky';
    const luckyIncludeText = req.body?.luckyIncludeText !== false;
    const hasPresetShortcut = Boolean(activePreset && !isCustomizablePreset && !isTextPreset);
    const hasStudioFields = isCustomizablePreset
      ? Boolean(stickerText || stickerShape || additionalNotes)
      : isTextPreset
        ? Boolean(stickerText || textBgDetail || additionalNotes)
        : Boolean(
            stickerText ||
              cardOrObject ||
              stickerSubject ||
              stickerShape ||
              finishLineColors.length > 0 ||
              additionalNotes,
          );

    if (!rawPrompt && !hasStudioFields && !validatedRef && !hasPresetShortcut) {
      res.status(400).json({ error: 'Please enter a prompt, pick a style, or upload a reference image.' });
      return;
    }
    if (isTextPreset && !textBgDetail && !validatedRef) {
      res.status(400).json({
        error:
          textBgType === 'photo'
            ? 'Please describe what is visible in the photo.'
            : 'Please specify which felt colour to use.',
      });
      return;
    }
    if (
      rawPrompt.length > 300 ||
      stickerText.length > 160 ||
      cardOrObject.length > 120 ||
      stickerSubject.length > 200 ||
      textBgDetail.length > 200 ||
      stickerShape.length > 320 ||
      additionalNotes.length > 400
    ) {
      res.status(400).json({ error: 'Prompt fields exceed maximum length.' });
      return;
    }

    const translatedChineseText = isChineseNewYearPreset
      ? await translateToVintageChinese(stickerText || stickerSubject || rawPrompt, validatedRef)
      : '';

    const finishLineBase64 = isFinishLinePreset ? await getFinishLineBase64() : null;
    const finishLineExactDataUrl = finishLineBase64
      ? `data:image/png;base64,${finishLineBase64}`
      : null;
    const includeExactFinishLineAsset = Boolean(
      isFinishLinePreset && finishLineExactDataUrl && !validatedRef,
    );

    if (includeExactFinishLineAsset && requestedPreviewCount === 1) {
      const derivedTitle = buildDeriveTitle(
        rawPrompt,
        stickerText || 'final_FINAL_v2.jpeg',
        '',
        additionalNotes,
        rawStudioStyle,
      );
      res.json({
        title: derivedTitle,
        imageDataUrl: finishLineExactDataUrl,
        model: selectedModel,
        groundingSources: [],
        variants: [
          {
            title: derivedTitle,
            imageDataUrl: finishLineExactDataUrl,
            groundingSources: [],
          },
        ],
      });
      return;
    }

    const luckyVariantPrompts = isFeelingLuckyPreset
      ? await generateFeelingLuckyVariantPrompts({
          count: requestedPreviewCount,
          includeText: luckyIncludeText,
          rawPrompt,
          additionalNotes,
          refImage: validatedRef,
        })
      : null;

    const ai = getGeminiClient();

    if (capabilities.mode === 'image') {
      let imageTextPrompt = '';
      if (isCustomizablePreset) {
        imageTextPrompt = buildFullyCustomizablePrompt({
          rawPrompt,
          stickerText,
          cardOrObject,
          stickerShape,
          additionalNotes,
          hasReference: Boolean(validatedRef),
        });
      } else if (isFeltPatchPreset) {
        imageTextPrompt = buildFeltPatchPrompt({
          rawPrompt,
          stickerSubject,
          stickerShape,
          additionalNotes,
          hasReference: Boolean(validatedRef),
        });
      } else if (isTextPreset) {
        imageTextPrompt = buildTextStickerPrompt({
          rawPrompt,
          stickerText,
          textBgType,
          textBgDetail,
          stickerShape,
          additionalNotes,
          hasReference: Boolean(validatedRef),
        });
      } else if (isDotImagePreset) {
        imageTextPrompt = buildDotImagePrompt({
          rawPrompt,
          stickerSubject,
          stickerShape,
          additionalNotes,
          hasReference: Boolean(validatedRef),
        });
      } else if (isTarotPreset) {
        imageTextPrompt = buildTarotPrompt({
          rawPrompt,
          stickerSubject,
          stickerText,
          additionalNotes,
          hasReference: Boolean(validatedRef),
        });
      } else if (isChineseNewYearPreset) {
        imageTextPrompt = buildChineseNewYearPrompt({
          rawPrompt,
          stickerSubject,
          chineseText: translatedChineseText,
          additionalNotes,
          hasReference: Boolean(validatedRef),
        });
      } else if (isFinishLinePreset) {
        imageTextPrompt = buildFinishLinePrompt({
          stickerText,
          finishLineColors,
          additionalNotes,
          hasUserReference: Boolean(validatedRef),
        });
      } else if (!isFeelingLuckyPreset) {
        const promptParts: string[] = [
          'Generate a crisp, high-detail die-cut vinyl sticker illustration on a completely transparent PNG background (no checkerboard pattern, no table/studio backdrop, isolated single sticker with a clean die-cut white vinyl border).',
        ];
        if (activePreset) {
          promptParts.push(activePreset.direction);
        }
        if (rawPrompt) {
          promptParts.push(`Main subject: "${rawPrompt}".`);
        }
        if (stickerSubject) {
          promptParts.push(`Subject / motif: "${stickerSubject}".`);
        }
        if (stickerText) {
          promptParts.push(
            `Include the exact stylized text "${stickerText}" prominently and legibly inside the sticker artwork.`,
          );
        }
        if (stickerShape) {
          promptParts.push(
            `Outer sticker shape / contour: ${stickerShape}.`,
          );
        }
        if (additionalNotes) {
          promptParts.push(`Additional visual details & notes: ${additionalNotes}.`);
        }
        if (validatedRef) {
          promptParts.push(
            'Use the attached reference image as visual inspiration for subject, composition, or motif.',
          );
        }
        promptParts.push(
          `Center the entire sticker cleanly inside the ${selectedAspectRatio} frame with zero clipped edges.`,
        );
        imageTextPrompt = promptParts.join('\n');
      }

      const buildImageContentsForPrompt = (promptStr: string) => {
        const imageParts: Array<Record<string, unknown>> = [];
        if (validatedRef) {
          imageParts.push({
            inlineData: {
              mimeType: validatedRef.mimeType,
              data: validatedRef.data,
            },
          });
        }
        imageParts.push({ text: promptStr });
        return { parts: imageParts };
      };

      const imageConfig: { aspectRatio: string; imageSize?: string } = {
        aspectRatio: selectedAspectRatio,
      };
      if (capabilities.supportsResolution) {
        imageConfig.imageSize = selectedQuality;
      }

      const wantsWebSearch = activeTools.includes('googleSearch');
      const wantsImageSearch = activeTools.includes('imageSearch');
      const imageModelTools: Array<Record<string, unknown>> = [];
      if (wantsWebSearch || wantsImageSearch) {
        if (selectedModel.includes('nano-banana-2.1') || selectedModel === 'gemini-nano-banana-3') {
          imageModelTools.push({
            googleSearch: {
              searchTypes: {
                ...(wantsWebSearch ? { webSearch: {} } : {}),
                ...(wantsImageSearch ? { imageSearch: {} } : {}),
              },
            },
          });
        } else {
          imageModelTools.push({ googleSearch: {} });
        }
      }

      const runImageRequest = async (
        client: GoogleGenAI,
        contentsPayload: Record<string, unknown>,
        includeThinking: boolean,
        includeImageSize: boolean,
        includeTools: boolean,
      ) => {
        const configPayload: Record<string, unknown> = {
          imageConfig: includeImageSize ? imageConfig : { aspectRatio: selectedAspectRatio },
        };
        if (includeThinking && capabilities.supportsThinking) {
          configPayload.thinkingConfig = { thinkingLevel: selectedThinkingLevel };
        }
        if (includeTools && imageModelTools.length > 0) {
          configPayload.tools = imageModelTools;
        }
        return client.models.generateContent({
          model: selectedModel,
          contents: contentsPayload,
          config: configPayload,
        });
      };

      const imageClient = ai;

      const generateSingleImageVariant = async (variantIdx: number): Promise<{
        imageDataUrl: string;
        groundingSources: GroundingSource[];
      }> => {
        const promptForVariant =
          luckyVariantPrompts?.[variantIdx]?.prompt ?? imageTextPrompt;
        const contentsPayload = buildImageContentsForPrompt(promptForVariant);

        let imageResponse;
        try {
          imageResponse = await withTransientRetry(() =>
            runImageRequest(
              imageClient,
              contentsPayload,
              capabilities.supportsThinking,
              Boolean(imageConfig.imageSize),
              imageModelTools.length > 0,
            ),
          );
        } catch (firstErr: unknown) {
          const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
          if (/thinking|imageSize|image_size|tools|searchTypes/i.test(msg)) {
            imageResponse = await withTransientRetry(() =>
              runImageRequest(
                imageClient,
                contentsPayload,
                capabilities.supportsThinking && !/thinking/i.test(msg),
                !/imageSize|image_size/i.test(msg) && Boolean(imageConfig.imageSize),
                !/tools|searchTypes/i.test(msg) && imageModelTools.length > 0,
              ),
            );
          } else {
            throw firstErr;
          }
        }

        let foundImageDataUrl: string | null = null;
        for (const part of imageResponse.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType ?? 'image/png';
            foundImageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
            break;
          }
        }

        if (!foundImageDataUrl) {
          throw new Error(
            `Model "${formatModelDisplayName(selectedModel)}" did not return an image. Check model availability or try another prompt.`,
          );
        }

        return {
          imageDataUrl: foundImageDataUrl,
          groundingSources: extractGroundingSources(imageResponse),
        };
      };

      const numGenerated = includeExactFinishLineAsset ? 1 : requestedPreviewCount;
      const settled = await Promise.allSettled(
        Array.from({ length: numGenerated }, (_, idx) => generateSingleImageVariant(idx)),
      );

      const variants: Array<{
        title: string;
        imageDataUrl: string;
        groundingSources: GroundingSource[];
      }> = [];
      let firstError: unknown = null;

      const derivedTitle = buildDeriveTitle(
        rawPrompt,
        stickerText || (isFinishLinePreset ? 'final_FINAL_v2.jpeg' : ''),
        stickerShape,
        additionalNotes,
        rawStudioStyle,
        cardOrObject,
        stickerSubject,
        textBgDetail,
      );

      if (includeExactFinishLineAsset && finishLineExactDataUrl) {
        variants.push({
          title: 'final_FINAL_v2.jpeg',
          imageDataUrl: finishLineExactDataUrl,
          groundingSources: [],
        });
      }

      for (let i = 0; i < settled.length; i++) {
        const result = settled[i];
        if (result.status === 'fulfilled') {
          variants.push({
            title: luckyVariantPrompts?.[i]?.title ?? derivedTitle,
            imageDataUrl: result.value.imageDataUrl,
            groundingSources: result.value.groundingSources,
          });
        } else if (!firstError) {
          firstError = result.reason;
        }
      }

      if (variants.length === 0) {
        if (firstError instanceof Error && /did not return an image/i.test(firstError.message)) {
          res.status(safeErrorStatus(502)).json({ error: firstError.message });
          return;
        }
        throw firstError ?? new Error('Sticker generation failed.');
      }

      res.json({
        title: variants[0].title,
        imageDataUrl: variants[0].imageDataUrl,
        model: selectedModel,
        groundingSources: variants[0].groundingSources,
        variants,
      });
      return;
    }

    // Vector SVG generation via selected Gemini text/reasoning model
    const svgFrame = getSvgFrameForAspectRatio(selectedAspectRatio);
    let textPrompt: string;
    if (isCustomizablePreset) {
      textPrompt = `${buildFullyCustomizablePrompt({
        rawPrompt,
        stickerText,
        cardOrObject,
        stickerShape,
        additionalNotes,
        hasReference: Boolean(validatedRef),
      })}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.`;
    } else if (isFeltPatchPreset) {
      textPrompt = `${buildFeltPatchPrompt({
        rawPrompt,
        stickerSubject,
        stickerShape,
        additionalNotes,
        hasReference: Boolean(validatedRef),
      })}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.`;
    } else if (isTextPreset) {
      textPrompt = `${buildTextStickerPrompt({
        rawPrompt,
        stickerText,
        textBgType,
        textBgDetail,
        stickerShape,
        additionalNotes,
        hasReference: Boolean(validatedRef),
      })}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.`;
    } else if (isDotImagePreset) {
      textPrompt = `${buildDotImagePrompt({
        rawPrompt,
        stickerSubject,
        stickerShape,
        additionalNotes,
        hasReference: Boolean(validatedRef),
      })}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.`;
    } else if (isTarotPreset) {
      textPrompt = `${buildTarotPrompt({
        rawPrompt,
        stickerSubject,
        stickerText,
        additionalNotes,
        hasReference: Boolean(validatedRef),
      })}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.`;
    } else if (isChineseNewYearPreset) {
      textPrompt = `${buildChineseNewYearPrompt({
        rawPrompt,
        stickerSubject,
        chineseText: translatedChineseText,
        additionalNotes,
        hasReference: Boolean(validatedRef),
      })}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.`;
    } else if (isFinishLinePreset) {
      textPrompt = `${buildFinishLinePrompt({
        stickerText,
        finishLineColors,
        additionalNotes,
        hasUserReference: Boolean(validatedRef),
      })}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.`;
    } else if (isFeelingLuckyPreset) {
      textPrompt = '';
    } else if (rawStudioStyle || hasStudioFields) {
      const lines: string[] = [];
      if (activePreset) {
        lines.push(activePreset.direction);
      }
      if (rawPrompt) {
        lines.push(`Main subject: "${rawPrompt}".`);
      }
      if (stickerSubject) {
        lines.push(`Subject / motif: "${stickerSubject}".`);
      }
      if (stickerText) {
        lines.push(
          `Text to display clearly inside the sticker: "${stickerText}". Render this text prominently using bold, stylized <text> (with safe SVG system fonts like sans-serif, Georgia, or monospace and bold stroke/fill contrast) or expressive SVG lettering.`,
        );
      }
      if (stickerShape) {
        lines.push(
          `Desired sticker silhouette / shape: "${stickerShape}". Compose the sticker artwork so its outer contour matches this shape cleanly.`,
        );
      }
      if (additionalNotes) {
        lines.push(`Additional visual & aesthetic notes: "${additionalNotes}".`);
      }
      if (validatedRef) {
        lines.push(
          'Use the attached reference image as direct visual inspiration for subject, composition, or motif.',
        );
      }
      lines.push(
        `Center the complete sticker cleanly inside a ${svgFrame.width}x${svgFrame.height} viewBox (safe zone ${svgFrame.safeBox}) with transparent outer background (the white die-cut vinyl border is added afterwards).`,
      );
      textPrompt = lines.join('\n');
    } else if (styleMode === 'lithography') {
      const subjectLine = rawPrompt
        ? `Subject / scene prompt: "${rawPrompt}".`
        : 'Subject / scene: translate the uploaded reference image or sketch into this Japandi electric-blue lithography sticker.';
      const refLine = validatedRef
        ? 'Use the attached reference image or sketch directly—simplify its forms into hand-crafted Japandi electric-blue lithography ink over white inside an oval frame.'
        : 'Create an original Japandi simplified lithography composition matching the prompt.';
      textPrompt = `${subjectLine}\n${refLine}\n\n${LITHOGRAPHY_STYLE_PROMPT}`;
    } else if (styleMode === 'bold') {
      const subjectLine = rawPrompt
        ? `Subject / scene prompt: "${rawPrompt}".`
        : 'Subject / scene: reinterpret the uploaded reference image directly.';
      const refLine = validatedRef
        ? 'Use the attached reference image as visual inspiration—simplify and reinterpret its composition, forms, or sketch into this bold pastel rectangular stamp scene.'
        : 'Create an original simplified composition matching the prompt.';
      textPrompt = `${subjectLine}\n${refLine}\n\n${BOLD_STYLE_PROMPT}`;
    } else if (validatedRef) {
      textPrompt = rawPrompt
        ? `Create a cute, vibrant die-cut sticker illustration inspired by the attached reference image and this prompt: "${rawPrompt}". Make it expressive, colorful, layered with shading and highlights, and cleanly centered inside the ${svgFrame.width}x${svgFrame.height} viewBox safe area (${svgFrame.safeBox}).`
        : `Turn the attached reference image or sketch into a cute, vibrant die-cut vinyl sticker illustration. Make it expressive, colorful, layered with shading and highlights, and cleanly centered inside the ${svgFrame.width}x${svgFrame.height} viewBox safe area (${svgFrame.safeBox}).`;
    } else {
      textPrompt = `Create a cute, vibrant die-cut sticker illustration for: "${rawPrompt}". Make it expressive, colorful, layered with shading and highlights, and cleanly centered inside the ${svgFrame.width}x${svgFrame.height} viewBox safe area (${svgFrame.safeBox}).`;
    }

    const svgTools: Array<Record<string, unknown>> = [];
    for (const tool of activeTools) {
      if (tool === 'googleSearch') svgTools.push({ googleSearch: {} });
      if (tool === 'urlContext') svgTools.push({ urlContext: {} });
      if (tool === 'googleMaps') svgTools.push({ googleMaps: {} });
      if (tool === 'codeExecution') svgTools.push({ codeExecution: {} });
    }

    const needsPlainJsonPrompt = svgTools.length > 0;
    if (needsPlainJsonPrompt) {
      textPrompt += `\n\nAfter gathering any needed tool information, respond ONLY with valid JSON containing exactly two string keys: {"title":"Short 2-4 word label","svgBody":"Valid SVG inner elements for viewBox 0 0 ${svgFrame.width} ${svgFrame.height}"}.`;
    }

    const buildSvgContents = (variantIndex: number) => {
      const luckyPrompt = luckyVariantPrompts?.[variantIndex]?.prompt;
      const basePrompt = luckyPrompt
        ? `${luckyPrompt}\n\nCompose inside a ${svgFrame.width}x${svgFrame.height} SVG viewBox with no white vinyl border.${
            needsPlainJsonPrompt
              ? `\n\nAfter gathering any needed tool information, respond ONLY with valid JSON containing exactly two string keys: {"title":"Short 2-4 word label","svgBody":"Valid SVG inner elements for viewBox 0 0 ${svgFrame.width} ${svgFrame.height}"}.`
              : ''
          }`
        : textPrompt;
      const variantSuffix =
        !luckyPrompt && variantIndex > 0
          ? '\n\nCreative variation B: create a distinct alternative composition, pose, color balance, or typography arrangement while following every design rule.'
          : '';
      const promptWithVariant = `${basePrompt}${variantSuffix}`;
      const svgParts: Array<Record<string, unknown>> = [];
      if (validatedRef) {
        svgParts.push({
          inlineData: {
            mimeType: validatedRef.mimeType,
            data: validatedRef.data,
          },
        });
      }
      if (svgParts.length > 0) {
        svgParts.push({ text: promptWithVariant });
        return { parts: svgParts };
      }
      return promptWithVariant;
    };

    const systemInstruction =
      styleMode === 'lithography'
        ? LITHOGRAPHY_SYSTEM_INSTRUCTION
        : styleMode === 'bold'
          ? BOLD_SYSTEM_INSTRUCTION
          : `${STICKER_SYSTEM_INSTRUCTION}\nTarget viewBox dimensions: "0 0 ${svgFrame.width} ${svgFrame.height}" with safe zone ${svgFrame.safeBox}.`;

    const runSvgRequest = async (
      variantIndex: number,
      useStructuredSchema: boolean,
      includeThinking: boolean,
    ) => {
      const configPayload: Record<string, unknown> = {
        systemInstruction,
      };
      if (includeThinking && capabilities.supportsThinking) {
        configPayload.thinkingConfig = { thinkingLevel: selectedThinkingLevel };
      }
      if (svgTools.length > 0) {
        configPayload.tools = svgTools;
      }
      if (useStructuredSchema) {
        configPayload.responseMimeType = 'application/json';
        configPayload.responseSchema = {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: 'Short 2-4 word label for the sticker.',
            },
            svgBody: {
              type: Type.STRING,
              description: `Valid SVG inner elements (defs, g, path, circle, ellipse, rect, polygon, filter, clipPath) for a ${svgFrame.width}x${svgFrame.height} viewBox.`,
            },
          },
          required: ['title', 'svgBody'],
        };
      }
      return ai.models.generateContent({
        model: selectedModel,
        contents: buildSvgContents(variantIndex),
        config: configPayload,
      });
    };

    const generateSingleSvgVariant = async (variantIndex: number): Promise<{
      title: string;
      svg: string;
      groundingSources: GroundingSource[];
    }> => {
      let response;
      try {
        response = await withTransientRetry(() =>
          runSvgRequest(variantIndex, !needsPlainJsonPrompt, capabilities.supportsThinking),
        );
      } catch (firstErr: unknown) {
        const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
        if (/thinking|responseMimeType|responseSchema/i.test(msg)) {
          response = await withTransientRetry(() =>
            runSvgRequest(
              variantIndex,
              false,
              capabilities.supportsThinking && !/thinking/i.test(msg),
            ),
          );
        } else {
          throw firstErr;
        }
      }

      const jsonText = (response.text ?? '').trim();
      if (!jsonText) {
        throw new Error('The sticker generator returned an empty response.');
      }

      const parsed = extractStickerJson(jsonText, rawPrompt || 'Sticker');
      const safeBody = sanitizeSvgContent(parsed.svgBody ?? '');
      if (!safeBody) {
        throw new Error('Could not construct valid sticker artwork from model response.');
      }

      const fullSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgFrame.width} ${svgFrame.height}" width="${svgFrame.width}" height="${svgFrame.height}">${safeBody}</svg>`;
      return {
        title: (parsed.title || rawPrompt || 'Reference Sticker').slice(0, 48),
        svg: fullSvg,
        groundingSources: extractGroundingSources(response),
      };
    };

    const numSvgGenerated = includeExactFinishLineAsset ? 1 : requestedPreviewCount;
    const svgSettled = await Promise.allSettled(
      Array.from({ length: numSvgGenerated }, (_, idx) => generateSingleSvgVariant(idx)),
    );

    const svgVariants: Array<{
      title: string;
      svg?: string;
      imageDataUrl?: string;
      groundingSources: GroundingSource[];
    }> = [];
    let firstSvgError: unknown = null;

    if (includeExactFinishLineAsset && finishLineExactDataUrl) {
      svgVariants.push({
        title: 'final_FINAL_v2.jpeg',
        imageDataUrl: finishLineExactDataUrl,
        groundingSources: [],
      });
    }

    for (let i = 0; i < svgSettled.length; i++) {
      const result = svgSettled[i];
      if (result.status === 'fulfilled') {
        svgVariants.push({
          ...result.value,
          title: luckyVariantPrompts?.[i]?.title ?? result.value.title,
        });
      } else if (!firstSvgError) {
        firstSvgError = result.reason;
      }
    }

    if (svgVariants.length === 0) {
      if (
        firstSvgError instanceof Error &&
        /empty response|construct valid sticker artwork/i.test(firstSvgError.message)
      ) {
        res.status(safeErrorStatus(502)).json({ error: firstSvgError.message });
        return;
      }
      throw firstSvgError ?? new Error('Sticker generation failed.');
    }

    res.json({
      title: svgVariants[0].title,
      svg: svgVariants[0].svg,
      imageDataUrl: svgVariants[0].imageDataUrl,
      model: selectedModel,
      groundingSources: svgVariants[0].groundingSources,
      variants: svgVariants,
    });
  } catch (err: unknown) {
    const rawMessage = redactApiKey(err, getGeminiApiKey());
    let message = rawMessage || 'Sticker generation failed.';
    if (/SERVICE_DISABLED|API_KEY_SERVICE_BLOCKED/i.test(rawMessage)) {
      message =
        'This API key does not permit the selected model. Switch Model in Sticker Studio > CONFIGURATION.';
    } else if (/NOT_FOUND|not found for API version/i.test(rawMessage)) {
      const displayReqModel =
        typeof req.body?.model === 'string' && req.body.model.trim()
          ? formatModelDisplayName(req.body.model)
          : 'selected';
      message = `Model "${displayReqModel}" is unavailable on this API key. Try switching models in Sticker Studio > CONFIGURATION.`;
    } else if (/generate_content_free_tier/i.test(rawMessage)) {
      message =
        'Image generation models require a billing-enabled API key, or switch to a vector SVG model in Sticker Studio > CONFIGURATION.';
    } else if (/RESOURCE_EXHAUSTED|quota|429/i.test(rawMessage)) {
      message =
        'Quota exceeded for the selected model or enabled tools. Try disabling Search/Tools or waiting a moment.';
    } else if (/503|UNAVAILABLE|high demand/i.test(rawMessage)) {
      message = 'The model is temporarily busy. Please try again in a moment.';
    }
    const rawStatus = /API_KEY|PERMISSION_DENIED|SERVICE_DISABLED|API_KEY_SERVICE_BLOCKED|403|401/i.test(
      rawMessage,
    )
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(rawMessage)
        ? 429
        : /NOT_FOUND|404/i.test(rawMessage)
          ? 404
          : /503|UNAVAILABLE/i.test(rawMessage)
            ? 503
            : 500;
    const status = safeErrorStatus(rawStatus);
    if (status === 429) {
      res.setHeader('Retry-After', '15');
    }
    console.error('Error in /api/generate-sticker:', rawMessage);
    res.status(status).json({ error: message });
  }
});

interface PackPlanResponse {
  packTitle: string;
  artStyle: string;
  palette: Array<{ name: string; hex: string }>;
  stickers: Array<{
    title: string;
    subject: string;
    shortCaption: string;
    compositionHint: string;
  }>;
}

const PACK_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    packTitle: { type: 'string' },
    artStyle: { type: 'string' },
    palette: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          hex: { type: 'string' },
        },
        required: ['name', 'hex'],
      },
    },
    stickers: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          subject: { type: 'string' },
          shortCaption: { type: 'string' },
          compositionHint: { type: 'string' },
        },
        required: ['title', 'subject', 'shortCaption', 'compositionHint'],
      },
    },
  },
  required: ['packTitle', 'artStyle', 'palette', 'stickers'],
};

const PACK_SVG_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    svgBody: { type: 'string' },
  },
  required: ['title', 'svgBody'],
};

app.post('/api/generate-sticker-pack', generateRateLimiter, async (req, res) => {
  try {
    const rawTheme = typeof req.body?.theme === 'string' ? req.body.theme.trim() : '';
    if (!rawTheme) {
      res.status(400).json({ error: 'Please enter a pack theme prompt.' });
      return;
    }
    const theme = rawTheme.slice(0, 240);
    const format: 'svg' | 'image' = req.body?.format === 'image' ? 'image' : 'svg';
    const requestedModel =
      typeof req.body?.model === 'string' ? req.body.model.trim() : '';
    const imageModel =
      format === 'image'
        ? resolveAllowedModel(requestedModel, ALLOWED_MODELS, 'gemini-nano-banana-3')
        : 'gemini-helium';

    const ai = getGeminiClient();

    // Step 1: Plan a cohesive 6-sticker sheet with shared palette & art style via Interactions API
    const planInteraction = await withTransientRetry(() =>
      ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        input: `Design a cohesive 6-sticker die-cut pack based on this theme: "${theme}".
Return JSON with:
- packTitle: catchy short title (2-4 words)
- artStyle: one concise, vivid, concrete illustration style description shared by all 6 stickers (e.g., linework weight, shading technique, vibe)
- palette: 4 to 5 harmonious hex colors ({ name, hex }) strictly shared across the whole pack
- stickers: EXACTLY 6 distinct, charming, complementary subjects that feel like they came from the same artist and sticker sheet. Each item needs title (2-3 words), subject (clear visual description), shortCaption (3-6 words), and compositionHint (silhouette/pose framing).`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: PACK_PLAN_SCHEMA,
        },
        generation_config: {
          temperature: 0.7,
        },
      }),
    );

    const planText = (planInteraction.output_text ?? '').trim();
    if (!planText) {
      throw new Error('The model returned an empty pack plan. Please try again.');
    }

    const plan = JSON.parse(planText) as PackPlanResponse;
    if (!Array.isArray(plan.stickers) || plan.stickers.length === 0) {
      throw new Error('Pack plan did not contain sticker concepts.');
    }

    const palette = Array.isArray(plan.palette)
      ? plan.palette
          .filter(
            (c) =>
              c &&
              typeof c.hex === 'string' &&
              /^#[0-9a-fA-F]{6}$/.test(c.hex.trim()),
          )
          .slice(0, 5)
          .map((c) => ({
            name: String(c.name || c.hex).slice(0, 28),
            hex: c.hex.trim().toUpperCase(),
          }))
      : [];

    const paletteSummary =
      palette.length > 0
        ? palette.map((c) => `${c.name} (${c.hex})`).join(', ')
        : 'bold cohesive palette matching the theme';

    const sixConcepts = plan.stickers.slice(0, 6);
    while (sixConcepts.length < 6) {
      const idx = sixConcepts.length + 1;
      sixConcepts.push({
        title: `${theme.slice(0, 18)} #${idx}`,
        subject: `A distinct cute emblem inspired by ${theme} (#${idx})`,
        shortCaption: 'Bonus pack sticker',
        compositionHint: 'Centered silhouette with clean margins',
      });
    }

    const generateOne = async (
      item: PackPlanResponse['stickers'][number],
      index: number,
    ) => {
      const id = `pack-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
      const sharedPrompt = `Coordinated die-cut vinyl sticker #${index + 1} of 6 in the "${plan.packTitle}" pack.
Subject: ${item.subject}.
Composition: ${item.compositionHint}.
SHARED ART STYLE (must match the entire set): ${plan.artStyle}.
STRICT SHARED COLOR PALETTE: ${paletteSummary}. Use these exact colors across fills, accents, and highlights so all 6 stickers look unified side-by-side.`;

      try {
        if (format === 'svg') {
          const svgInteraction = await withTransientRetry(() =>
            ai.interactions.create({
              model: 'gemini-helium',
              store: false,
              system_instruction: STICKER_SYSTEM_INSTRUCTION,
              input: `${sharedPrompt}\n\nReturn JSON with "title" and "svgBody" containing only clean SVG child elements inside <svg viewBox="0 0 512 512">. Keep background transparent (no background rect).`,
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: PACK_SVG_SCHEMA,
              },
              generation_config: {
                temperature: 0.6,
              },
            }),
          );
          const rawSvgJson = (svgInteraction.output_text ?? '').trim();
          const parsed = JSON.parse(rawSvgJson) as { title?: string; svgBody?: string };
          const svg = sanitizeSvgContent(parsed.svgBody ?? '');
          if (!svg) {
            throw new Error('Empty SVG artwork returned.');
          }
          return {
            id,
            title: (parsed.title || item.title).slice(0, 48),
            subject: item.subject,
            prompt: sharedPrompt,
            shortCaption: item.shortCaption,
            svg,
          };
        }

        // Raster image sticker generation (matching existing studio model pipeline)
        const imageResponse = await withTransientRetry(() =>
          ai.models.generateContent({
            model: imageModel,
            contents: `${sharedPrompt}\n\nIsolated centered die-cut sticker artwork on a pure solid flat white #FFFFFF background, crisp clean edges, generous margin around silhouette, NO shadows cast on the white background, NO text labels or watermarks outside the sticker.`,
            config: {
              responseModalities: ['IMAGE'],
              imageConfig: {
                aspectRatio: '1:1',
              },
            },
          }),
        );

        const parts = imageResponse.candidates?.[0]?.content?.parts ?? [];
        const imgPart = parts.find(
          (p) => p.inlineData?.data && p.inlineData?.mimeType?.startsWith('image/'),
        );
        if (!imgPart?.inlineData?.data) {
          throw new Error('No image returned by model.');
        }

        return {
          id,
          title: item.title.slice(0, 48),
          subject: item.subject,
          prompt: sharedPrompt,
          shortCaption: item.shortCaption,
          imageBase64: imgPart.inlineData.data,
          mimeType: imgPart.inlineData.mimeType || 'image/png',
        };
      } catch (err: unknown) {
        const msg = redactApiKey(err, getGeminiApiKey());
        return {
          id,
          title: item.title.slice(0, 48),
          subject: item.subject,
          prompt: sharedPrompt,
          shortCaption: item.shortCaption,
          error: msg.slice(0, 140),
        };
      }
    };

    // Step 2: Generate in controlled batches of 3 to respect rate & concurrency limits
    const firstBatch = await Promise.all(
      sixConcepts.slice(0, 3).map((item, idx) => generateOne(item, idx)),
    );
    const secondBatch = await Promise.all(
      sixConcepts.slice(3, 6).map((item, idx) => generateOne(item, idx + 3)),
    );
    const stickers = [...firstBatch, ...secondBatch];

    const succeededCount = stickers.filter((s) => s.svg || s.imageBase64).length;
    if (succeededCount === 0) {
      const firstErr = stickers.find((s) => s.error)?.error || 'All 6 stickers failed to generate.';
      throw new Error(firstErr);
    }

    res.json({
      packTitle: plan.packTitle || `${theme} Pack`,
      artStyle: plan.artStyle || 'Coordinated die-cut vinyl illustration',
      palette,
      format,
      model: imageModel,
      stickers,
    });
  } catch (err: unknown) {
    const rawMessage = redactApiKey(err, getGeminiApiKey());
    let message = rawMessage;
    if (/API_KEY|API key is not configured|PERMISSION_DENIED/i.test(rawMessage)) {
      message = 'Gemini API key is missing or unauthorized on the server.';
    } else if (/RESOURCE_EXHAUSTED|quota|429/i.test(rawMessage)) {
      message = 'Quota exceeded while building the 6-sticker pack. Try SVG format or wait a moment.';
    } else if (/503|UNAVAILABLE|high demand/i.test(rawMessage)) {
      message = 'The model is temporarily busy. Please try again in a moment.';
    }
    const rawStatus = /API_KEY|PERMISSION_DENIED|403|401/i.test(rawMessage)
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(rawMessage)
        ? 429
        : /503|UNAVAILABLE/i.test(rawMessage)
          ? 503
          : 500;
    const status = safeErrorStatus(rawStatus);
    console.error('Error in /api/generate-sticker-pack:', rawMessage);
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDistBuild = existsSync(path.join(distDir, 'index.html'));

  if (!isProductionRuntime() || !hasDistBuild) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: 'index.html' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Sticker Clicker server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', redactApiKey(err, getGeminiApiKey()));
  process.exit(1);
});

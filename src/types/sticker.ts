/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type TargetObjectId =
  | 'chromebook'
  | 'pixel'
  | 'mouthguard'
  | 'laptop_lid'
  | 'water_bottle'
  | 'skateboard';

export type StickerFinish = 'glossy' | 'matte' | 'holographic' | 'glitter';

export interface StickerFinishOption {
  id: StickerFinish;
  label: string;
  shortLabel: string;
  description: string;
}

export const STICKER_FINISH_OPTIONS: readonly StickerFinishOption[] = [
  {
    id: 'matte',
    label: 'Matte',
    shortLabel: 'MATTE',
    description: 'Velvety satin-flat paper finish',
  },
  {
    id: 'glossy',
    label: 'Glossy',
    shortLabel: 'GLOSSY',
    description: 'High-shine clearcoat vinyl',
  },
  {
    id: 'holographic',
    label: 'Holographic',
    shortLabel: 'HOLO',
    description: 'Iridescent rainbow foil sheen',
  },
  {
    id: 'glitter',
    label: 'Glitter',
    shortLabel: 'GLITTER',
    description: 'Sparkling micro-flake laminate',
  },
] as const;

export type StickerStudioStyleId =
  | 'customizable'
  | 'feeling_lucky'
  | 'felt_patch'
  | 'text'
  | 'dot_image'
  | 'tarot'
  | 'chinese_new_year'
  | 'finish_line';

export interface FinishLineColorOption {
  id: string;
  label: string;
  hex: string;
}

export const FINISH_LINE_COLOR_OPTIONS: readonly FinishLineColorOption[] = [
  { id: 'vermilion red', label: 'Vermilion Red', hex: '#E63329' },
  { id: 'flame yellow', label: 'Flame Yellow', hex: '#FFCE1B' },
  { id: 'electric purple', label: 'Electric Purple', hex: '#6E35E8' },
  { id: 'acid lime', label: 'Acid Lime', hex: '#9CE023' },
  { id: 'bubblegum pink', label: 'Bubblegum Pink', hex: '#FA8FC5' },
  { id: 'cobalt blue', label: 'Cobalt Blue', hex: '#1E5EFF' },
  { id: 'turquoise', label: 'Turquoise', hex: '#3FD8E0' },
  { id: 'bright orange', label: 'Bright Orange', hex: '#FF6B1A' },
  { id: 'black', label: 'Black', hex: '#141414' },
  { id: 'cream white', label: 'Cream White', hex: '#F7F3E9' },
] as const;

export type TextStickerBgType = 'felt_colour' | 'photo';

export const STUDIO_SHAPE_OPTIONS = [
  'Vertical oval',
  'Horizontal oval',
  'Rectangle',
  'Square',
  "Following the subject's silhouette",
  'Circle',
  'Heart',
  'Star',
] as const;

export type StudioShapeOption = (typeof STUDIO_SHAPE_OPTIONS)[number];

export interface DotImageShapeOption {
  id: string;
  label: string;
  promptDescription: string;
}

export const DOT_IMAGE_SHAPE_OPTIONS: readonly DotImageShapeOption[] = [
  {
    id: 'asymmetrical star',
    label: 'asymmetrical star',
    promptDescription:
      'asymmetrical star (irregular hand-cut five-pointed star: asymmetric, points of uneven length and width, one point noticeably longer and sharper than the others, the whole star slightly tilted)',
  },
  {
    id: 'irregular vertical oval',
    label: 'irregular vertical oval',
    promptDescription:
      'irregular hand-cut vertical oval (asymmetric, uneven hand-scissored sides of varying curve and width, one end slightly narrower, gently tilted)',
  },
  {
    id: 'irregular horizontal oval',
    label: 'irregular horizontal oval',
    promptDescription:
      'irregular hand-cut horizontal oval (asymmetric, uneven hand-scissored curve of varying height and width, slightly lopsided, gently tilted)',
  },
  {
    id: 'irregular rectangle',
    label: 'irregular rectangle',
    promptDescription:
      'irregular hand-cut rectangle (asymmetric, uneven side lengths and widths, slightly skewed non-90-degree corners, gently tilted)',
  },
  {
    id: 'irregular square',
    label: 'irregular square',
    promptDescription:
      'irregular hand-cut square (asymmetric, sides of uneven length and slightly off-kilter angles, hand-scissored edges, gently tilted)',
  },
  {
    id: 'irregular circle',
    label: 'irregular circle',
    promptDescription:
      'irregular hand-cut circle (asymmetric organic round cutout, uneven radius and slightly flattened segments, hand-scissored wobble)',
  },
  {
    id: 'asymmetrical heart',
    label: 'asymmetrical heart',
    promptDescription:
      'asymmetrical heart (irregular hand-cut heart: asymmetric lobes of uneven size and width, tip noticeably off-centre and sharper, slightly tilted)',
  },
  {
    id: 'irregular polygon',
    label: 'irregular polygon',
    promptDescription:
      'irregular hand-cut organic polygon (asymmetric multi-sided paper cutout with facets of uneven length and width, slightly tilted)',
  },
] as const;

export type StickerModelId = string;

export type StickerThinkingLevel = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

export type StickerQuality = '1K' | '2K' | '4K';

export type StickerAspectRatio =
  | '1:1'
  | '3:4'
  | '4:3'
  | '9:16'
  | '16:9'
  | '1:4'
  | '1:8'
  | '4:1'
  | '8:1';

export type StickerToolId =
  | 'googleSearch'
  | 'imageSearch'
  | 'urlContext'
  | 'googleMaps'
  | 'codeExecution';

export interface StudioModelDescriptor {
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
  supportedThinkingLevels: StickerThinkingLevel[];
  defaultThinkingLevel: StickerThinkingLevel;
  supportedTools: StickerToolId[];
}

export interface StudioConnectionStatus {
  connected: boolean;
  checkedAt: number | null;
  error?: string;
  models: StudioModelDescriptor[];
  totalApiModelsCount: number;
}

export interface GroundingSource {
  title: string;
  uri: string;
  kind: 'web' | 'maps';
}

export interface ObjectSpec {
  id: TargetObjectId;
  label: string;
  dimensionsLabel: string;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  defaultStickerMm: number;
  minStickerMm: number;
  maxStickerMm: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
}

export const OBJECT_SPECS: Record<TargetObjectId, ObjectSpec> = {
  chromebook: {
    id: 'chromebook',
    label: 'Chromebook',
    dimensionsLabel: '325 × 225 mm',
    widthMm: 325,
    heightMm: 225,
    depthMm: 17,
    defaultStickerMm: 52,
    minStickerMm: 20,
    maxStickerMm: 130,
    cameraPos: [-6.3, 4.25, 7.6],
    cameraTarget: [0, 0.55, 0],
  },
  laptop_lid: {
    id: 'laptop_lid',
    label: 'Laptop Lid',
    dimensionsLabel: '340 × 235 mm',
    widthMm: 340,
    heightMm: 235,
    depthMm: 16,
    defaultStickerMm: 56,
    minStickerMm: 20,
    maxStickerMm: 145,
    cameraPos: [-2.8, 5.1, 6.2],
    cameraTarget: [0, 0.08, 0],
  },
  water_bottle: {
    id: 'water_bottle',
    label: 'Water Bottle',
    dimensionsLabel: '80 × 240 mm',
    widthMm: 80,
    heightMm: 240,
    depthMm: 80,
    defaultStickerMm: 42,
    minStickerMm: 18,
    maxStickerMm: 78,
    cameraPos: [-3.2, 2.0, 6.6],
    cameraTarget: [0, 1.25, 0],
  },
  skateboard: {
    id: 'skateboard',
    label: 'Skateboard',
    dimensionsLabel: '203 × 812 mm',
    widthMm: 203,
    heightMm: 812,
    depthMm: 11,
    defaultStickerMm: 58,
    minStickerMm: 22,
    maxStickerMm: 135,
    cameraPos: [-4.6, 2.05, 7.1],
    cameraTarget: [0, 1.48, 0],
  },
  pixel: {
    id: 'pixel',
    label: 'Google Pixel',
    dimensionsLabel: '72 × 152.8 mm',
    widthMm: 72,
    heightMm: 152.8,
    depthMm: 8.9,
    defaultStickerMm: 30,
    minStickerMm: 14,
    maxStickerMm: 62,
    cameraPos: [-2.85, 1.2, -3.8],
    cameraTarget: [0, 0, 0],
  },
  mouthguard: {
    id: 'mouthguard',
    label: 'Mouthguard Case',
    dimensionsLabel: '84 × 78 mm',
    widthMm: 84,
    heightMm: 78,
    depthMm: 30,
    defaultStickerMm: 34,
    minStickerMm: 14,
    maxStickerMm: 62,
    cameraPos: [-2.1, 1.95, 2.55],
    cameraTarget: [0, 0, 0],
  },
};

export interface GeneratedSticker {
  id: string;
  prompt: string;
  title: string;
  svg: string;
  dataUrl: string;
  aspectRatio: number;
  createdAt: number;
  groundingSources?: GroundingSource[];
}

export interface StickerPackPaletteColor {
  name: string;
  hex: string;
}

export interface StickerPackPlanItem {
  title: string;
  subject: string;
  shortCaption: string;
  compositionHint: string;
}

export interface StickerPackGeneratedItem {
  id: string;
  title: string;
  subject: string;
  prompt: string;
  shortCaption: string;
  svg?: string;
  imageBase64?: string;
  mimeType?: string;
  error?: string;
}

export interface StickerPackResult {
  packTitle: string;
  artStyle: string;
  palette: StickerPackPaletteColor[];
  format: 'svg' | 'image';
  model: string;
  stickers: StickerPackGeneratedItem[];
}

export interface ReferenceImagePayload {
  name: string;
  mimeType: string;
  data: string;
  previewUrl: string;
}

export interface PlacedSticker {
  id: string;
  stickerId: string;
  prompt: string;
  title: string;
  dataUrl: string;
  objectId: TargetObjectId;
  meshName: string;
  localPoint: [number, number, number];
  localNormal: [number, number, number];
  sizeMm: number;
  rotationDeg: number;
  aspectRatio: number;
  finish?: StickerFinish;
}

export interface PrintedPaper {
  sticker: GeneratedSticker;
  hasStickerOnSheet: boolean;
}

export interface BinnedPaper {
  id: string;
  sticker: GeneratedSticker;
  empty: boolean;
}

export interface RackSlot {
  index: number;
  tier: number;
  face: number;
  sticker: GeneratedSticker | null;
  hasStickerOnSheet?: boolean;
}

export interface BackgroundSticker {
  id: string;
  stickerId: string;
  prompt: string;
  title: string;
  dataUrl: string;
  xPct: number;
  yPct: number;
  sizePx: number;
  rotationDeg: number;
  aspectRatio: number;
  finish?: StickerFinish;
}

export interface DragPayload {
  sticker: GeneratedSticker;
  source: 'printer' | 'rack' | 'object' | 'background';
  dragKind: 'sticker' | 'paper';
  hasStickerOnSheet?: boolean;
  rackSlotIndex?: number;
  placedStickerId?: string;
  placedStickerMeta?: {
    sizeMm: number;
    rotationDeg: number;
  };
  backgroundStickerId?: string;
  backgroundStickerMeta?: {
    sizePx: number;
    rotationDeg: number;
  };
  phase?: 'dragging' | 'carry';
  peelProgress?: number;
  peelComplete?: boolean;
  grabOrigin?: { x: number; y: number };
  peelAngleDeg?: number;
}

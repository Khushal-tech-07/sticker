/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  DOT_IMAGE_SHAPE_OPTIONS,
  FINISH_LINE_COLOR_OPTIONS,
  GeneratedSticker,
  ReferenceImagePayload,
  STUDIO_SHAPE_OPTIONS,
  StickerAspectRatio,
  StickerModelId,
  StickerQuality,
  StickerStudioStyleId,
  StickerThinkingLevel,
  StickerToolId,
  StudioConnectionStatus,
  StudioModelDescriptor,
  TextStickerBgType,
} from '../types/sticker';
import { asmrAudio } from '../utils/asmrAudio';
import { downloadStickerPng } from '../utils/stickerRasterizer';
import { PackBuilderPanel } from './PackBuilderPanel';

interface StudioStyleOption {
  id: StickerStudioStyleId;
  label: string;
}

const STUDIO_STYLES: StudioStyleOption[] = [
  { id: 'customizable', label: 'fully customizable' },
  { id: 'feeling_lucky', label: "i'm feeling lucky" },
  { id: 'felt_patch', label: 'felt patch' },
  { id: 'text', label: 'text' },
  { id: 'dot_image', label: 'dot image' },
  { id: 'tarot', label: 'tarot' },
  { id: 'chinese_new_year', label: 'chinese new year' },
  { id: 'finish_line', label: 'Finish line' },
];

export const DEFAULT_FALLBACK_MODELS: StudioModelDescriptor[] = [
  {
    id: 'gemini-nano-banana-3',
    name: 'Nano Banana 3',
    description: 'Nano Banana 3 image generation · native transparent PNG · 1K / 2K / 4K',
    mode: 'image',
    availableInApi: true,
    requiresPaidKey: false,
    supportsAspectRatio: true,
    supportedAspectRatios: ['1:1', '3:4', '4:3', '9:16', '16:9', '1:4', '1:8', '4:1', '8:1'],
    supportsResolution: true,
    supportedResolutions: ['1K', '2K', '4K'],
    defaultResolution: '2K',
    supportsThinking: true,
    supportedThinkingLevels: ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH'],
    defaultThinkingLevel: 'MINIMAL',
    supportedTools: ['googleSearch', 'imageSearch'],
  },
  {
    id: 'gemini-3-flash-preview',
    name: 'gemini-3-flash-preview',
    description: 'Crisp vector SVG die-cut illustration',
    mode: 'svg',
    availableInApi: true,
    requiresPaidKey: false,
    supportsAspectRatio: true,
    supportedAspectRatios: ['1:1', '3:4', '4:3', '9:16', '16:9'],
    supportsResolution: false,
    supportedResolutions: [],
    supportsThinking: true,
    supportedThinkingLevels: ['LOW', 'MEDIUM', 'HIGH'],
    defaultThinkingLevel: 'LOW',
    supportedTools: ['googleSearch', 'urlContext', 'googleMaps', 'codeExecution'],
  },
];

const QUALITY_DETAILS: Record<StickerQuality, string> = {
  '1K': '1024 px · Fast',
  '2K': '2048 px · Sharp',
  '4K': '4096 px · Ultra',
};

const TOOL_METADATA: Record<
  StickerToolId,
  { label: string; description: string }
> = {
  googleSearch: {
    label: 'Google Search',
    description: 'Real-time web search grounding',
  },
  imageSearch: {
    label: 'Image Search',
    description: 'Use Google web images as visual context',
  },
  urlContext: {
    label: 'URL Context',
    description: 'Read reference URLs included in prompt notes',
  },
  googleMaps: {
    label: 'Google Maps',
    description: 'Places & landmarks context (exclusive with Search/URL)',
  },
  codeExecution: {
    label: 'Code Execution',
    description: 'Compute geometric layouts & precision paths',
  },
};

interface StickerStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedStyle: StickerStudioStyleId;
  onSelectStyle: (style: StickerStudioStyleId) => void;
  selectedModel: StickerModelId;
  onSelectModel: (model: StickerModelId) => void;
  aspectRatio: StickerAspectRatio;
  onSelectAspectRatio: (ratio: StickerAspectRatio) => void;
  thinkingLevel: StickerThinkingLevel;
  onSelectThinkingLevel: (level: StickerThinkingLevel) => void;
  quality: StickerQuality;
  onSelectQuality: (quality: StickerQuality) => void;
  enabledTools: StickerToolId[];
  onToggleTool: (tool: StickerToolId) => void;
  connectionStatus: StudioConnectionStatus;
  isCheckingConnection: boolean;
  onCheckConnection: () => void;
  stickerText: string;
  onStickerTextChange: (val: string) => void;
  cardOrObject: string;
  onCardOrObjectChange: (val: string) => void;
  stickerSubject: string;
  onStickerSubjectChange: (val: string) => void;
  textBgType: TextStickerBgType;
  onTextBgTypeChange: (val: TextStickerBgType) => void;
  textBgDetail: string;
  onTextBgDetailChange: (val: string) => void;
  customShape: string;
  onCustomShapeChange: (val: string) => void;
  stickerShape: string;
  onStickerShapeChange: (val: string) => void;
  dotImageShape: string;
  onDotImageShapeChange: (val: string) => void;
  finishLineColors: string[];
  onToggleFinishLineColor: (colorId: string) => void;
  luckyIncludeText: boolean;
  onLuckyIncludeTextChange: (val: boolean) => void;
  additionalNotes: string;
  onAdditionalNotesChange: (val: string) => void;
  referenceImage: ReferenceImagePayload | null;
  onSelectReferenceFile: (file: File) => void;
  onClearReferenceImage: () => void;
  previewCount: 1 | 2;
  onSelectPreviewCount: (count: 1 | 2) => void;
  previewStickers: GeneratedSticker[];
  selectedPreviewIndex: number;
  onSelectPreviewIndex: (index: number) => void;
  isGenerating: boolean;
  error: string | null;
  onGeneratePreview: () => void;
  onPrintSticker: () => void;
  onPrintPackSticker?: (sticker: GeneratedSticker) => void;
  onAddPackToRack?: (stickers: GeneratedSticker[]) => void;
}

export const StickerStudioModal: React.FC<StickerStudioModalProps> = ({
  isOpen,
  onClose,
  selectedStyle,
  onSelectStyle,
  selectedModel,
  onSelectModel,
  aspectRatio,
  onSelectAspectRatio,
  thinkingLevel,
  onSelectThinkingLevel,
  quality,
  onSelectQuality,
  enabledTools,
  onToggleTool,
  connectionStatus,
  isCheckingConnection,
  onCheckConnection,
  stickerText,
  onStickerTextChange,
  cardOrObject,
  onCardOrObjectChange,
  stickerSubject,
  onStickerSubjectChange,
  textBgType,
  onTextBgTypeChange,
  textBgDetail,
  onTextBgDetailChange,
  customShape,
  onCustomShapeChange,
  stickerShape,
  onStickerShapeChange,
  dotImageShape,
  onDotImageShapeChange,
  finishLineColors,
  onToggleFinishLineColor,
  luckyIncludeText,
  onLuckyIncludeTextChange,
  additionalNotes,
  onAdditionalNotesChange,
  referenceImage,
  onSelectReferenceFile,
  onClearReferenceImage,
  previewCount,
  onSelectPreviewCount,
  previewStickers,
  selectedPreviewIndex,
  onSelectPreviewIndex,
  isGenerating,
  error,
  onGeneratePreview,
  onPrintSticker,
  onPrintPackSticker,
  onAddPackToRack,
}) => {
  const [activeTab, setActiveTab] = useState<'studio' | 'pack' | 'config'>('studio');
  const refInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        asmrAudio.playUiClick('soft');
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const hasCustomInputs =
    selectedStyle === 'customizable'
      ? Boolean(
          stickerText.trim() ||
            customShape.trim() ||
            additionalNotes.trim() ||
            referenceImage,
        )
      : selectedStyle === 'text'
        ? Boolean(
            stickerText.trim() ||
              textBgDetail.trim() ||
              additionalNotes.trim() ||
              referenceImage,
          )
        : true;

  const activePreviewSticker =
    previewStickers[selectedPreviewIndex] ?? previewStickers[0] ?? null;

  const modelCatalog =
    connectionStatus.models.length > 0 ? connectionStatus.models : DEFAULT_FALLBACK_MODELS;
  const activeModelMeta =
    modelCatalog.find((m) => m.id === selectedModel) ?? modelCatalog[0];

  const getDisplayModelName = (model: Pick<StudioModelDescriptor, 'id' | 'name'>) =>
    model.id.toLowerCase() === 'gemini-nano-banana-3' ? 'Nano Banana 3' : model.id;

  const mapsSelected = enabledTools.includes('googleMaps');

  const handleFieldKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    asmrAudio.playKeystroke(e.key);
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && hasCustomInputs && !isGenerating) {
      e.preventDefault();
      onGeneratePreview();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      asmrAudio.playUiClick('soft');
      onSelectReferenceFile(file);
    }
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sticker-studio-title"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          asmrAudio.playUiClick('soft');
          onClose();
        }
      }}
    >
      <div className="w-full max-w-[820px] max-h-[92vh] overflow-y-auto border border-[#1A1A1A] bg-white p-5 sm:p-6 flex flex-col gap-4 select-none">
        {/* Top Row: Close Button + Title + Studio / Configuration Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                asmrAudio.playUiClick('soft');
                onClose();
              }}
              aria-label="Close Sticker Studio"
              className="w-9 h-9 rounded-full border border-[#1A1A1A] bg-white text-[#141414] hover:bg-zinc-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path
                  d="M2.5 2.5L11.5 11.5M11.5 2.5L2.5 11.5"
                  stroke="currentColor"
                  strokeWidth="1.35"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <span
              id="sticker-studio-title"
              className="text-xs font-bold tracking-widest uppercase text-[#141414] whitespace-nowrap"
            >
              STICKER STUDIO
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Sticker Studio tabs"
            className="flex items-center gap-1 p-1 border border-[#1A1A1A] bg-[#f2f2f2]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'studio'}
              onClick={() => {
                asmrAudio.playUiClick('tab');
                setActiveTab('studio');
              }}
              className={`px-3.5 py-1 text-xs tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'studio'
                  ? 'bg-[#C6EC49] text-[#141414] font-bold border border-[#1A1A1A]'
                  : 'text-zinc-600 hover:text-[#141414] border border-transparent'
              }`}
            >
              STUDIO
            </button>
            <button
              type="button"
              role="tab"
              data-studio-tab="pack"
              aria-selected={activeTab === 'pack'}
              onClick={() => {
                asmrAudio.playUiClick('tab');
                setActiveTab('pack');
              }}
              className={`px-3.5 py-1 text-xs tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'pack'
                  ? 'bg-[#C6EC49] text-[#141414] font-bold border border-[#1A1A1A]'
                  : 'text-zinc-600 hover:text-[#141414] border border-transparent'
              }`}
            >
              PACK BUILDER
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'config'}
              onClick={() => {
                asmrAudio.playUiClick('tab');
                setActiveTab('config');
              }}
              className={`px-3.5 py-1 text-xs tracking-wider uppercase transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'config'
                  ? 'bg-[#C6EC49] text-[#141414] font-bold border border-[#1A1A1A]'
                  : 'text-zinc-600 hover:text-[#141414] border border-transparent'
              }`}
            >
              CONFIGURATION
            </button>
          </div>
        </div>

        {activeTab === 'pack' ? (
          <PackBuilderPanel
            selectedModelId={selectedModel}
            onPrintSticker={(sticker) => onPrintPackSticker?.(sticker)}
            onAddPackToRack={(stickers) => onAddPackToRack?.(stickers)}
            onCloseStudio={onClose}
          />
        ) : activeTab === 'config' ? (
          /* Configuration Tab: API Connection Checker + Dynamic Models + Per-Model Capabilities */
          <div role="tabpanel" className="flex flex-col gap-5 pt-1">
            {/* Gemini API Connection Checker */}
            <div className="border border-[#1A1A1A] bg-[#f7f7f7] p-3.5 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                    GEMINI API
                  </h2>
                  <p className="text-[11px] text-zinc-600">
                    API authentication is managed securely on the server via <code>GEMINI_API_KEY</code>.
                  </p>
                </div>

                <div className="flex items-center gap-2.5">
                  <span
                    className={`px-3 py-1 rounded-full border border-[#1A1A1A] text-[11px] font-bold tracking-wide uppercase whitespace-nowrap ${
                      isCheckingConnection
                        ? 'bg-zinc-200 text-[#141414]'
                        : connectionStatus.connected
                          ? 'bg-[#C6EC49] text-[#141414]'
                          : 'bg-red-100 text-red-800 border-red-400'
                    }`}
                  >
                    {isCheckingConnection
                      ? 'CHECKING...'
                      : connectionStatus.connected
                        ? `CONNECTED · ${connectionStatus.models.length} MODELS`
                        : 'NOT CONNECTED'}
                  </span>

                  <button
                    type="button"
                    disabled={isCheckingConnection || isGenerating}
                    onClick={() => {
                      asmrAudio.playUiClick('pill');
                      onCheckConnection();
                    }}
                    className="px-3.5 py-1.5 rounded-full border border-[#1A1A1A] bg-white text-[11px] font-bold tracking-wider uppercase text-[#141414] hover:bg-zinc-100 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isCheckingConnection ? 'CONNECTING...' : 'CHECK CONNECTION'}
                  </button>
                </div>
              </div>

              {!connectionStatus.connected && connectionStatus.error && (
                <p className="text-[11px] text-red-700 leading-snug">
                  {connectionStatus.error}
                </p>
              )}
              {connectionStatus.connected && (
                <p className="text-[11px] text-zinc-600 leading-snug">
                  API active · Showing {connectionStatus.models.length} compatible models ready for sticker generation.
                </p>
              )}
            </div>

            {/* Available Models Discovered from API */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                  AVAILABLE MODELS
                </h2>
                <span className="text-[11px] text-zinc-500">
                  Options below adapt automatically to the selected model
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[220px] overflow-y-auto pr-1">
                {modelCatalog.map((opt) => {
                  const isActive = selectedModel === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={isActive}
                      disabled={isGenerating}
                      onClick={() => {
                        asmrAudio.playUiClick('pill');
                        onSelectModel(opt.id);
                      }}
                      className={`text-left border border-[#1A1A1A] px-3.5 py-2.5 flex flex-col gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                        isActive
                          ? 'bg-[#E7F8C8] ring-2 ring-[#141414] ring-offset-1 ring-offset-white'
                          : 'bg-[#f7f7f7] hover:bg-zinc-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#141414] truncate">
                          {getDisplayModelName(opt)}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 border border-[#1A1A1A] bg-white text-[#141414]">
                            {opt.mode === 'image' ? 'PNG' : 'SVG'}
                          </span>
                          {opt.requiresPaidKey && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 border border-[#1A1A1A] bg-[#FEF553] text-[#141414]">
                              PAID
                            </span>
                          )}
                          {isActive && (
                            <span className="text-[10px] font-bold tracking-wider text-[#141414] uppercase">
                              ACTIVE
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] leading-snug text-zinc-600 line-clamp-2">
                        {opt.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aspect Ratio (Dynamic per model) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                  ASPECT RATIO
                </h2>
                <span className="text-[11px] text-zinc-500">
                  {activeModelMeta.supportedAspectRatios.length} formats supported by {getDisplayModelName(activeModelMeta)}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {activeModelMeta.supportedAspectRatios.map((ratio) => {
                  const isActive = aspectRatio === ratio;
                  return (
                    <button
                      key={ratio}
                      type="button"
                      aria-pressed={isActive}
                      disabled={isGenerating}
                      onClick={() => {
                        asmrAudio.playUiClick('pill');
                        onSelectAspectRatio(ratio);
                      }}
                      className={`py-2 px-3.5 rounded-full border border-[#1A1A1A] text-xs tabular-nums transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                        isActive
                          ? 'bg-[#C6EC49] text-[#141414] font-bold'
                          : 'bg-white text-[#141414] hover:bg-zinc-100'
                      }`}
                    >
                      {ratio}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resolution (1K / 2K / 4K — Dynamic per model) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                  RESOLUTION
                </h2>
                <span className="text-[11px] text-zinc-500">
                  {activeModelMeta.supportsResolution
                    ? 'Output image resolution available for this model'
                    : 'Not configurable for this model (automatic or vector SVG output)'}
                </span>
              </div>

              {activeModelMeta.supportsResolution ? (
                <div className="grid grid-cols-3 gap-2.5">
                  {activeModelMeta.supportedResolutions.map((q) => {
                    const isActive = quality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        aria-pressed={isActive}
                        disabled={isGenerating}
                        onClick={() => {
                          asmrAudio.playUiClick('pill');
                          onSelectQuality(q);
                        }}
                        className={`py-2.5 px-4 rounded-full border border-[#1A1A1A] flex items-center justify-center gap-2 text-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                          isActive
                            ? 'bg-[#C6EC49] text-[#141414] font-bold'
                            : 'bg-white text-[#141414] hover:bg-zinc-100'
                        }`}
                      >
                        <span className="font-bold">{q}</span>
                        <span className="text-[11px] text-zinc-600">{QUALITY_DETAILS[q]}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="border border-dashed border-zinc-300 bg-[#fafafa] px-3.5 py-2 text-[11px] text-zinc-500">
                  {activeModelMeta.mode === 'svg'
                    ? 'This model generates lossless scalable vector SVG (rasterized at high resolution).'
                    : 'This model generates images at a fixed standard resolution.'}
                </div>
              )}
            </div>

            {/* Thinking Level (Dynamic per model) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                  THINKING LEVEL
                </h2>
                <span className="text-[11px] text-zinc-500">
                  {activeModelMeta.supportsThinking
                    ? `Levels supported by ${getDisplayModelName(activeModelMeta)}`
                    : 'This model does not use Thinking Level'}
                </span>
              </div>

              {activeModelMeta.supportsThinking && activeModelMeta.supportedThinkingLevels.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {activeModelMeta.supportedThinkingLevels.map((lvl) => {
                    const isActive = thinkingLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        aria-pressed={isActive}
                        disabled={isGenerating}
                        onClick={() => {
                          asmrAudio.playUiClick('pill');
                          onSelectThinkingLevel(lvl);
                        }}
                        className={`py-2 px-4 rounded-full border border-[#1A1A1A] text-xs tracking-wide transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          isActive
                            ? 'bg-[#C6EC49] text-[#141414] font-bold'
                            : 'bg-white text-[#141414] hover:bg-zinc-100'
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="border border-dashed border-zinc-300 bg-[#fafafa] px-3.5 py-2 text-[11px] text-zinc-500">
                  Thinking Level does not apply to this model.
                </div>
              )}
            </div>

            {/* Tools (Google Search, Image Search, URL Context, Google Maps, Code Execution — Dynamic per model) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                  TOOLS
                </h2>
                <span className="text-[11px] text-zinc-500">
                  {activeModelMeta.supportedTools.length > 0
                    ? 'Tools compatible with the selected model'
                    : 'No tools available for this model'}
                </span>
              </div>

              {activeModelMeta.supportedTools.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeModelMeta.supportedTools.map((toolId) => {
                    const meta = TOOL_METADATA[toolId];
                    const isActive = enabledTools.includes(toolId);
                    const blockedByMaps =
                      mapsSelected && (toolId === 'googleSearch' || toolId === 'urlContext');
                    return (
                      <button
                        key={toolId}
                        type="button"
                        aria-pressed={isActive}
                        disabled={isGenerating || blockedByMaps}
                        onClick={() => {
                          asmrAudio.playUiClick('pill');
                          onToggleTool(toolId);
                        }}
                        className={`text-left border border-[#1A1A1A] px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-45 ${
                          isActive
                            ? 'bg-[#C6EC49] text-[#141414]'
                            : 'bg-white text-[#141414] hover:bg-zinc-100'
                        }`}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-bold truncate">{meta.label}</span>
                          <span className="text-[10px] text-zinc-600 truncate">
                            {meta.description}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold uppercase shrink-0">
                          {isActive ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="border border-dashed border-zinc-300 bg-[#fafafa] px-3.5 py-2 text-[11px] text-zinc-500">
                  This model does not support external tools.
                </div>
              )}
            </div>

            {/* Sticker Previews Count (1 vs 2 simultaneous previews, default 2) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                  STICKER PREVIEWS
                </h2>
                <span className="text-[11px] text-zinc-500">
                  Generates 2 options at once by default so you can pick your favorite
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {([2, 1] as const).map((count) => {
                  const isActive = previewCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={isActive}
                      disabled={isGenerating}
                      onClick={() => {
                        asmrAudio.playUiClick('pill');
                        onSelectPreviewCount(count);
                      }}
                      className={`py-2.5 px-4 rounded-full border border-[#1A1A1A] flex items-center justify-center gap-2 text-xs transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 ${
                        isActive
                          ? 'bg-[#C6EC49] text-[#141414] font-bold'
                          : 'bg-white text-[#141414] hover:bg-zinc-100'
                      }`}
                    >
                      <span className="font-bold">
                        {count} {count === 1 ? 'PREVIEW' : 'PREVIEWS'}
                      </span>
                      <span className="text-[11px] text-zinc-600">
                        {count === 2 ? 'Dual compare · Default' : 'Single fast'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer back action */}
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-zinc-200">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-600 truncate">
                <span className="font-semibold text-[#141414]">{getDisplayModelName(activeModelMeta)}</span>
                <span aria-hidden="true">·</span>
                <span>{aspectRatio}</span>
                {activeModelMeta.supportsResolution && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{quality}</span>
                  </>
                )}
                {activeModelMeta.supportsThinking && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{thinkingLevel}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{previewCount} {previewCount === 1 ? 'preview' : 'previews'}</span>
                {enabledTools.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{enabledTools.length} tool{enabledTools.length > 1 ? 's' : ''}</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  asmrAudio.playUiClick('pill');
                  setActiveTab('studio');
                }}
                className="px-5 py-2 rounded-full border border-[#1A1A1A] bg-[#9CE023] text-xs font-bold tracking-wider text-[#141414] hover:bg-[#8ed01b] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                DONE
              </button>
            </div>
          </div>
        ) : (
          /* Main 2-Column Studio Body */
          <div
            role="tabpanel"
            className="grid grid-cols-1 md:grid-cols-[1.38fr_0.92fr] gap-6 items-stretch"
          >
            {/* Left Column: Preview Box + 3 Stacked Prompt Boxes */}
            <div className="flex flex-col gap-3 min-w-0">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 shrink-0">
                    <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414]">
                      STICKER PREVIEW
                    </h2>
                    <div
                      role="group"
                      aria-label="Preview count"
                      className="flex items-center border border-[#1A1A1A] bg-[#f2f2f2] p-0.5"
                    >
                      {([1, 2] as const).map((cnt) => {
                        const isCountActive = previewCount === cnt;
                        return (
                          <button
                            key={cnt}
                            type="button"
                            aria-pressed={isCountActive}
                            disabled={isGenerating}
                            onClick={() => {
                              asmrAudio.playUiClick('pill');
                              onSelectPreviewCount(cnt);
                            }}
                            className={`px-1.5 py-0.5 text-[10px] leading-none transition-colors cursor-pointer disabled:opacity-50 ${
                              isCountActive
                                ? 'bg-[#C6EC49] text-[#141414] font-bold border border-[#1A1A1A]'
                                : 'text-zinc-600 hover:text-[#141414] border border-transparent'
                            }`}
                            title={cnt === 2 ? 'Generate 2 previews at once' : 'Generate 1 preview'}
                          >
                            {cnt}×
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 truncate max-w-[260px]">
                    {activePreviewSticker && !isGenerating ? (
                      <span className="truncate">{activePreviewSticker.title}</span>
                    ) : (
                      <>
                        <span className="truncate">{getDisplayModelName(activeModelMeta)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{aspectRatio}</span>
                        {activeModelMeta.supportsResolution && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{quality}</span>
                          </>
                        )}
                        {activeModelMeta.supportsThinking && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{thinkingLevel}</span>
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="w-full h-[220px] sm:h-[250px]">
                  {isGenerating ? (
                    previewCount === 2 ? (
                      <div className="grid grid-cols-2 gap-2.5 w-full h-full">
                        {[0, 1].map((slotIdx) => (
                          <div
                            key={slotIdx}
                            className="border border-[#1A1A1A] bg-white flex flex-col items-center justify-center gap-2 p-3 relative overflow-hidden"
                          >
                            <span className="absolute top-2 left-2 text-[9px] font-bold uppercase px-1.5 py-0.5 border border-zinc-300 bg-[#f2f2f2] text-zinc-600">
                              OPTION {slotIdx + 1}
                            </span>
                            <span className="w-5 h-5 border-2 border-[#1A1A1A] border-t-[#9CE023] rounded-full animate-spin" />
                            <span className="text-[11px] text-zinc-600 text-center">
                              Crafting option {slotIdx + 1}...
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="w-full h-full border border-[#1A1A1A] bg-white flex flex-col items-center justify-center gap-2.5 p-4 text-xs text-zinc-600">
                        <span className="w-5 h-5 border-2 border-[#1A1A1A] border-t-[#9CE023] rounded-full animate-spin" />
                        <span>Crafting sticker with {getDisplayModelName(activeModelMeta)}...</span>
                      </div>
                    )
                  ) : previewStickers.length > 1 ? (
                    <div className="grid grid-cols-2 gap-2.5 w-full h-full">
                      {previewStickers.map((stk, idx) => {
                        const isSelected = idx === selectedPreviewIndex;
                        return (
                          <button
                            key={stk.id}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => {
                              asmrAudio.playUiClick('pill');
                              onSelectPreviewIndex(idx);
                            }}
                            className={`border border-[#1A1A1A] flex items-center justify-center p-3 pt-7 relative overflow-hidden transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[#F4FCE3] ring-2 ring-[#141414] ring-offset-1 ring-offset-white'
                                : 'bg-white hover:bg-zinc-50'
                            }`}
                          >
                            <span
                              className={`absolute top-2 left-2 text-[9px] font-bold uppercase px-1.5 py-0.5 border border-[#1A1A1A] ${
                                isSelected
                                  ? 'bg-[#C6EC49] text-[#141414]'
                                  : 'bg-[#f2f2f2] text-zinc-600'
                              }`}
                            >
                              OPTION {idx + 1}
                            </span>
                            {isSelected && (
                              <span className="absolute top-2 right-2 text-[9px] font-bold uppercase px-1.5 py-0.5 border border-[#1A1A1A] bg-[#9CE023] text-[#141414]">
                                SELECTED
                              </span>
                            )}
                            <img
                              src={stk.dataUrl}
                              alt={`${stk.title} — Option ${idx + 1}`}
                              draggable={false}
                              className="max-w-full max-h-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.14)] animate-sticker-pop"
                            />
                          </button>
                        );
                      })}
                    </div>
                  ) : activePreviewSticker ? (
                    <div className="w-full h-full border border-[#1A1A1A] bg-white flex items-center justify-center p-4 relative overflow-hidden">
                      <img
                        src={activePreviewSticker.dataUrl}
                        alt={activePreviewSticker.title}
                        draggable={false}
                        className="max-w-full max-h-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.14)] animate-sticker-pop"
                      />
                    </div>
                  ) : previewCount === 2 ? (
                    <div className="grid grid-cols-2 gap-2.5 w-full h-full">
                      {[0, 1].map((slotIdx) => (
                        <div
                          key={slotIdx}
                          className="border border-[#1A1A1A] bg-white flex flex-col items-center justify-center p-3 relative overflow-hidden"
                        >
                          <span className="absolute top-2 left-2 text-[9px] font-bold uppercase px-1.5 py-0.5 border border-zinc-300 bg-[#f2f2f2] text-zinc-500">
                            OPTION {slotIdx + 1}
                          </span>
                          <span className="text-[11px] text-zinc-400 text-center leading-snug">
                            {slotIdx === 0 ? 'Preview 1 appears here' : 'Preview 2 appears here'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="w-full h-full border border-[#1A1A1A] bg-white flex items-center justify-center p-4 relative overflow-hidden">
                      <span className="text-xs text-zinc-400 tracking-wide">
                        Pick a style or add notes to preview
                      </span>
                    </div>
                  )}
                </div>

                {activePreviewSticker?.groundingSources &&
                  activePreviewSticker.groundingSources.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-600 pt-0.5">
                      <span className="font-bold uppercase tracking-wider text-[#141414]">
                        Sources:
                      </span>
                      {activePreviewSticker.groundingSources.map((src) => (
                        <a
                          key={src.uri}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-[#141414] truncate max-w-[180px]"
                        >
                          {src.title}
                        </a>
                      ))}
                    </div>
                  )}
              </div>

              {/* Stacked Gray Prompt Boxes */}
              <div className="flex flex-col gap-2.5">
                {selectedStyle === 'feeling_lucky' && (
                  <div className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#141414]">Include text</span>
                      <span className="text-[11px] text-zinc-600">
                        Each option picks a random style &amp; subject
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        aria-pressed={luckyIncludeText}
                        disabled={isGenerating}
                        onClick={() => {
                          asmrAudio.playUiClick('pill');
                          onLuckyIncludeTextChange(true);
                        }}
                        className={`py-1.5 px-3 rounded-full border border-[#1A1A1A] text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                          luckyIncludeText
                            ? 'bg-[#C6EC49] text-[#141414] font-bold'
                            : 'bg-white text-[#141414] hover:bg-zinc-100'
                        }`}
                      >
                        With text
                      </button>
                      <button
                        type="button"
                        aria-pressed={!luckyIncludeText}
                        disabled={isGenerating}
                        onClick={() => {
                          asmrAudio.playUiClick('pill');
                          onLuckyIncludeTextChange(false);
                        }}
                        className={`py-1.5 px-3 rounded-full border border-[#1A1A1A] text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                          !luckyIncludeText
                            ? 'bg-[#C6EC49] text-[#141414] font-bold'
                            : 'bg-white text-[#141414] hover:bg-zinc-100'
                        }`}
                      >
                        No text
                      </button>
                    </div>
                  </div>
                )}

                {selectedStyle !== 'felt_patch' &&
                  selectedStyle !== 'dot_image' &&
                  selectedStyle !== 'feeling_lucky' && (
                    <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                    <span className="text-xs text-[#141414]">
                      {selectedStyle === 'tarot'
                        ? 'Text (Card Title)'
                        : selectedStyle === 'chinese_new_year'
                          ? 'Text (Auto-translated to Traditional Chinese)'
                          : 'Text'}
                    </span>
                    <textarea
                      value={stickerText}
                      onChange={(e) => onStickerTextChange(e.target.value)}
                      onKeyDown={handleFieldKeyDown}
                      rows={1}
                      maxLength={160}
                      disabled={isGenerating}
                      placeholder={
                        selectedStyle === 'customizable'
                          ? 'Exact text, spelling & punctuation...'
                          : selectedStyle === 'text'
                            ? 'Lowercase text, exact spelling & punctuation...'
                            : selectedStyle === 'tarot'
                              ? 'Card title in capitals (e.g. THE FOOL, THE MOON)...'
                              : selectedStyle === 'finish_line'
                                ? 'Banner text (e.g. final_FINAL_v2.jpeg)...'
                                : 'Phrase in any language (adapted into 2–6 Chinese characters)...'
                      }
                      className="w-full resize-none bg-transparent text-[13px] leading-snug text-[#141414] placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
                    />
                  </label>
                )}

                {selectedStyle === 'finish_line' && (
                  <div className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-[#141414]">Main color</span>
                      <span className="text-[11px] text-zinc-600 tabular-nums">
                        {finishLineColors.length}/3 selected
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {FINISH_LINE_COLOR_OPTIONS.map((swatch) => {
                        const isSelected = finishLineColors.includes(swatch.id);
                        const selectionOrder = finishLineColors.indexOf(swatch.id);
                        return (
                          <button
                            key={swatch.id}
                            type="button"
                            aria-pressed={isSelected}
                            disabled={isGenerating}
                            title={`${swatch.label} (max 3)`}
                            aria-label={`${swatch.label}${isSelected ? ' selected' : ''}`}
                            onClick={() => {
                              asmrAudio.playUiClick('soft');
                              onToggleFinishLineColor(swatch.id);
                            }}
                            style={{ backgroundColor: swatch.hex }}
                            className={`w-6 h-6 border border-[#1A1A1A] relative transition-transform cursor-pointer disabled:opacity-50 flex items-center justify-center ${
                              isSelected
                                ? 'ring-2 ring-[#141414] ring-offset-1 ring-offset-[#f2f2f2] scale-110'
                                : 'hover:scale-105 opacity-85 hover:opacity-100'
                            }`}
                          >
                            {isSelected && (
                              <span
                                className={`text-[9px] font-bold leading-none ${
                                  swatch.id === 'black' ||
                                  swatch.id === 'electric purple' ||
                                  swatch.id === 'cobalt blue' ||
                                  swatch.id === 'vermilion red'
                                    ? 'text-white'
                                    : 'text-[#141414]'
                                }`}
                              >
                                {selectionOrder + 1}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedStyle === 'customizable' && (
                  <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                    <span className="text-xs text-[#141414]">Card or Object</span>
                    <select
                      value={cardOrObject === 'OBJECT' ? 'OBJECT' : 'CARD'}
                      onChange={(e) => {
                        asmrAudio.playUiClick('soft');
                        onCardOrObjectChange(e.target.value);
                      }}
                      disabled={isGenerating}
                      aria-label="Card or Object"
                      className="w-full bg-transparent text-[13px] leading-snug text-[#141414] focus:outline-none disabled:opacity-60 cursor-pointer"
                    >
                      <option value="CARD">CARD — flat printed paper</option>
                      <option value="OBJECT">OBJECT — real everyday object</option>
                    </select>
                  </label>
                )}

                {selectedStyle === 'text' && (
                  <>
                    <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                      <span className="text-xs text-[#141414]">Background</span>
                      <select
                        value={textBgType}
                        onChange={(e) => {
                          asmrAudio.playUiClick('soft');
                          onTextBgTypeChange(
                            e.target.value === 'photo' ? 'photo' : 'felt_colour',
                          );
                        }}
                        disabled={isGenerating}
                        aria-label="Background"
                        className="w-full bg-transparent text-[13px] leading-snug text-[#141414] focus:outline-none disabled:opacity-60 cursor-pointer"
                      >
                        <option value="felt_colour">a felt colour</option>
                        <option value="photo">a photo</option>
                      </select>
                    </label>

                    <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                      <span className="text-xs text-[#141414]">
                        {textBgType === 'photo' ? "What's in the photo" : 'Felt colour'}
                      </span>
                      <textarea
                        value={textBgDetail}
                        onChange={(e) => onTextBgDetailChange(e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        rows={1}
                        maxLength={200}
                        disabled={isGenerating}
                        placeholder={
                          textBgType === 'photo'
                            ? 'What is seen in the photo (e.g. two cats, empty diner, cloudy sky)...'
                            : 'Which felt colour (e.g. butter yellow, tomato red, olive green, cream)...'
                        }
                        className="w-full resize-none bg-transparent text-[13px] leading-snug text-[#141414] placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
                      />
                    </label>
                  </>
                )}

                {selectedStyle !== 'customizable' &&
                  selectedStyle !== 'text' &&
                  selectedStyle !== 'finish_line' &&
                  selectedStyle !== 'feeling_lucky' && (
                    <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                      <span className="text-xs text-[#141414]">Subject</span>
                      <textarea
                        value={stickerSubject}
                        onChange={(e) => onStickerSubjectChange(e.target.value)}
                        onKeyDown={handleFieldKeyDown}
                        rows={selectedStyle === 'felt_patch' ? 2 : 1}
                        maxLength={200}
                        disabled={isGenerating}
                        placeholder={
                          selectedStyle === 'felt_patch'
                            ? 'Deadpan funny character, animal, object or pose...'
                            : selectedStyle === 'dot_image'
                              ? 'Extreme close-up subject bleeding past edges (e.g. cat eye, hand, beetle)...'
                              : selectedStyle === 'tarot'
                                ? 'Allegorical figure or symbolic object (e.g. owl on a brass key)...'
                                : 'Photographed subject inside the medallion (e.g. lucky cat, tangerine)...'
                        }
                        className="w-full resize-none bg-transparent text-[13px] leading-snug text-[#141414] placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
                      />
                    </label>
                  )}

                {selectedStyle === 'customizable' ? (
                  <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                    <span className="text-xs text-[#141414]">Shape</span>
                    <textarea
                      value={customShape}
                      onChange={(e) => onCustomShapeChange(e.target.value)}
                      onKeyDown={handleFieldKeyDown}
                      rows={1}
                      maxLength={160}
                      disabled={isGenerating}
                      placeholder={
                        cardOrObject === 'OBJECT'
                          ? 'Object / shape (e.g. lemon, gummy candy, toy duck, matchbox)...'
                          : 'Shape override (e.g. oval, rounded rectangle, ticket stub, badge)...'
                      }
                      className="w-full resize-none bg-transparent text-[13px] leading-snug text-[#141414] placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
                    />
                  </label>
                ) : selectedStyle === 'dot_image' ? (
                  <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                    <span className="text-xs text-[#141414]">Shape (Irregular Hand-Cut)</span>
                    <select
                      value={dotImageShape}
                      onChange={(e) => {
                        asmrAudio.playUiClick('soft');
                        onDotImageShapeChange(e.target.value);
                      }}
                      disabled={isGenerating}
                      aria-label="Shape"
                      className="w-full bg-transparent text-[13px] leading-snug text-[#141414] focus:outline-none disabled:opacity-60 cursor-pointer"
                    >
                      {DOT_IMAGE_SHAPE_OPTIONS.map((shapeOpt) => (
                        <option key={shapeOpt.id} value={shapeOpt.id}>
                          {shapeOpt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : selectedStyle === 'felt_patch' || selectedStyle === 'text' ? (
                  <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                    <span className="text-xs text-[#141414]">Shape</span>
                    <select
                      value={stickerShape}
                      onChange={(e) => {
                        asmrAudio.playUiClick('soft');
                        onStickerShapeChange(e.target.value);
                      }}
                      disabled={isGenerating}
                      aria-label="Shape"
                      className="w-full bg-transparent text-[13px] leading-snug text-[#141414] focus:outline-none disabled:opacity-60 cursor-pointer"
                    >
                      {STUDIO_SHAPE_OPTIONS.map((shapeOpt) => (
                        <option key={shapeOpt} value={shapeOpt}>
                          {shapeOpt}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <label className="border border-[#1A1A1A] bg-[#f2f2f2] px-3 py-2 flex flex-col gap-1 focus-within:bg-[#fafafa] transition-colors">
                  <span className="text-xs text-[#141414]">Additional notes</span>
                  <textarea
                    value={additionalNotes}
                    onChange={(e) => onAdditionalNotesChange(e.target.value)}
                    onKeyDown={handleFieldKeyDown}
                    rows={1}
                    maxLength={400}
                    disabled={isGenerating}
                    placeholder="Optional extra colors or details..."
                    className="w-full resize-none bg-transparent text-[13px] leading-snug text-[#141414] placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
                  />
                </label>
              </div>
            </div>

            {/* Right Column: STYLES pills + Upload reference + Studio Actions */}
            <div className="flex flex-col justify-between gap-4 min-w-0">
              <div className="flex flex-col gap-2">
                <h2 className="text-xs font-bold tracking-wider uppercase text-[#141414] text-center">
                  STYLES
                </h2>

                <div className="grid grid-cols-2 gap-2">
                  {STUDIO_STYLES.map((style) => {
                    const isActive = selectedStyle === style.id;
                    const isFullSpan =
                      style.id === 'customizable' || style.id === 'feeling_lucky';
                    return (
                      <button
                        key={style.id}
                        type="button"
                        aria-pressed={isActive}
                        disabled={isGenerating}
                        onClick={() => {
                          asmrAudio.playUiClick('pill');
                          onSelectStyle(style.id);
                        }}
                        className={`${isFullSpan ? 'col-span-2' : ''} w-full py-2.5 px-3 rounded-full border border-[#1A1A1A] text-[13px] text-[#141414] transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 disabled:opacity-50 ${
                          isActive
                            ? 'bg-[#9CE023] font-bold ring-2 ring-[#141414] ring-offset-2 ring-offset-white'
                            : 'bg-[#C6EC49] hover:bg-[#b8e534]'
                        }`}
                      >
                        {isActive && <span aria-hidden="true">●</span>}
                        <span>{style.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Controls: Error + Reference Preview + Upload reference + Preview / Print */}
              <div className="mt-auto flex flex-col items-end gap-2.5 pt-2">
                {error && (
                  <p className="w-full text-right text-[11px] text-red-600 leading-tight">
                    {error}
                  </p>
                )}

                {referenceImage && (
                  <div className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 border border-[#1A1A1A] bg-[#fafafa] text-xs text-[#141414]">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={referenceImage.previewUrl}
                        alt="Reference preview"
                        className="w-6 h-6 object-cover border border-zinc-300 shrink-0"
                      />
                      <span className="truncate">{referenceImage.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        asmrAudio.playUiClick('soft');
                        onClearReferenceImage();
                      }}
                      disabled={isGenerating}
                      aria-label="Remove reference image"
                      className="px-1.5 text-zinc-500 hover:text-[#141414] cursor-pointer shrink-0"
                    >
                      ×
                    </button>
                  </div>
                )}

                <input
                  ref={refInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Upload reference image"
                />

                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={() => {
                    asmrAudio.playUiClick('pill');
                    refInputRef.current?.click();
                  }}
                  className={`px-4 py-2 rounded-full border border-[#1A1A1A] text-xs text-[#141414] transition-colors cursor-pointer whitespace-nowrap ${
                    referenceImage
                      ? 'bg-[#B5EFF0] font-semibold hover:bg-[#a3e6e7]'
                      : 'bg-[#f2f2f2] hover:bg-zinc-200'
                  }`}
                >
                  Upload reference
                </button>

                <p className="w-full text-right text-[10px] leading-snug text-zinc-500">
                  By using this feature, you confirm that you have the necessary rights to any
                  content that you upload. Do not generate content that infringes on others&apos;
                  intellectual property or privacy rights. Your use of this generative AI service is
                  subject to our{' '}
                  <a
                    href="https://policies.google.com/terms/generative-ai/use-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-zinc-700"
                  >
                    Prohibited Use Policy
                  </a>
                  . Please note that uploads, including those from Google Workspace, may be used to
                  develop and improve Google products and services in accordance with our{' '}
                  <a
                    href="https://ai.google.dev/gemini-api/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-zinc-700"
                  >
                    terms
                  </a>
                  .
                </p>

                <div className="w-full flex flex-wrap items-center justify-end gap-2 pt-1">
                  {activePreviewSticker && (
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={() => {
                        asmrAudio.playUiClick('pill');
                        void downloadStickerPng(
                          activePreviewSticker.dataUrl,
                          activePreviewSticker.title,
                        );
                      }}
                      title="Save selected sticker as PNG"
                      className="px-3.5 py-2 rounded-full border border-[#1A1A1A] bg-[#f2f2f2] text-xs font-semibold tracking-wide text-[#141414] hover:bg-zinc-200 disabled:opacity-45 cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 12 12"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M6 2V8.5M6 8.5L3.5 6M6 8.5L8.5 6M2 10H10"
                          stroke="currentColor"
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                      <span>SAVE PNG</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isGenerating || !hasCustomInputs}
                    onClick={() => {
                      asmrAudio.playUiClick('pill');
                      onGeneratePreview();
                    }}
                    className="px-4 py-2 rounded-full border border-[#1A1A1A] bg-white text-xs font-semibold tracking-wide text-[#141414] hover:bg-zinc-100 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    {isGenerating ? 'GENERATING...' : 'PREVIEW'}
                  </button>

                  <button
                    type="button"
                    disabled={isGenerating || (!activePreviewSticker && !hasCustomInputs)}
                    onClick={() => {
                      asmrAudio.playUiClick('print');
                      onPrintSticker();
                    }}
                    className="px-4 py-2 rounded-full border border-[#1A1A1A] bg-[#9CE023] text-xs font-bold tracking-wider text-[#141414] hover:bg-[#8ed01b] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    {previewStickers.length > 1 && !isGenerating
                      ? `PRINT OPTION ${selectedPreviewIndex + 1}`
                      : 'PRINT STICKER'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

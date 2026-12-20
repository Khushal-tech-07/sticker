/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackgroundSticker,
  BinnedPaper,
  DOT_IMAGE_SHAPE_OPTIONS,
  DragPayload,
  GeneratedSticker,
  GroundingSource,
  OBJECT_SPECS,
  PlacedSticker,
  PrintedPaper,
  RackSlot,
  ReferenceImagePayload,
  STUDIO_SHAPE_OPTIONS,
  StickerAspectRatio,
  StickerFinish,
  StickerModelId,
  StickerQuality,
  StickerStudioStyleId,
  StickerThinkingLevel,
  StickerToolId,
  StudioConnectionStatus,
  StudioModelDescriptor,
  TargetObjectId,
  TextStickerBgType,
} from './types/sticker';
import {
  prepareGeneratedImageSticker,
  prepareReferenceImage,
  prepareUploadedStickerPng,
  rasterizeDieCutSticker,
} from './utils/stickerRasterizer';
import { PrinterPanel, PrinterPeelState } from './components/PrinterPanel';
import { ObjectSelectorBar } from './components/ObjectSelectorBar';
import { ObjectViewport3D, SurfaceHitInfo } from './components/ObjectViewport3D';
import { PostcardRackViewport } from './components/PostcardRackViewport';
import { PaperBinViewport } from './components/PaperBinViewport';
import { StickerInspectorDock } from './components/StickerInspectorDock';
import { PrintModal } from './components/PrintModal';
import {
  DEFAULT_FALLBACK_MODELS,
  StickerStudioModal,
} from './components/StickerStudioModal';
import { asmrAudio } from './utils/asmrAudio';

function createEmptyRack(): RackSlot[] {
  return Array.from({ length: 16 }, (_, index) => ({
    index,
    tier: Math.floor(index / 4),
    face: index % 4,
    sticker: null,
  }));
}

export default function App() {
  const [activeObjectId, setActiveObjectId] = useState<TargetObjectId>('chromebook');
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [printedPaper, setPrintedPaper] = useState<PrintedPaper | null>(null);
  const [binnedPapers, setBinnedPapers] = useState<BinnedPaper[]>([]);

  const [isStudioOpen, setIsStudioOpen] = useState(false);
  const [studioStyle, setStudioStyle] = useState<StickerStudioStyleId>('customizable');
  const [studioModel, setStudioModel] = useState<StickerModelId>('gemini-nano-banana-3');
  const [aspectRatio, setAspectRatio] = useState<StickerAspectRatio>('1:1');
  const [thinkingLevel, setThinkingLevel] = useState<StickerThinkingLevel>('MINIMAL');
  const [quality, setQuality] = useState<StickerQuality>('2K');
  const [enabledTools, setEnabledTools] = useState<StickerToolId[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<StudioConnectionStatus>({
    connected: false,
    checkedAt: null,
    models: DEFAULT_FALLBACK_MODELS,
    totalApiModelsCount: 0,
  });
  const [isCheckingConnection, setIsCheckingConnection] = useState(false);
  const [stickerText, setStickerText] = useState('');
  const [cardOrObject, setCardOrObject] = useState('CARD');
  const [stickerSubject, setStickerSubject] = useState('');
  const [textBgType, setTextBgType] = useState<TextStickerBgType>('felt_colour');
  const [textBgDetail, setTextBgDetail] = useState('');
  const [customShape, setCustomShape] = useState('');
  const [stickerShape, setStickerShape] = useState<string>(STUDIO_SHAPE_OPTIONS[4]);
  const [dotImageShape, setDotImageShape] = useState<string>(DOT_IMAGE_SHAPE_OPTIONS[0].id);
  const [finishLineColors, setFinishLineColors] = useState<string[]>([
    'vermilion red',
    'flame yellow',
    'electric purple',
  ]);
  const [luckyIncludeText, setLuckyIncludeText] = useState(true);
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [referenceImage, setReferenceImage] = useState<ReferenceImagePayload | null>(null);
  const [studioPreviewCount, setStudioPreviewCount] = useState<1 | 2>(2);
  const [studioPreviewStickers, setStudioPreviewStickers] = useState<GeneratedSticker[]>([]);
  const [selectedPreviewIndex, setSelectedPreviewIndex] = useState(0);
  const [studioPreviewDirty, setStudioPreviewDirty] = useState(false);
  const [isStudioGenerating, setIsStudioGenerating] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);

  const [placedStickers, setPlacedStickers] = useState<PlacedSticker[]>([]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [backgroundStickers, setBackgroundStickers] = useState<BackgroundSticker[]>([]);
  const [selectedBgStickerId, setSelectedBgStickerId] = useState<string | null>(null);
  const [rackSlots, setRackSlots] = useState<RackSlot[]>(createEmptyRack);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [audioPrefs, setAudioPrefs] = useState(() => asmrAudio.getSettings());

  useEffect(() => asmrAudio.subscribeSettings(setAudioPrefs), []);

  // Global pointer drag state across printer -> 3D object / postcard rack / paper bin / background
  const [activeDrag, setActiveDrag] = useState<DragPayload | null>(null);
  const [dragClientPos, setDragClientPos] = useState<{ x: number; y: number } | null>(null);

  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const pendingBgPickupRef = useRef<{ id: string; startX: number; startY: number } | null>(null);
  const lastPeelSoundRef = useRef<{ x: number; y: number; time: number; progress: number }>({
    x: 0,
    y: 0,
    time: 0,
    progress: 0,
  });
  const peelAngleLockedRef = useRef<boolean>(false);
  const activeDragRef = useRef<DragPayload | null>(null);
  activeDragRef.current = activeDrag;

  const objectDropResolverRef = useRef<
    ((clientX: number, clientY: number) => SurfaceHitInfo | null) | null
  >(null);
  const rackDropResolverRef = useRef<
    ((clientX: number, clientY: number) => number | null) | null
  >(null);
  const binDropResolverRef = useRef<
    ((clientX: number, clientY: number) => boolean) | null
  >(null);

  const registerObjectDropResolver = useCallback(
    (resolver: ((clientX: number, clientY: number) => SurfaceHitInfo | null) | null) => {
      objectDropResolverRef.current = resolver;
    },
    [],
  );

  const registerRackDropResolver = useCallback(
    (resolver: ((clientX: number, clientY: number) => number | null) | null) => {
      rackDropResolverRef.current = resolver;
    },
    [],
  );

  const registerBinDropResolver = useCallback(
    (resolver: ((clientX: number, clientY: number) => boolean) | null) => {
      binDropResolverRef.current = resolver;
    },
    [],
  );

  const syncSettingsToModel = useCallback((descriptor: StudioModelDescriptor) => {
    setAspectRatio((prev) =>
      descriptor.supportedAspectRatios.includes(prev) ? prev : '1:1',
    );
    setThinkingLevel((prev) =>
      descriptor.supportedThinkingLevels.includes(prev)
        ? prev
        : descriptor.defaultThinkingLevel,
    );
    setQuality((prev) =>
      descriptor.supportedResolutions.includes(prev)
        ? prev
        : descriptor.defaultResolution ?? descriptor.supportedResolutions[0] ?? '1K',
    );
    setEnabledTools((prev) =>
      prev.filter((tool) => descriptor.supportedTools.includes(tool)),
    );
  }, []);

  const applyModelDefaults = useCallback((descriptor: StudioModelDescriptor) => {
    setAspectRatio('1:1');
    setThinkingLevel(descriptor.defaultThinkingLevel);
    setQuality(
      descriptor.defaultResolution ?? descriptor.supportedResolutions[0] ?? '1K',
    );
    setEnabledTools((prev) =>
      prev.filter((tool) => descriptor.supportedTools.includes(tool)),
    );
  }, []);

  const checkStudioConnection = useCallback(async () => {
    setIsCheckingConnection(true);
    try {
      const response = await fetch('/api/studio/connection', { method: 'POST' });
      const data = (await response.json()) as StudioConnectionStatus;
      const models = Array.isArray(data.models) ? data.models : [];
      setConnectionStatus({
        connected: Boolean(data.connected),
        checkedAt: data.checkedAt ?? Date.now(),
        error: data.error,
        models: models.length > 0 ? models : DEFAULT_FALLBACK_MODELS,
        totalApiModelsCount: data.totalApiModelsCount ?? 0,
      });

      if (models.length > 0) {
        setStudioModel((currentModel) => {
          const matched =
            models.find((m) => m.id === currentModel) ??
            models.find((m) => m.id === 'gemini-nano-banana-3') ??
            models[0];
          syncSettingsToModel(matched);
          return matched.id;
        });
      }
    } catch {
      setConnectionStatus((prev) => ({
        ...prev,
        connected: false,
        checkedAt: Date.now(),
        error: 'Could not connect to the Gemini API server.',
      }));
    } finally {
      setIsCheckingConnection(false);
    }
  }, [syncSettingsToModel]);

  useEffect(() => {
    void checkStudioConnection();
  }, [checkStudioConnection]);

  useEffect(() => {
    if (isStudioOpen) {
      void checkStudioConnection();
    }
  }, [isStudioOpen, checkStudioConnection]);

  const handleSelectStudioModel = useCallback(
    (modelId: StickerModelId) => {
      setStudioModel(modelId);
      setStudioPreviewDirty(true);
      const catalog =
        connectionStatus.models.length > 0
          ? connectionStatus.models
          : DEFAULT_FALLBACK_MODELS;
      const descriptor = catalog.find((m) => m.id === modelId);
      if (descriptor) {
        applyModelDefaults(descriptor);
      }
    },
    [applyModelDefaults, connectionStatus.models],
  );

  const handleToggleTool = useCallback((tool: StickerToolId) => {
    setEnabledTools((prev) => {
      const exists = prev.includes(tool);
      if (exists) {
        return prev.filter((t) => t !== tool);
      }
      if (tool === 'googleMaps') {
        return [...prev.filter((t) => t !== 'googleSearch' && t !== 'urlContext'), 'googleMaps'];
      }
      if (tool === 'googleSearch' || tool === 'urlContext') {
        return [...prev.filter((t) => t !== 'googleMaps'), tool];
      }
      return [...prev, tool];
    });
    setStudioPreviewDirty(true);
  }, []);

  const handleGenerateSticker = useCallback(async () => {
    const trimmed = prompt.trim();
    if (!trimmed || isGenerating) return;

    setIsGenerating(true);
    setError(null);
    asmrAudio.startPrinterProcessing();

    try {
      const response = await fetch('/api/generate-sticker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: trimmed,
          styleMode: 'default',
          model: studioModel,
          aspectRatio,
          thinkingLevel,
          quality,
          tools: enabledTools,
        }),
      });

      const payload = (await response.json()) as {
        title?: string;
        svg?: string;
        imageDataUrl?: string;
        groundingSources?: GroundingSource[];
        error?: string;
      };

      if (!response.ok || (!payload.imageDataUrl && !payload.svg)) {
        throw new Error(payload.error || 'Could not generate sticker.');
      }

      const rasterized = payload.imageDataUrl
        ? await prepareGeneratedImageSticker(payload.imageDataUrl)
        : await rasterizeDieCutSticker(payload.svg!, { shape: 'diecut' });
      const newSticker: GeneratedSticker = {
        id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        prompt: trimmed,
        title: payload.title || trimmed,
        svg: payload.svg ?? '',
        dataUrl: rasterized.dataUrl,
        aspectRatio: rasterized.aspectRatio,
        createdAt: Date.now(),
        groundingSources: payload.groundingSources,
      };

      asmrAudio.stopPrinterProcessing();
      setPrintedPaper({ sticker: newSticker, hasStickerOnSheet: true });
      asmrAudio.playPaperPrint();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sticker generation failed.');
    } finally {
      asmrAudio.stopPrinterProcessing();
      setIsGenerating(false);
    }
  }, [aspectRatio, enabledTools, prompt, isGenerating, quality, studioModel, thinkingLevel]);

  const generateStudioSticker = useCallback(
    async (overrideCount?: 1 | 2): Promise<GeneratedSticker[]> => {
      if (isStudioGenerating) return [];
      if (studioStyle === 'text' && !textBgDetail.trim() && !referenceImage) {
        setStudioError(
          textBgType === 'photo'
            ? 'Please describe what is visible in the photo.'
            : 'Please specify which felt colour to use.',
        );
        return [];
      }

      const countToRequest: 1 | 2 =
        overrideCount === 1 || overrideCount === 2 ? overrideCount : studioPreviewCount;
      setIsStudioGenerating(true);
      setStudioError(null);

      try {
        const effectiveShape =
          studioStyle === 'customizable'
            ? customShape.trim()
            : studioStyle === 'dot_image'
              ? dotImageShape.trim()
              : studioStyle === 'felt_patch' || studioStyle === 'text'
                ? stickerShape.trim()
                : '';
        const effectiveSubject =
          studioStyle === 'customizable' ||
          studioStyle === 'text' ||
          studioStyle === 'finish_line' ||
          studioStyle === 'feeling_lucky'
            ? ''
            : stickerSubject.trim();
        const effectiveText =
          studioStyle === 'felt_patch' ||
          studioStyle === 'dot_image' ||
          studioStyle === 'feeling_lucky'
            ? ''
            : stickerText.trim();
        const effectiveFinishColors =
          studioStyle === 'finish_line' ? finishLineColors : [];

        const response = await fetch('/api/generate-sticker', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: prompt.trim(),
            studioStyle,
            model: studioModel,
            aspectRatio,
            thinkingLevel,
            quality,
            tools: enabledTools,
            previewCount: countToRequest,
            stickerText: effectiveText,
            cardOrObject: studioStyle === 'customizable' ? cardOrObject.trim() : '',
            stickerSubject: effectiveSubject,
            textBgType,
            textBgDetail: studioStyle === 'text' ? textBgDetail.trim() : '',
            stickerShape: effectiveShape,
            finishLineColors: effectiveFinishColors,
            luckyIncludeText,
            additionalNotes: additionalNotes.trim(),
            referenceImage: referenceImage
              ? { mimeType: referenceImage.mimeType, data: referenceImage.data }
              : null,
          }),
        });

        const payload = (await response.json()) as {
          title?: string;
          svg?: string;
          imageDataUrl?: string;
          groundingSources?: GroundingSource[];
          variants?: Array<{
            title?: string;
            svg?: string;
            imageDataUrl?: string;
            groundingSources?: GroundingSource[];
          }>;
          error?: string;
        };

        const rawVariants =
          Array.isArray(payload.variants) && payload.variants.length > 0
            ? payload.variants
            : payload.imageDataUrl || payload.svg
              ? [
                  {
                    title: payload.title,
                    svg: payload.svg,
                    imageDataUrl: payload.imageDataUrl,
                    groundingSources: payload.groundingSources,
                  },
                ]
              : [];

        if (!response.ok || rawVariants.length === 0) {
          throw new Error(payload.error || 'Could not generate sticker.');
        }

        const summaryPrompt =
          [
            effectiveSubject,
            effectiveText,
            studioStyle === 'customizable' ? cardOrObject.trim() : '',
            studioStyle === 'text' ? textBgDetail.trim() : '',
            effectiveShape,
            effectiveFinishColors.join(', '),
            additionalNotes.trim(),
          ]
            .filter(Boolean)
            .join(' · ') ||
          referenceImage?.name ||
          studioStyle.replace(/_/g, ' ');

        const createdStickers = await Promise.all(
          rawVariants.map(async (variant, idx) => {
            const rasterized = variant.imageDataUrl
              ? await prepareGeneratedImageSticker(variant.imageDataUrl)
              : await rasterizeDieCutSticker(variant.svg!, {
                  shape: 'none',
                });

            return {
              id: `stk-studio-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
              prompt: summaryPrompt,
              title: variant.title || payload.title || summaryPrompt || 'Studio Sticker',
              svg: variant.svg ?? '',
              dataUrl: rasterized.dataUrl,
              aspectRatio: rasterized.aspectRatio,
              createdAt: Date.now(),
              groundingSources: variant.groundingSources ?? payload.groundingSources,
            } satisfies GeneratedSticker;
          }),
        );

        setStudioPreviewStickers(createdStickers);
        setSelectedPreviewIndex(0);
        setStudioPreviewDirty(false);
        asmrAudio.playUiClick('soft');
        return createdStickers;
      } catch (err: unknown) {
        setStudioError(err instanceof Error ? err.message : 'Sticker generation failed.');
        return [];
      } finally {
        setIsStudioGenerating(false);
      }
    },
    [
      additionalNotes,
      aspectRatio,
      cardOrObject,
      customShape,
      dotImageShape,
      enabledTools,
      finishLineColors,
      isStudioGenerating,
      luckyIncludeText,
      prompt,
      quality,
      referenceImage,
      stickerShape,
      stickerSubject,
      stickerText,
      studioModel,
      studioPreviewCount,
      studioStyle,
      textBgDetail,
      textBgType,
      thinkingLevel,
    ],
  );

  const handlePrintFromStudio = useCallback(async () => {
    const activePreview =
      studioPreviewStickers[selectedPreviewIndex] ?? studioPreviewStickers[0] ?? null;
    let stickerToPrint = !studioPreviewDirty ? activePreview : null;
    if (!stickerToPrint) {
      const generated = await generateStudioSticker(1);
      stickerToPrint = generated[0] ?? null;
    }
    if (!stickerToPrint) return;

    setIsStudioOpen(false);
    setActiveDrag(null);
    setDragClientPos(null);
    setPrintedPaper({
      sticker: {
        ...stickerToPrint,
        id: `stk-studio-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      },
      hasStickerOnSheet: true,
    });
    asmrAudio.playPaperPrint();
  }, [
    generateStudioSticker,
    selectedPreviewIndex,
    studioPreviewDirty,
    studioPreviewStickers,
  ]);

  const handleSelectReferenceFile = useCallback(async (file: File) => {
    try {
      setStudioError(null);
      const prepared = await prepareReferenceImage(file);
      setReferenceImage(prepared);
      setStudioPreviewDirty(true);
    } catch (err: unknown) {
      setStudioError(err instanceof Error ? err.message : 'Could not load reference image.');
    }
  }, []);

  const handleClearReferenceImage = useCallback(() => {
    setReferenceImage(null);
    setStudioPreviewDirty(true);
  }, []);

  const handleUploadStickerPng = useCallback(async (file: File) => {
    try {
      setError(null);
      const { dataUrl, aspectRatio, title } = await prepareUploadedStickerPng(file);
      const uploadedSticker: GeneratedSticker = {
        id: `stk-png-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        prompt: title,
        title,
        svg: '',
        dataUrl,
        aspectRatio,
        createdAt: Date.now(),
      };
      setActiveDrag(null);
      setDragClientPos(null);
      setPrintedPaper({ sticker: uploadedSticker, hasStickerOnSheet: true });
      asmrAudio.playPaperPrint();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not load PNG sticker.');
    }
  }, []);

  const placeStickerOnHit = useCallback(
    (sticker: GeneratedSticker, hit: SurfaceHitInfo) => {
      const spec = OBJECT_SPECS[activeObjectId];
      const existingCount = placedStickers.filter((s) => s.objectId === activeObjectId).length;
      const newPlaced: PlacedSticker = {
        id: `placed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        stickerId: sticker.id,
        prompt: sticker.prompt,
        title: sticker.title,
        dataUrl: sticker.dataUrl,
        objectId: activeObjectId,
        meshName: hit.meshName,
        localPoint: hit.localPoint,
        localNormal: hit.localNormal,
        sizeMm: spec.defaultStickerMm,
        rotationDeg: ((existingCount % 3) - 1) * 8,
        aspectRatio: sticker.aspectRatio,
        finish: 'glossy',
      };
      setPlacedStickers((prev) => [...prev, newPlaced]);
      setSelectedStickerId(newPlaced.id);
      setSelectedBgStickerId(null);
      asmrAudio.playStickerStick('glossy');
    },
    [activeObjectId, placedStickers],
  );

  const markPrintedSheetEmpty = useCallback((stickerId: string) => {
    setPrintedPaper((curr) =>
      curr && curr.sticker.id === stickerId ? { ...curr, hasStickerOnSheet: false } : curr,
    );
  }, []);

  const handleAddToRackSlot = useCallback(
    (
      sticker: GeneratedSticker,
      targetIndex?: number,
      removeFromSlotIndex?: number,
    ) => {
      setRackSlots((prev) => {
        const next = [...prev];
        if (removeFromSlotIndex !== undefined && next[removeFromSlotIndex]) {
          next[removeFromSlotIndex] = {
            ...next[removeFromSlotIndex],
            sticker: null,
            hasStickerOnSheet: undefined,
          };
        }
        const idx =
          targetIndex !== undefined && !next[targetIndex]?.sticker
            ? targetIndex
            : next.findIndex((s) => s.sticker === null);
        if (idx === -1) return prev;
        // Adding any paper sheet (even a peeled/used one) to the rack restores its sticker ready for reuse
        next[idx] = { ...next[idx], sticker, hasStickerOnSheet: true };
        asmrAudio.playStickerStick();
        return next;
      });
    },
    [],
  );

  const handleThrowPaperToBin = useCallback(
    (paper: PrintedPaper, removeFromSlotIndex?: number) => {
      setBinnedPapers((prev) => [
        ...prev,
        {
          id: `bin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sticker: paper.sticker,
          empty: !paper.hasStickerOnSheet,
        },
      ]);
      setPrintedPaper((curr) => (curr && curr.sticker.id === paper.sticker.id ? null : curr));
      if (removeFromSlotIndex !== undefined) {
        setRackSlots((prev) =>
          prev.map((slot) =>
            slot.index === removeFromSlotIndex
              ? { ...slot, sticker: null, hasStickerOnSheet: undefined }
              : slot,
          ),
        );
      }
      asmrAudio.playPaperToss();
    },
    [],
  );

  const handleClearRack = useCallback(() => {
    setRackSlots(createEmptyRack());
    if (activeDragRef.current?.source === 'rack') {
      activeDragRef.current = null;
      setActiveDrag(null);
      setDragClientPos(null);
    }
    asmrAudio.playPaperToss();
  }, []);

  const handleStartDragStickerFromPrinter = useCallback(
    (
      sticker: GeneratedSticker,
      clientX: number,
      clientY: number,
      grabOrigin: { x: number; y: number },
      angleDeg: number,
    ) => {
      dragStartPosRef.current = { x: clientX, y: clientY };
      lastPeelSoundRef.current = {
        x: clientX,
        y: clientY,
        time: performance.now(),
        progress: 0,
      };
      const offCenter = Math.hypot(0.5 - grabOrigin.x, 0.5 - grabOrigin.y) >= 0.04;
      peelAngleLockedRef.current = offCenter;
      asmrAudio.playStickerPeel();
      const nextDrag: DragPayload = {
        sticker,
        source: 'printer',
        dragKind: 'sticker',
        hasStickerOnSheet: true,
        phase: 'dragging',
        peelProgress: offCenter ? 0.04 : 0.02,
        peelComplete: false,
        grabOrigin,
        peelAngleDeg: angleDeg,
      };
      activeDragRef.current = nextDrag;
      setActiveDrag(nextDrag);
      setDragClientPos({ x: clientX, y: clientY });
    },
    [],
  );

  const handleStartDragPaperFromPrinter = useCallback(
    (paper: PrintedPaper, clientX: number, clientY: number) => {
      dragStartPosRef.current = { x: clientX, y: clientY };
      asmrAudio.playPaperSlide();
      const nextDrag: DragPayload = {
        sticker: paper.sticker,
        source: 'printer',
        dragKind: 'paper',
        hasStickerOnSheet: paper.hasStickerOnSheet,
        phase: 'dragging',
      };
      activeDragRef.current = nextDrag;
      setActiveDrag(nextDrag);
      setDragClientPos({ x: clientX, y: clientY });
    },
    [],
  );

  const handleStartDragFromRack = useCallback(
    (
      sticker: GeneratedSticker,
      slotIndex: number,
      clientX: number,
      clientY: number,
      hasStickerOnSheet: boolean,
    ) => {
      dragStartPosRef.current = { x: clientX, y: clientY };
      if (hasStickerOnSheet) {
        asmrAudio.playStickerPeel();
        const nextDrag: DragPayload = {
          sticker,
          source: 'rack',
          dragKind: 'sticker',
          hasStickerOnSheet: true,
          rackSlotIndex: slotIndex,
          phase: 'dragging',
          peelProgress: 1,
          peelComplete: true,
        };
        activeDragRef.current = nextDrag;
        setActiveDrag(nextDrag);
      } else {
        asmrAudio.playPaperSlide();
        const nextDrag: DragPayload = {
          sticker,
          source: 'rack',
          dragKind: 'paper',
          hasStickerOnSheet: false,
          rackSlotIndex: slotIndex,
          phase: 'dragging',
        };
        activeDragRef.current = nextDrag;
        setActiveDrag(nextDrag);
      }
      setDragClientPos({ x: clientX, y: clientY });
    },
    [],
  );

  const handlePickUpPlacedSticker = useCallback(
    (id: string, clientX?: number, clientY?: number, startAsCarry = false) => {
      const placed = placedStickers.find((s) => s.id === id);
      if (!placed) return;
      const x = clientX ?? window.innerWidth / 2;
      const y = clientY ?? window.innerHeight * 0.65;
      dragStartPosRef.current = { x, y };
      asmrAudio.playStickerPeel();
      setSelectedStickerId(null);
      const nextDrag: DragPayload = {
        sticker: {
          id: placed.stickerId,
          prompt: placed.prompt,
          title: placed.title,
          svg: '',
          dataUrl: placed.dataUrl,
          aspectRatio: placed.aspectRatio,
          createdAt: Date.now(),
        },
        source: 'object',
        dragKind: 'sticker',
        hasStickerOnSheet: true,
        placedStickerId: placed.id,
        placedStickerMeta: {
          sizeMm: placed.sizeMm,
          rotationDeg: placed.rotationDeg,
        },
        phase: startAsCarry ? 'carry' : 'dragging',
        peelProgress: 1,
        peelComplete: true,
      };
      activeDragRef.current = nextDrag;
      setActiveDrag(nextDrag);
      setDragClientPos({ x, y });
    },
    [placedStickers],
  );

  const handleMovePlacedSticker = useCallback((id: string, hit: SurfaceHitInfo) => {
    setPlacedStickers((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              meshName: hit.meshName,
              localPoint: hit.localPoint,
              localNormal: hit.localNormal,
            }
          : item,
      ),
    );
  }, []);

  const handleRemovePlacedSticker = useCallback((id: string) => {
    setPlacedStickers((prev) => prev.filter((item) => item.id !== id));
    setSelectedStickerId((curr) => (curr === id ? null : curr));
  }, []);

  const handleRemoveBgSticker = useCallback((id: string) => {
    setBackgroundStickers((prev) => prev.filter((item) => item.id !== id));
    setSelectedBgStickerId((curr) => (curr === id ? null : curr));
  }, []);

  const handlePickUpBgSticker = useCallback(
    (id: string, clientX?: number, clientY?: number, startAsCarry = false) => {
      const bg = backgroundStickers.find((s) => s.id === id);
      if (!bg) return;
      const x = clientX ?? (bg.xPct / 100) * window.innerWidth;
      const y = clientY ?? (bg.yPct / 100) * window.innerHeight;
      dragStartPosRef.current = { x, y };
      asmrAudio.playStickerPeel();
      setSelectedBgStickerId(null);
      const nextDrag: DragPayload = {
        sticker: {
          id: bg.stickerId,
          prompt: bg.prompt,
          title: bg.title,
          svg: '',
          dataUrl: bg.dataUrl,
          aspectRatio: bg.aspectRatio,
          createdAt: Date.now(),
        },
        source: 'background',
        dragKind: 'sticker',
        hasStickerOnSheet: true,
        backgroundStickerId: bg.id,
        backgroundStickerMeta: {
          sizePx: bg.sizePx,
          rotationDeg: bg.rotationDeg,
        },
        phase: startAsCarry ? 'carry' : 'dragging',
        peelProgress: 1,
        peelComplete: true,
      };
      activeDragRef.current = nextDrag;
      setActiveDrag(nextDrag);
      setDragClientPos({ x, y });
    },
    [backgroundStickers],
  );

  const placeStickerOnBackground = useCallback(
    (sticker: GeneratedSticker, clientX: number, clientY: number, rotationDeg?: number, sizePx?: number) => {
      const xPct = Math.max(3, Math.min(97, (clientX / (window.innerWidth || 1)) * 100));
      const yPct = Math.max(4, Math.min(96, (clientY / (window.innerHeight || 1)) * 100));
      const count = backgroundStickers.length;
      const newBg: BackgroundSticker = {
        id: `bg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        stickerId: sticker.id,
        prompt: sticker.prompt,
        title: sticker.title,
        dataUrl: sticker.dataUrl,
        xPct,
        yPct,
        sizePx: sizePx ?? 96,
        rotationDeg: rotationDeg ?? ((count % 3) - 1) * 7,
        aspectRatio: sticker.aspectRatio,
      };
      setBackgroundStickers((prev) => [...prev, newBg]);
      setSelectedStickerId(null);
      setSelectedBgStickerId(newBg.id);
      asmrAudio.playStickerStick();
    },
    [backgroundStickers.length],
  );

  const moveBgStickerToClient = useCallback((id: string, clientX: number, clientY: number) => {
    const xPct = Math.max(3, Math.min(97, (clientX / (window.innerWidth || 1)) * 100));
    const yPct = Math.max(4, Math.min(96, (clientY / (window.innerHeight || 1)) * 100));
    setBackgroundStickers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, xPct, yPct } : item)),
    );
    setSelectedStickerId(null);
    setSelectedBgStickerId(id);
    asmrAudio.playStickerStick();
  }, []);

  const handleClickPlaceCarriedOnBackground = useCallback(
    (clientX: number, clientY: number) => {
      const current = activeDragRef.current;
      if (!current || current.dragKind !== 'sticker') return;
      if (current.source === 'background' && current.backgroundStickerId) {
        moveBgStickerToClient(current.backgroundStickerId, clientX, clientY);
      } else {
        placeStickerOnBackground(
          current.sticker,
          clientX,
          clientY,
          current.placedStickerMeta?.rotationDeg,
          current.backgroundStickerMeta?.sizePx,
        );
        if (current.source === 'printer') {
          markPrintedSheetEmpty(current.sticker.id);
        } else if (current.source === 'object' && current.placedStickerId) {
          handleRemovePlacedSticker(current.placedStickerId);
        }
      }
      activeDragRef.current = null;
      setActiveDrag(null);
      setDragClientPos(null);
    },
    [
      handleRemovePlacedSticker,
      markPrintedSheetEmpty,
      moveBgStickerToClient,
      placeStickerOnBackground,
    ],
  );

  const handleClickPlaceCarriedSticker = useCallback(
    (hit: SurfaceHitInfo) => {
      if (!activeDrag || activeDrag.dragKind !== 'sticker') return;
      if (activeDrag.source === 'object' && activeDrag.placedStickerId) {
        handleMovePlacedSticker(activeDrag.placedStickerId, hit);
        setSelectedStickerId(activeDrag.placedStickerId);
        setSelectedBgStickerId(null);
        asmrAudio.playStickerStick();
      } else {
        placeStickerOnHit(activeDrag.sticker, hit);
        if (activeDrag.source === 'printer') {
          markPrintedSheetEmpty(activeDrag.sticker.id);
        } else if (activeDrag.source === 'background' && activeDrag.backgroundStickerId) {
          handleRemoveBgSticker(activeDrag.backgroundStickerId);
        }
      }
      activeDragRef.current = null;
      setActiveDrag(null);
      setDragClientPos(null);
    },
    [
      activeDrag,
      handleMovePlacedSticker,
      handleRemoveBgSticker,
      markPrintedSheetEmpty,
      placeStickerOnHit,
    ],
  );

  const handleClickPlaceCarriedOnRack = useCallback(
    (slotIndex: number) => {
      if (!activeDrag) return;
      if (activeDrag.dragKind === 'paper') {
        handleAddToRackSlot(
          activeDrag.sticker,
          slotIndex,
          activeDrag.source === 'rack' ? activeDrag.rackSlotIndex : undefined,
        );
        if (activeDrag.source === 'printer') {
          setPrintedPaper((curr) =>
            curr && curr.sticker.id === activeDrag.sticker.id ? null : curr,
          );
        }
      } else if (activeDrag.source !== 'rack') {
        handleAddToRackSlot(activeDrag.sticker, slotIndex);
        if (activeDrag.source === 'printer') {
          markPrintedSheetEmpty(activeDrag.sticker.id);
        } else if (activeDrag.source === 'object' && activeDrag.placedStickerId) {
          handleRemovePlacedSticker(activeDrag.placedStickerId);
        } else if (activeDrag.source === 'background' && activeDrag.backgroundStickerId) {
          handleRemoveBgSticker(activeDrag.backgroundStickerId);
        }
      }
      activeDragRef.current = null;
      setActiveDrag(null);
      setDragClientPos(null);
    },
    [
      activeDrag,
      handleAddToRackSlot,
      handleRemoveBgSticker,
      handleRemovePlacedSticker,
      markPrintedSheetEmpty,
    ],
  );

  const handleClickDropCarriedToBin = useCallback(() => {
    if (!activeDrag) return;
    if (activeDrag.dragKind === 'paper') {
      handleThrowPaperToBin(
        {
          sticker: activeDrag.sticker,
          hasStickerOnSheet: Boolean(activeDrag.hasStickerOnSheet),
        },
        activeDrag.source === 'rack' ? activeDrag.rackSlotIndex : undefined,
      );
    } else if (activeDrag.source === 'object' && activeDrag.placedStickerId) {
      handleRemovePlacedSticker(activeDrag.placedStickerId);
      asmrAudio.playPaperToss();
    } else if (activeDrag.source === 'background' && activeDrag.backgroundStickerId) {
      handleRemoveBgSticker(activeDrag.backgroundStickerId);
      asmrAudio.playPaperToss();
    }
    activeDragRef.current = null;
    setActiveDrag(null);
    setDragClientPos(null);
  }, [activeDrag, handleRemoveBgSticker, handleRemovePlacedSticker, handleThrowPaperToBin]);

  // Always-mounted global pointer & keyboard tracking so zero drag/peel events drop between frames
  useEffect(() => {
    const clearDrag = () => {
      activeDragRef.current = null;
      setActiveDrag(null);
      setDragClientPos(null);
    };

    const handleMove = (e: PointerEvent) => {
      if (pendingBgPickupRef.current) {
        const pending = pendingBgPickupRef.current;
        if (Math.hypot(e.clientX - pending.startX, e.clientY - pending.startY) > 5) {
          pendingBgPickupRef.current = null;
          handlePickUpBgSticker(pending.id, e.clientX, e.clientY, false);
        }
        return;
      }

      const currentDrag = activeDragRef.current;
      if (!currentDrag) return;

      setDragClientPos({ x: e.clientX, y: e.clientY });

      if (currentDrag.phase === 'carry') {
        return;
      }

      if (
        currentDrag.dragKind === 'sticker' &&
        currentDrag.source === 'printer' &&
        !currentDrag.peelComplete &&
        dragStartPosRef.current
      ) {
        const dx = e.clientX - dragStartPosRef.current.x;
        const dy = e.clientY - dragStartPosRef.current.y;
        const dist = Math.hypot(dx, dy);

        let nextAngleDeg = currentDrag.peelAngleDeg ?? 315;
        if (!peelAngleLockedRef.current && dist >= 6) {
          nextAngleDeg = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI);
          peelAngleLockedRef.current = true;
        }

        const nextProgress =
          !peelAngleLockedRef.current && dist < 6
            ? 0.02
            : Math.min(1, Math.max(0.04, 0.04 + Math.max(0, dist - 1) / 114));

        const now = performance.now();
        const stepDist = Math.hypot(
          e.clientX - lastPeelSoundRef.current.x,
          e.clientY - lastPeelSoundRef.current.y,
        );
        const dtMs = Math.max(8, now - lastPeelSoundRef.current.time);
        const progressDelta = nextProgress - lastPeelSoundRef.current.progress;
        if (nextProgress > 0.02 && (progressDelta >= 0.035 || stepDist >= 4.5) && dtMs >= 26) {
          const speedPxPerSec = (stepDist / dtMs) * 1000;
          const speedNorm = Math.min(1, Math.max(0.15, speedPxPerSec / 650));
          lastPeelSoundRef.current = {
            x: e.clientX,
            y: e.clientY,
            time: now,
            progress: nextProgress,
          };
          asmrAudio.playStickerPeelStep(nextProgress, speedNorm);
        }

        if (nextProgress >= 1) {
          asmrAudio.playStickerPeelRelease();
          markPrintedSheetEmpty(currentDrag.sticker.id);
          const updated: DragPayload = {
            ...currentDrag,
            peelProgress: 1,
            peelComplete: true,
            peelAngleDeg: nextAngleDeg,
          };
          activeDragRef.current = updated;
          setActiveDrag(updated);
        } else {
          const updated: DragPayload = {
            ...currentDrag,
            peelProgress: nextProgress,
            peelAngleDeg: nextAngleDeg,
          };
          activeDragRef.current = updated;
          setActiveDrag(updated);
        }
      }
    };

    const handleUp = (e: PointerEvent) => {
      if (pendingBgPickupRef.current) {
        const clickedBgId = pendingBgPickupRef.current.id;
        pendingBgPickupRef.current = null;
        if (selectedBgStickerId === clickedBgId) {
          handlePickUpBgSticker(clickedBgId, e.clientX, e.clientY, true);
        } else {
          setSelectedStickerId(null);
          setSelectedBgStickerId(clickedBgId);
        }
        return;
      }

      const currentDrag = activeDragRef.current;
      if (!currentDrag || currentDrag.phase === 'carry') return;

      const binHit = binDropResolverRef.current?.(e.clientX, e.clientY) ?? false;
      const rackSlot = rackDropResolverRef.current?.(e.clientX, e.clientY) ?? null;
      const surfaceHit = objectDropResolverRef.current?.(e.clientX, e.clientY) ?? null;

      const dragDist = dragStartPosRef.current
        ? Math.hypot(
            e.clientX - dragStartPosRef.current.x,
            e.clientY - dragStartPosRef.current.y,
          )
        : 999;

      if (currentDrag.dragKind === 'paper') {
        const hasSticker = Boolean(currentDrag.hasStickerOnSheet);
        if (binHit) {
          handleThrowPaperToBin(
            {
              sticker: currentDrag.sticker,
              hasStickerOnSheet: hasSticker,
            },
            currentDrag.source === 'rack' ? currentDrag.rackSlotIndex : undefined,
          );
          clearDrag();
          return;
        }
        if (rackSlot !== null && (currentDrag.source !== 'rack' || dragDist >= 18)) {
          handleAddToRackSlot(
            currentDrag.sticker,
            rackSlot,
            currentDrag.source === 'rack' ? currentDrag.rackSlotIndex : undefined,
          );
          if (currentDrag.source === 'printer') {
            setPrintedPaper((curr) =>
              curr && curr.sticker.id === currentDrag.sticker.id ? null : curr,
            );
          }
          clearDrag();
          return;
        }
        if (hasSticker && surfaceHit && dragDist >= 24) {
          placeStickerOnHit(currentDrag.sticker, surfaceHit);
          markPrintedSheetEmpty(currentDrag.sticker.id);
          clearDrag();
          return;
        }

        // Once picked from the printer or rack, keep the actual paper sheet on the mouse
        // so it travels with you until placed on the bin or rack (or returned/Esc).
        const updated: DragPayload = { ...currentDrag, phase: 'carry' };
        activeDragRef.current = updated;
        setActiveDrag(updated);
        setDragClientPos({ x: e.clientX, y: e.clientY });
        return;
      }

      // Dropping a sticker directly onto a surface or rack slot or bin places/moves it immediately
      if (surfaceHit) {
        if (currentDrag.source === 'object' && currentDrag.placedStickerId) {
          handleMovePlacedSticker(currentDrag.placedStickerId, surfaceHit);
          setSelectedStickerId(currentDrag.placedStickerId);
          setSelectedBgStickerId(null);
          asmrAudio.playStickerStick();
        } else {
          if (currentDrag.source === 'printer' && !currentDrag.peelComplete) {
            asmrAudio.playStickerPeelRelease();
          }
          placeStickerOnHit(currentDrag.sticker, surfaceHit);
          if (currentDrag.source === 'printer') {
            markPrintedSheetEmpty(currentDrag.sticker.id);
          } else if (currentDrag.source === 'background' && currentDrag.backgroundStickerId) {
            handleRemoveBgSticker(currentDrag.backgroundStickerId);
          }
        }
        clearDrag();
        return;
      }

      if (rackSlot !== null && currentDrag.source !== 'rack') {
        handleAddToRackSlot(currentDrag.sticker, rackSlot);
        if (currentDrag.source === 'printer') {
          markPrintedSheetEmpty(currentDrag.sticker.id);
        } else if (currentDrag.source === 'object' && currentDrag.placedStickerId) {
          handleRemovePlacedSticker(currentDrag.placedStickerId);
        } else if (currentDrag.source === 'background' && currentDrag.backgroundStickerId) {
          handleRemoveBgSticker(currentDrag.backgroundStickerId);
        }
        clearDrag();
        return;
      }

      if (binHit) {
        if (currentDrag.source === 'object' && currentDrag.placedStickerId) {
          handleRemovePlacedSticker(currentDrag.placedStickerId);
          asmrAudio.playPaperToss();
          clearDrag();
          return;
        }
        if (currentDrag.source === 'background' && currentDrag.backgroundStickerId) {
          handleRemoveBgSticker(currentDrag.backgroundStickerId);
          asmrAudio.playPaperToss();
          clearDrag();
          return;
        }
      }

      // Dragging an existing background sticker to a new spot on the background drops it directly
      if (currentDrag.source === 'background' && currentDrag.backgroundStickerId && dragDist >= 10) {
        moveBgStickerToClient(currentDrag.backgroundStickerId, e.clientX, e.clientY);
        clearDrag();
        return;
      }

      // If released after peeling off (or pulling meaningfully), keep the sticker on the mouse
      // so the user can rotate the 3D object or click anywhere on the background to place it.
      const finalPeelProgress = currentDrag.peelComplete
        ? 1
        : Math.min(1, Math.max(currentDrag.peelProgress ?? 0, (dragDist - 1) / 114));

      if (
        currentDrag.peelComplete ||
        currentDrag.source === 'rack' ||
        currentDrag.source === 'object' ||
        currentDrag.source === 'background' ||
        finalPeelProgress >= 0.34
      ) {
        if (!currentDrag.peelComplete) {
          asmrAudio.playStickerPeelRelease();
        }
        if (currentDrag.source === 'printer') {
          markPrintedSheetEmpty(currentDrag.sticker.id);
        }
        const updated: DragPayload = {
          ...currentDrag,
          phase: 'carry',
          peelProgress: 1,
          peelComplete: true,
        };
        activeDragRef.current = updated;
        setActiveDrag(updated);
        setDragClientPos({ x: e.clientX, y: e.clientY });
      } else {
        // Short accidental tap/tug settles cleanly back down onto the backing paper
        clearDrag();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeDragRef.current?.phase === 'carry') {
        clearDrag();
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    handleAddToRackSlot,
    handleMovePlacedSticker,
    handlePickUpBgSticker,
    handleRemoveBgSticker,
    handleRemovePlacedSticker,
    handleThrowPaperToBin,
    markPrintedSheetEmpty,
    moveBgStickerToClient,
    placeStickerOnHit,
    selectedBgStickerId,
  ]);

  const handleUpdateStickerSize = useCallback((id: string, sizeMm: number) => {
    setPlacedStickers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, sizeMm } : item)),
    );
  }, []);

  const handleUpdateStickerRotation = useCallback((id: string, rotationDeg: number) => {
    setPlacedStickers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, rotationDeg } : item)),
    );
  }, []);

  const handleUpdateStickerFinish = useCallback((id: string, finish: StickerFinish) => {
    setPlacedStickers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, finish } : item)),
    );
  }, []);

  const handleUpdateBgSize = useCallback((id: string, sizePx: number) => {
    setBackgroundStickers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, sizePx } : item)),
    );
  }, []);

  const handleUpdateBgRotation = useCallback((id: string, rotationDeg: number) => {
    setBackgroundStickers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, rotationDeg } : item)),
    );
  }, []);

  const handleUpdateBgFinish = useCallback((id: string, finish: StickerFinish) => {
    setBackgroundStickers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, finish } : item)),
    );
  }, []);

  const handlePrintPackSticker = useCallback((sticker: GeneratedSticker) => {
    setPrintedPaper({ sticker, hasStickerOnSheet: true });
    asmrAudio.playPaperPrint();
  }, []);

  const handleAddPackToRack = useCallback((stickers: GeneratedSticker[]) => {
    if (stickers.length === 0) return;
    setRackSlots((prev) => {
      const next = [...prev];
      for (const sticker of stickers) {
        const idx = next.findIndex((s) => s.sticker === null);
        if (idx === -1) break;
        next[idx] = { ...next[idx], sticker, hasStickerOnSheet: true };
      }
      return next;
    });
  }, []);

  const handleSelectObject = useCallback((id: TargetObjectId) => {
    asmrAudio.playUiClick('tab');
    setActiveObjectId(id);
    setSelectedStickerId(null);
    setSelectedBgStickerId(null);
  }, []);

  const stickerCounts = useMemo(() => {
    const counts: Record<TargetObjectId, number> = {
      chromebook: 0,
      laptop_lid: 0,
      water_bottle: 0,
      skateboard: 0,
      pixel: 0,
      mouthguard: 0,
    };
    for (const s of placedStickers) {
      counts[s.objectId] += 1;
    }
    return counts;
  }, [placedStickers]);

  const selectedSticker = useMemo(
    () =>
      placedStickers.find(
        (s) => s.id === selectedStickerId && s.objectId === activeObjectId,
      ) ?? null,
    [placedStickers, selectedStickerId, activeObjectId],
  );

  const selectedBgSticker = useMemo(
    () => backgroundStickers.find((s) => s.id === selectedBgStickerId) ?? null,
    [backgroundStickers, selectedBgStickerId],
  );

  const activeObjectCount = stickerCounts[activeObjectId];
  const rackCardCount = useMemo(
    () => rackSlots.filter((s) => s.sticker !== null).length,
    [rackSlots],
  );

  return (
    <div
      data-active-object={activeObjectId}
      data-sticker-count={placedStickers.length}
      className="relative w-full min-h-screen lg:w-screen lg:h-screen overflow-x-hidden overflow-y-auto lg:overflow-hidden bg-[#fafafa] text-[#141414] flex flex-col lg:block"
    >
      {/* Top Row: Brand Lockup (Left), Object Selector (Center), Audio/Haptics + PRINT Button (Right) */}
      <header className="relative z-20 px-3 sm:px-6 pt-3 sm:pt-4 pb-2 flex flex-wrap items-center justify-between gap-x-2.5 gap-y-3 sm:gap-4 bg-[#fafafa]/95 backdrop-blur-sm lg:pointer-events-none lg:absolute lg:top-0 lg:inset-x-0 lg:px-10 lg:pt-5 lg:pb-0 lg:bg-transparent lg:backdrop-blur-none lg:flex-nowrap lg:items-start lg:gap-4">
        {/* Top-Left Title Graphic */}
        <div className="pointer-events-auto select-none order-1 shrink-0 py-0.5">
          <img
            src="/assets/title.png"
            alt="Sticker Clicker"
            className="w-[126px] sm:w-[168px] lg:w-[200px] xl:w-[225px] h-auto object-contain mix-blend-multiply"
          />
        </div>

        {/* Top-Center 3D Object Selector */}
        <div className="pointer-events-auto order-3 w-full flex justify-center sm:order-2 sm:w-auto lg:pt-0.5 min-w-0">
          <ObjectSelectorBar
            activeObjectId={activeObjectId}
            onSelectObject={handleSelectObject}
            stickerCounts={stickerCounts}
          />
        </div>

        {/* Top-Right Sound/Haptics Toggles + Lime PRINT Button */}
        <div className="pointer-events-auto order-2 sm:order-3 lg:pt-1 shrink-0 flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            data-toggle-sound="true"
            aria-pressed={audioPrefs.soundEnabled}
            aria-label={audioPrefs.soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            title={audioPrefs.soundEnabled ? 'Sound effects ON' : 'Sound effects OFF'}
            onClick={() => asmrAudio.toggleSound()}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-[#1A1A1A] flex items-center justify-center transition-colors cursor-pointer ${
              audioPrefs.soundEnabled
                ? 'bg-white text-[#141414] hover:bg-zinc-100'
                : 'bg-zinc-200 text-zinc-500 hover:bg-zinc-300'
            }`}
          >
            {audioPrefs.soundEnabled ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <line x1="23" y1="9" x2="17" y2="15" />
                <line x1="17" y1="9" x2="23" y2="15" />
              </svg>
            )}
          </button>

          <button
            type="button"
            data-toggle-haptics="true"
            aria-pressed={audioPrefs.hapticsEnabled}
            aria-label={audioPrefs.hapticsEnabled ? 'Disable haptic feedback' : 'Enable haptic feedback'}
            title={audioPrefs.hapticsEnabled ? 'Haptics ON' : 'Haptics OFF'}
            onClick={() => asmrAudio.toggleHaptics()}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-[#1A1A1A] flex items-center justify-center transition-colors cursor-pointer ${
              audioPrefs.hapticsEnabled
                ? 'bg-white text-[#141414] hover:bg-zinc-100'
                : 'bg-zinc-200 text-zinc-500 hover:bg-zinc-300'
            }`}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="7" y="4" width="10" height="16" rx="2" />
              {audioPrefs.hapticsEnabled && (
                <>
                  <path d="M3 8.5v7" />
                  <path d="M21 8.5v7" />
                </>
              )}
              {!audioPrefs.hapticsEnabled && <line x1="4" y1="4" x2="20" y2="20" />}
            </svg>
          </button>

          <button
            type="button"
            onClick={() => {
              asmrAudio.playUiClick('print');
              setIsPrintModalOpen(true);
            }}
            className="px-4 sm:px-5 py-2 sm:py-2.5 rounded-xl border border-[#1A1A1A] bg-[#9CE023] text-[#141414] text-xs sm:text-sm font-bold tracking-wider hover:bg-[#8ed01b] transition-colors cursor-pointer whitespace-nowrap"
          >
            PRINT{activeObjectCount > 0 ? ` (${activeObjectCount})` : ''}
          </button>
        </div>
      </header>

      {/* Center 3D Object Viewport (dedicated stage on mobile/tablet; full studio canvas behind floating UI on desktop) */}
      <div className="relative w-full h-[44vh] min-h-[280px] max-h-[480px] shrink-0 lg:absolute lg:inset-0 lg:h-auto lg:min-h-0 lg:max-h-none">
        <ObjectViewport3D
          activeObjectId={activeObjectId}
          placedStickers={placedStickers}
          selectedStickerId={selectedStickerId}
          activeDrag={activeDrag}
          dragClientPos={dragClientPos}
          onSelectSticker={(id) => {
            setSelectedStickerId(id);
            if (id === null) {
              setSelectedBgStickerId(null);
            } else {
              setSelectedBgStickerId(null);
            }
          }}
          onMoveSticker={handleMovePlacedSticker}
          onPickUpPlacedSticker={(id, x, y) => handlePickUpPlacedSticker(id, x, y, true)}
          onClickPlaceCarriedSticker={handleClickPlaceCarriedSticker}
          onClickBackgroundPlace={handleClickPlaceCarriedOnBackground}
          onRegisterDropResolver={registerObjectDropResolver}
        />
      </div>

      {/* Stickers placed directly onto the studio background */}
      <div className="pointer-events-none fixed inset-0 z-[15] overflow-hidden">
        {backgroundStickers.map((bg) => {
          const isLifted =
            activeDrag?.source === 'background' && activeDrag.backgroundStickerId === bg.id;
          if (isLifted) return null;
          const isSelected = selectedBgStickerId === bg.id;
          return (
            <div
              key={bg.id}
              role="button"
              tabIndex={0}
              aria-label={`Background sticker: ${bg.title}`}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.preventDefault();
                if (
                  activeDragRef.current?.phase === 'carry' &&
                  activeDragRef.current?.dragKind === 'sticker'
                ) {
                  handleClickPlaceCarriedOnBackground(e.clientX, e.clientY);
                  return;
                }
                pendingBgPickupRef.current = {
                  id: bg.id,
                  startX: e.clientX,
                  startY: e.clientY,
                };
              }}
              style={{
                left: `${bg.xPct}%`,
                top: `${bg.yPct}%`,
                width: `${bg.sizePx}px`,
                height: `${bg.sizePx}px`,
                transform: `translate(-50%, -50%) rotate(${bg.rotationDeg}deg)`,
              }}
              className={`pointer-events-auto absolute cursor-grab active:cursor-grabbing select-none touch-none transition-transform duration-150 ${
                isSelected ? 'ring-2 ring-[#84cc16] ring-offset-2 ring-offset-[#fafafa] rounded-md' : 'hover:scale-[1.04]'
              }`}
            >
              <img
                src={bg.dataUrl}
                alt={bg.title}
                draggable={false}
                className={`w-full h-full object-contain ${
                  bg.finish === 'matte'
                    ? 'brightness-[0.98] contrast-[0.96]'
                    : bg.finish === 'holographic'
                      ? 'saturate-[1.35] contrast-[1.08] drop-shadow-[0_0_6px_rgba(120,210,255,0.45)]'
                      : bg.finish === 'glitter'
                        ? 'brightness-[1.06] contrast-[1.1] drop-shadow-[0_0_5px_rgba(255,244,200,0.65)]'
                        : 'contrast-[1.04]'
                }`}
              />
            </div>
          );
        })}
      </div>

      {/* Controls Shelf (stacked/side-by-side below 3D stage on mobile/tablet; unboxed via lg:contents on desktop) */}
      <div className="relative z-20 flex flex-col md:flex-row md:items-end md:justify-center gap-6 px-3 sm:px-6 pt-2 pb-10 lg:static lg:contents">
        {/* Left Zone: Wireframe Sticker Printer (raises z-index during peel so extended flap stays on top) */}
        <aside
          className={`pointer-events-auto mx-auto md:mx-0 w-full max-w-[320px] md:w-auto lg:absolute lg:left-6 xl:left-10 lg:bottom-20 xl:bottom-24 ${
            activeDrag?.source === 'printer' && activeDrag?.dragKind === 'sticker' ? 'z-30' : 'z-20'
          }`}
        >
          <PrinterPanel
            prompt={prompt}
            onPromptChange={setPrompt}
            onGenerate={handleGenerateSticker}
            isStudioOpen={isStudioOpen}
            onOpenStudio={() => {
              setStudioError(null);
              setIsStudioOpen(true);
            }}
            onUploadStickerPng={handleUploadStickerPng}
            isGenerating={isGenerating}
            error={error}
            printedPaper={printedPaper}
            isDraggingPaperFromPrinter={Boolean(
              activeDrag &&
                activeDrag.source === 'printer' &&
                activeDrag.dragKind === 'paper',
            )}
            peelState={
              activeDrag &&
              activeDrag.source === 'printer' &&
              activeDrag.dragKind === 'sticker'
                ? ({
                    stickerId: activeDrag.sticker.id,
                    progress: activeDrag.peelProgress ?? 0,
                    complete: Boolean(activeDrag.peelComplete),
                    angleDeg: activeDrag.peelAngleDeg ?? 315,
                  } satisfies PrinterPeelState)
                : null
            }
            onStartDragSticker={handleStartDragStickerFromPrinter}
            onStartDragPaper={handleStartDragPaperFromPrinter}
            onReturnPaperToPrinter={() => {
              asmrAudio.playPaperSlide();
              setActiveDrag(null);
              setDragClientPos(null);
            }}
          />
        </aside>

        {/* Right Zones Group (side-by-side on mobile/tablet; unboxed via lg:contents on desktop) */}
        <div className="flex items-end justify-center gap-4 w-full md:w-auto lg:contents">
          {/* Paper Bin Column */}
          <div className="flex flex-col items-center lg:contents">
            {/* Small Wire Paper Bin right next to the Postcard Rack */}
            <aside className="pointer-events-auto w-[96px] h-[118px] lg:absolute lg:right-[214px] xl:right-[272px] lg:bottom-20 xl:bottom-24 lg:z-20 lg:w-[96px] xl:w-[120px] lg:h-[118px] xl:h-[144px]">
              <PaperBinViewport
                binnedPapers={binnedPapers}
                activeDrag={activeDrag}
                dragClientPos={dragClientPos}
                onClickDropCarriedToBin={handleClickDropCarriedToBin}
                onRegisterBinDropResolver={registerBinDropResolver}
              />
            </aside>

            {/* Paper Bin label aligned on the same bottom baseline */}
            <div className="pointer-events-none w-[96px] flex justify-center mt-1 lg:mt-0 lg:absolute lg:bottom-5 lg:right-[214px] xl:right-[272px] lg:z-20 xl:w-[120px]">
              <span className="text-xs leading-4 text-zinc-500 tracking-wide whitespace-nowrap py-1">
                PAPER BIN{binnedPapers.length > 0 ? ` · ${binnedPapers.length}` : ''}
              </span>
            </div>
          </div>

          {/* Postcard Rack Column */}
          <div className="flex flex-col items-center lg:contents">
            {/* Right Zone: Low-Poly Spinning Postcard Rack */}
            <aside className="pointer-events-auto w-[196px] sm:w-[205px] h-[300px] sm:h-[340px] lg:absolute lg:right-3 xl:right-8 lg:bottom-20 xl:bottom-24 lg:z-20 lg:w-[205px] xl:w-[255px] lg:h-[340px] xl:h-[420px]">
              <PostcardRackViewport
                slots={rackSlots}
                activeDrag={activeDrag}
                dragClientPos={dragClientPos}
                onStartDragFromRack={handleStartDragFromRack}
                onClickPlaceCarriedOnRack={handleClickPlaceCarriedOnRack}
                onRegisterRackDropResolver={registerRackDropResolver}
              />
            </aside>

            {/* Postcard Rack label + Clear button aligned on the same bottom baseline */}
            <div className="pointer-events-none w-[196px] sm:w-[205px] flex items-center justify-center gap-2 mt-1 lg:mt-0 lg:absolute lg:bottom-5 lg:right-3 xl:right-8 lg:z-20 xl:w-[255px]">
              <span className="text-xs leading-4 text-zinc-500 tracking-wide whitespace-nowrap py-1">
                POSTCARD RACK · {rackCardCount}/16
              </span>
              {rackCardCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearRack}
                  title="Clear all cards from the postcard rack"
                  className="pointer-events-auto px-2 py-0.5 rounded-full border border-[#1A1A1A] bg-white text-[10px] font-semibold tracking-wide text-[#141414] hover:bg-red-50 hover:border-red-400 hover:text-red-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  CLEAR
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-Center Sticker Scale/Rotate Inspector */}
      <div className="pointer-events-none fixed bottom-3 lg:absolute lg:bottom-5 left-1/2 -translate-x-1/2 z-30 lg:z-20 max-w-[94vw] lg:max-w-[92vw]">
        <StickerInspectorDock
          activeObjectId={activeObjectId}
          selectedSticker={selectedSticker}
          selectedBgSticker={selectedBgSticker}
          onUpdateSize={handleUpdateStickerSize}
          onUpdateRotation={handleUpdateStickerRotation}
          onUpdateFinish={handleUpdateStickerFinish}
          onUpdateBgSize={handleUpdateBgSize}
          onUpdateBgRotation={handleUpdateBgRotation}
          onUpdateBgFinish={handleUpdateBgFinish}
          onPickUpSticker={(id, x, y) => handlePickUpPlacedSticker(id, x, y, true)}
          onPickUpBgSticker={(id, x, y) => handlePickUpBgSticker(id, x, y, true)}
          onRemoveSticker={handleRemovePlacedSticker}
          onRemoveBgSticker={handleRemoveBgSticker}
          onDeselect={() => {
            setSelectedStickerId(null);
            setSelectedBgStickerId(null);
          }}
        />
      </div>

      {/* Floating Drag Ghost under Pointer (only render sticker ghost once peeled free onto mouse) */}
      {activeDrag &&
        dragClientPos &&
        !(
          activeDrag.dragKind === 'sticker' &&
          activeDrag.source === 'printer' &&
          !activeDrag.peelComplete
        ) && (
          <div
            className={`fixed top-0 left-0 pointer-events-none z-50 ${
              activeDrag.dragKind === 'paper' ? 'w-36 h-36' : 'w-24 h-24'
            }`}
            style={{
              transform:
                activeDrag.dragKind === 'paper'
                  ? `translate3d(${dragClientPos.x - 72}px, ${dragClientPos.y - 72}px, 0)`
                  : `translate3d(${dragClientPos.x - 48}px, ${dragClientPos.y - 48}px, 0)`,
            }}
          >
            {activeDrag.dragKind === 'paper' ? (
              <div className="w-full h-full bg-white border border-[#1A1A1A] shadow-[0_12px_22px_rgba(0,0,0,0.2)] relative flex items-center justify-center p-2.5 rotate-[-4deg]">
                {activeDrag.hasStickerOnSheet ? (
                  <img
                    src={activeDrag.sticker.dataUrl}
                    alt=""
                    className="w-[74%] h-[74%] object-contain"
                  />
                ) : (
                  <div
                    className="w-[74%] h-[74%]"
                    style={{
                      WebkitMaskImage: `url(${activeDrag.sticker.dataUrl})`,
                      maskImage: `url(${activeDrag.sticker.dataUrl})`,
                      WebkitMaskSize: 'contain',
                      maskSize: 'contain',
                      WebkitMaskRepeat: 'no-repeat',
                      maskRepeat: 'no-repeat',
                      WebkitMaskPosition: 'center',
                      maskPosition: 'center',
                      background:
                        'linear-gradient(135deg, rgba(229,231,235,0.75) 0%, rgba(244,244,246,0.92) 50%, rgba(224,227,232,0.72) 100%)',
                    }}
                  />
                )}
              </div>
            ) : (
              <img
                src={activeDrag.sticker.dataUrl}
                alt=""
                style={{
                  opacity: activeDrag.phase === 'carry' ? 0.9 : 0.96,
                  transform: 'rotate(-5deg) scale(1.06)',
                }}
                className="w-full h-full object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.24)]"
              />
            )}
          </div>
        )}

      {/* Centered Sticker Studio Modal */}
      <StickerStudioModal
        isOpen={isStudioOpen}
        onClose={() => setIsStudioOpen(false)}
        selectedStyle={studioStyle}
        onSelectStyle={(style) => {
          setStudioStyle(style);
          setStudioPreviewDirty(true);
        }}
        selectedModel={studioModel}
        onSelectModel={handleSelectStudioModel}
        aspectRatio={aspectRatio}
        onSelectAspectRatio={(ratio) => {
          setAspectRatio(ratio);
          setStudioPreviewDirty(true);
        }}
        thinkingLevel={thinkingLevel}
        onSelectThinkingLevel={(lvl) => {
          setThinkingLevel(lvl);
          setStudioPreviewDirty(true);
        }}
        quality={quality}
        onSelectQuality={(q) => {
          setQuality(q);
          setStudioPreviewDirty(true);
        }}
        enabledTools={enabledTools}
        onToggleTool={handleToggleTool}
        connectionStatus={connectionStatus}
        isCheckingConnection={isCheckingConnection}
        onCheckConnection={checkStudioConnection}
        stickerText={stickerText}
        onStickerTextChange={(val) => {
          setStickerText(val);
          setStudioPreviewDirty(true);
        }}
        cardOrObject={cardOrObject}
        onCardOrObjectChange={(val) => {
          setCardOrObject(val);
          setStudioPreviewDirty(true);
        }}
        stickerSubject={stickerSubject}
        onStickerSubjectChange={(val) => {
          setStickerSubject(val);
          setStudioPreviewDirty(true);
        }}
        textBgType={textBgType}
        onTextBgTypeChange={(val) => {
          setTextBgType(val);
          setStudioPreviewDirty(true);
        }}
        textBgDetail={textBgDetail}
        onTextBgDetailChange={(val) => {
          setTextBgDetail(val);
          setStudioPreviewDirty(true);
        }}
        customShape={customShape}
        onCustomShapeChange={(val) => {
          setCustomShape(val);
          setStudioPreviewDirty(true);
        }}
        stickerShape={stickerShape}
        onStickerShapeChange={(val) => {
          setStickerShape(val);
          setStudioPreviewDirty(true);
        }}
        dotImageShape={dotImageShape}
        onDotImageShapeChange={(val) => {
          setDotImageShape(val);
          setStudioPreviewDirty(true);
        }}
        finishLineColors={finishLineColors}
        onToggleFinishLineColor={(colorId) => {
          setFinishLineColors((prev) => {
            if (prev.includes(colorId)) {
              return prev.filter((c) => c !== colorId);
            }
            if (prev.length >= 3) {
              return [...prev.slice(1), colorId];
            }
            return [...prev, colorId];
          });
          setStudioPreviewDirty(true);
        }}
        luckyIncludeText={luckyIncludeText}
        onLuckyIncludeTextChange={(val) => {
          setLuckyIncludeText(val);
          setStudioPreviewDirty(true);
        }}
        additionalNotes={additionalNotes}
        onAdditionalNotesChange={(val) => {
          setAdditionalNotes(val);
          setStudioPreviewDirty(true);
        }}
        referenceImage={referenceImage}
        onSelectReferenceFile={handleSelectReferenceFile}
        onClearReferenceImage={handleClearReferenceImage}
        previewCount={studioPreviewCount}
        onSelectPreviewCount={setStudioPreviewCount}
        previewStickers={studioPreviewStickers}
        selectedPreviewIndex={selectedPreviewIndex}
        onSelectPreviewIndex={setSelectedPreviewIndex}
        isGenerating={isStudioGenerating}
        error={studioError}
        onGeneratePreview={() => {
          void generateStudioSticker();
        }}
        onPrintSticker={handlePrintFromStudio}
        onPrintPackSticker={handlePrintPackSticker}
        onAddPackToRack={handleAddPackToRack}
      />

      {/* Real-Scale A4 Print Preview & Export Modal */}
      <PrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        activeObjectId={activeObjectId}
        placedStickers={placedStickers}
      />
    </div>
  );
}

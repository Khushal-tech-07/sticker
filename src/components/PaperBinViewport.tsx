/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BinnedPaper, DragPayload } from '../types/sticker';
import { buildWireBinModel } from '../three/models';
import { createContactShadowTexture } from '../three/proceduralTextures';
import { detectSoftwareWebGL, loadDataUrlTexture } from '../three/webglUtils';
import { asmrAudio } from '../utils/asmrAudio';

interface PaperBinViewportProps {
  binnedPapers: BinnedPaper[];
  activeDrag: DragPayload | null;
  dragClientPos: { x: number; y: number } | null;
  onClickDropCarriedToBin: () => void;
  onRegisterBinDropResolver: (
    resolver: ((clientX: number, clientY: number) => boolean) | null,
  ) => void;
}

function createEmptyOutlineTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(161, 161, 170, 0.65)';
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.roundRect(18, 18, 92, 92, 18);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const PaperBinViewport: React.FC<PaperBinViewportProps> = ({
  binnedPapers,
  activeDrag,
  dragClientPos,
  onClickDropCarriedToBin,
  onRegisterBinDropResolver,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const activeDragRef = useRef(activeDrag);
  activeDragRef.current = activeDrag;
  const onClickDropBinRef = useRef(onClickDropCarriedToBin);
  onClickDropBinRef.current = onClickDropCarriedToBin;

  const binStateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    binRoot: THREE.Group;
    insideAnchor: THREE.Group;
    dropMesh: THREE.Mesh;
    paperGroups: Map<string, { group: THREE.Group; dropProgress: number; targetY: number }>;
    textureCache: Map<string, THREE.Texture>;
    emptyOutlineTex: THREE.CanvasTexture;
    maxAnisotropy: number;
    isDragHovering: boolean;
    wiggleAmp: number;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 124;
    const height = container.clientHeight || 144;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 40);
    camera.position.set(0, 1.92, 3.25);
    camera.lookAt(0, 0.62, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xffffff, 0xd4d4d8, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.25);
    keyLight.position.set(2.5, 5, 3.5);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.7);
    rimLight.position.set(-3, 3.5, -2.5);
    scene.add(rimLight);

    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(1.32, 1.32);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = -0.01;
    scene.add(shadowPlane);

    const built = buildWireBinModel();
    scene.add(built.group);

    const emptyOutlineTex = createEmptyOutlineTexture();
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    binStateRef.current = {
      scene,
      camera,
      renderer,
      binRoot: built.binRoot,
      insideAnchor: built.insideAnchor,
      dropMesh: built.dropMesh,
      paperGroups: new Map(),
      textureCache: new Map(),
      emptyOutlineTex,
      maxAnisotropy,
      isDragHovering: false,
      wiggleAmp: 0,
    };

    const isClientOverBin = (clientX: number, clientY: number): boolean => {
      const rect = renderer.domElement.getBoundingClientRect();
      const pad = 14;
      return (
        clientX >= rect.left - pad &&
        clientX <= rect.right + pad &&
        clientY >= rect.top - pad &&
        clientY <= rect.bottom + pad
      );
    };

    onRegisterBinDropResolver(isClientOverBin);

    const handlePointerDown = () => {
      if (activeDragRef.current?.phase === 'carry') {
        onClickDropBinRef.current();
        return;
      }
      if (binStateRef.current) {
        binStateRef.current.wiggleAmp = 0.08;
      }
      asmrAudio.playRackTouch();
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);

    let frameId = 0;
    let lastTime = performance.now();
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const state = binStateRef.current;
      if (!state) return;

      const now = performance.now();
      const delta = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      // Subtle hover glow & scale when dragging paper over bin
      const targetScale = state.isDragHovering ? 1.07 : 1.0;
      const nextScale = THREE.MathUtils.damp(state.binRoot.scale.x, targetScale, 12, delta);
      state.binRoot.scale.setScalar(nextScale);

      const dropMat = state.dropMesh.material as THREE.MeshBasicMaterial;
      const targetDropOpacity = state.isDragHovering ? 0.18 : 0;
      dropMat.opacity = THREE.MathUtils.damp(dropMat.opacity, targetDropOpacity, 12, delta);

      // Gentle basket wiggle on paper drop or tap
      if (state.wiggleAmp > 0.001) {
        state.wiggleAmp = THREE.MathUtils.damp(state.wiggleAmp, 0, 7, delta);
        state.binRoot.rotation.z = Math.sin(now * 0.028) * state.wiggleAmp;
      } else if (state.binRoot.rotation.z !== 0) {
        state.binRoot.rotation.z = 0;
      }

      // Drop-in animation for freshly tossed paper sheets
      state.paperGroups.forEach((entry) => {
        if (entry.dropProgress < 1) {
          entry.dropProgress = Math.min(1, entry.dropProgress + delta * 3.8);
          const t = entry.dropProgress;
          const easeOut = 1 - Math.pow(1 - t, 3);
          entry.group.position.y = THREE.MathUtils.lerp(1.25, entry.targetY, easeOut);
          entry.group.scale.setScalar(THREE.MathUtils.lerp(0.85, 1, easeOut));
        }
      });

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      onRegisterBinDropResolver(null);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);

      const state = binStateRef.current;
      if (state) {
        state.textureCache.forEach((t) => t.dispose());
        state.textureCache.clear();
        state.emptyOutlineTex.dispose();
        state.paperGroups.forEach((entry) => {
          entry.group.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              m.geometry.dispose();
              (m.material as THREE.Material).dispose();
            }
          });
        });
      }

      built.disposables.geometries.forEach((g) => g.dispose());
      built.disposables.materials.forEach((m) => m.dispose());
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      binStateRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync binned paper sheets resting inside the wire basket
  useEffect(() => {
    const state = binStateRef.current;
    if (!state) return;

    const activeIds = new Set(binnedPapers.map((p) => p.id));
    state.paperGroups.forEach((entry, id) => {
      if (!activeIds.has(id)) {
        state.insideAnchor.remove(entry.group);
        entry.group.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            const m = c as THREE.Mesh;
            m.geometry.dispose();
            (m.material as THREE.Material).dispose();
          }
        });
        state.paperGroups.delete(id);
      }
    });

    binnedPapers.forEach((paper, idx) => {
      if (state.paperGroups.has(paper.id)) return;

      const cardGroup = new THREE.Group();

      // White paper backing sheet (slightly tilted/curled resting inside the bin)
      const backingGeo = new THREE.BoxGeometry(0.46, 0.5, 0.012);
      const backingMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.01,
      });
      const backingMesh = new THREE.Mesh(backingGeo, backingMat);
      cardGroup.add(backingMesh);

      let tex = state.textureCache.get(paper.sticker.dataUrl);
      if (!tex) {
        tex = loadDataUrlTexture(paper.sticker.dataUrl, state.maxAnisotropy, () => {});
        state.textureCache.set(paper.sticker.dataUrl, tex);
      }

      if (paper.empty) {
        // Subtle matte silicone-liner silhouette indicating the main sticker was peeled off
        const outlineGeo = new THREE.PlaneGeometry(0.34, 0.34);
        const outlineMat = new THREE.MeshBasicMaterial({
          map: tex,
          color: 0xd4d4d8,
          transparent: true,
          opacity: 0.24,
          alphaTest: 0.05,
          side: THREE.DoubleSide,
        });
        const outlineMesh = new THREE.Mesh(outlineGeo, outlineMat);
        outlineMesh.position.set(0, -0.01, 0.008);
        cardGroup.add(outlineMesh);
      } else {
        const artGeo = new THREE.PlaneGeometry(0.34, 0.34);
        const artMat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.05,
          side: THREE.DoubleSide,
        });
        const artMesh = new THREE.Mesh(artGeo, artMat);
        artMesh.position.set(0, -0.01, 0.008);
        cardGroup.add(artMesh);
      }

      // Arrange naturally inside the basket so sheets layer nicely without sticking out the bottom
      const layerIdx = idx % 8;
      const angle = idx * 1.15 - 0.35;
      const radial = 0.08 + (layerIdx % 3) * 0.04;
      const targetY = 0.3 + Math.min(idx, 10) * 0.045;

      cardGroup.position.set(Math.cos(angle) * radial, 1.25, Math.sin(angle) * radial);
      cardGroup.rotation.set(
        -0.55 + ((idx % 3) - 1) * 0.22,
        angle + 0.4,
        ((idx % 5) - 2) * 0.16,
      );

      state.insideAnchor.add(cardGroup);
      state.paperGroups.set(paper.id, {
        group: cardGroup,
        dropProgress: 0,
        targetY,
      });
      state.wiggleAmp = 0.095;
    });
  }, [binnedPapers]);

  // Update drag-hover highlight over bin
  useEffect(() => {
    const state = binStateRef.current;
    if (!state) return;

    if (!activeDrag || activeDrag.dragKind !== 'paper' || !dragClientPos) {
      state.isDragHovering = false;
      return;
    }

    const rect = state.renderer.domElement.getBoundingClientRect();
    const pad = 14;
    state.isDragHovering =
      dragClientPos.x >= rect.left - pad &&
      dragClientPos.x <= rect.right + pad &&
      dragClientPos.y >= rect.top - pad &&
      dragClientPos.y <= rect.bottom + pad;
  }, [activeDrag, dragClientPos]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full select-none cursor-pointer"
      aria-label="3D Wire Paper Bin"
      title="Paper bin — drag empty or unwanted sheets here"
    />
  );
};

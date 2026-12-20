/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DragPayload, GeneratedSticker, RackSlot } from '../types/sticker';
import { buildPostcardRackModel, RackSlotAnchor } from '../three/models';
import { createContactShadowTexture } from '../three/proceduralTextures';
import { detectSoftwareWebGL, loadDataUrlTexture } from '../three/webglUtils';
import { asmrAudio } from '../utils/asmrAudio';

interface PostcardRackViewportProps {
  slots: RackSlot[];
  activeDrag: DragPayload | null;
  dragClientPos: { x: number; y: number } | null;
  onStartDragFromRack: (
    sticker: GeneratedSticker,
    slotIndex: number,
    clientX: number,
    clientY: number,
    hasStickerOnSheet: boolean,
  ) => void;
  onClickPlaceCarriedOnRack: (slotIndex: number) => void;
  onRegisterRackDropResolver: (
    resolver: ((clientX: number, clientY: number) => number | null) | null,
  ) => void;
}

const _mouse = new THREE.Vector2();

export const PostcardRackViewport: React.FC<PostcardRackViewportProps> = ({
  slots,
  activeDrag,
  dragClientPos,
  onStartDragFromRack,
  onClickPlaceCarriedOnRack,
  onRegisterRackDropResolver,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const activeDragRef = useRef(activeDrag);
  activeDragRef.current = activeDrag;
  const onStartDragRef = useRef(onStartDragFromRack);
  onStartDragRef.current = onStartDragFromRack;
  const onClickPlaceRackRef = useRef(onClickPlaceCarriedOnRack);
  onClickPlaceRackRef.current = onClickPlaceCarriedOnRack;

  const rackStateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    turntable: THREE.Group;
    slotAnchors: RackSlotAnchor[];
    cardMeshes: Map<
      number,
      { group: THREE.Group; stickerId: string; hasStickerOnSheet: boolean; popProgress: number }
    >;
    textureCache: Map<string, THREE.Texture>;
    maxAnisotropy: number;
    hoveredEmptySlot: number | null;
    isPointerHovering: boolean;
    spinVelocity: number;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 260;
    const height = container.clientHeight || 420;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(32, width / height, 0.1, 50);
    camera.position.set(0, 2.75, 8.4);
    camera.lookAt(0, 2.1, 0);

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
    keyLight.position.set(3, 6, 4);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.7);
    rimLight.position.set(-4, 4, -3);
    scene.add(rimLight);

    // Contact shadow below pedestal
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(2.1, 2.1);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = -0.01;
    scene.add(shadowPlane);

    const built = buildPostcardRackModel();
    scene.add(built.group);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    rackStateRef.current = {
      scene,
      camera,
      renderer,
      turntable: built.turntable,
      slotAnchors: built.slotAnchors,
      cardMeshes: new Map(),
      textureCache: new Map(),
      maxAnisotropy,
      hoveredEmptySlot: null,
      isPointerHovering: false,
      spinVelocity: 0.36,
    };

    const raycaster = new THREE.Raycaster();

    const resolveRackSlotAtClient = (clientX: number, clientY: number): number | null => {
      const state = rackStateRef.current;
      if (!state) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }

      _mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouse, camera);

      const hitMeshes = state.slotAnchors.map((s) => s.hitMesh);
      const hits = raycaster.intersectObjects(hitMeshes, false);

      for (const h of hits) {
        const idx = h.object.userData.rackSlotIndex as number | undefined;
        if (idx !== undefined && !slotsRef.current[idx]?.sticker) {
          return idx;
        }
      }

      // Fallback: if dropped anywhere inside rack viewport, pick first available empty slot
      const firstEmpty = slotsRef.current.find((s) => s.sticker === null);
      return firstEmpty ? firstEmpty.index : null;
    };

    onRegisterRackDropResolver(resolveRackSlotAtClient);

    let spinDragging = false;
    let lastPointerX = 0;
    let rackPointerDownPos = { x: 0, y: 0 };

    const handlePointerDown = (e: PointerEvent) => {
      const state = rackStateRef.current;
      if (!state) return;
      rackPointerDownPos = { x: e.clientX, y: e.clientY };

      const isCarrying = activeDragRef.current?.phase === 'carry';

      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouse, camera);

      if (!isCarrying) {
        const hitMeshes = state.slotAnchors.map((s) => s.hitMesh);
        const hits = raycaster.intersectObjects(hitMeshes, false);
        for (const h of hits) {
          const idx = h.object.userData.rackSlotIndex as number | undefined;
          if (idx !== undefined) {
            const slot = slotsRef.current[idx];
            if (slot?.sticker) {
              onStartDragRef.current(
                slot.sticker,
                idx,
                e.clientX,
                e.clientY,
                slot.hasStickerOnSheet !== false,
              );
              return;
            }
          }
        }
      }

      spinDragging = true;
      lastPointerX = e.clientX;
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = 'grabbing';
      asmrAudio.playRackTouch();
    };

    const handlePointerMove = (e: PointerEvent) => {
      const state = rackStateRef.current;
      if (!state) return;

      if (spinDragging) {
        const dx = e.clientX - lastPointerX;
        lastPointerX = e.clientX;
        state.turntable.rotation.y += dx * 0.012;
        if (Math.abs(dx) > 1.5) {
          asmrAudio.playRackSpinTick();
        }
        return;
      }

      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouse, camera);
      const hitMeshes = state.slotAnchors.map((s) => s.hitMesh);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      const overPopulated = hits.some((h) => {
        const idx = h.object.userData.rackSlotIndex as number | undefined;
        return idx !== undefined && Boolean(slotsRef.current[idx]?.sticker);
      });
      renderer.domElement.style.cursor = overPopulated ? 'grab' : 'ew-resize';
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (spinDragging) {
        spinDragging = false;
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
        renderer.domElement.style.cursor = 'ew-resize';

        if (
          activeDragRef.current?.phase === 'carry' &&
          Math.hypot(e.clientX - rackPointerDownPos.x, e.clientY - rackPointerDownPos.y) <= 5
        ) {
          const slotIdx = resolveRackSlotAtClient(e.clientX, e.clientY);
          if (slotIdx !== null) {
            onClickPlaceRackRef.current(slotIdx);
          }
        }
      }
    };

    const handlePointerEnter = () => {
      if (rackStateRef.current) rackStateRef.current.isPointerHovering = true;
    };
    const handlePointerLeave = () => {
      if (rackStateRef.current) rackStateRef.current.isPointerHovering = false;
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerenter', handlePointerEnter);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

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
      const state = rackStateRef.current;
      if (!state) return;

      const now = performance.now();
      const delta = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      // Pause/slow gentle spin when hovering or dragging over the rack
      const targetSpeed =
        spinDragging || state.isPointerHovering || activeDragRef.current ? 0.04 : 0.34;
      state.spinVelocity = THREE.MathUtils.damp(state.spinVelocity, targetSpeed, 6, delta);
      state.turntable.rotation.y += delta * state.spinVelocity;

      // Animate popped-in card spring scales
      state.cardMeshes.forEach((entry) => {
        if (entry.popProgress < 1) {
          entry.popProgress = Math.min(1, entry.popProgress + delta * 4.5);
          const t = entry.popProgress;
          const overshoot = 1 + Math.sin(t * Math.PI) * 0.14 * (1 - t);
          const scale = THREE.MathUtils.lerp(0.25, 1, t) * overshoot;
          entry.group.scale.setScalar(scale);
        }
      });

      // Highlight hovered empty slot during drag
      state.slotAnchors.forEach((anchor) => {
        const hitMat = anchor.hitMesh.material as THREE.MeshBasicMaterial;
        const isHighlighted =
          activeDragRef.current !== null && state.hoveredEmptySlot === anchor.index;
        const targetOpacity = isHighlighted ? 0.28 : 0;
        if (Math.abs(hitMat.opacity - targetOpacity) > 0.01) {
          hitMat.opacity = targetOpacity;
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
      onRegisterRackDropResolver(null);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerenter', handlePointerEnter);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);

      const state = rackStateRef.current;
      if (state) {
        state.textureCache.forEach((t) => t.dispose());
        state.textureCache.clear();
        state.cardMeshes.forEach((entry) => {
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
      rackStateRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync rack slot sticker cards
  useEffect(() => {
    const state = rackStateRef.current;
    if (!state) return;

    for (const slot of slots) {
      const existing = state.cardMeshes.get(slot.index);
      const anchor = state.slotAnchors[slot.index]?.anchor;
      if (!anchor) continue;

      if (!slot.sticker) {
        if (existing) {
          anchor.remove(existing.group);
          existing.group.traverse((c) => {
            if ((c as THREE.Mesh).isMesh) {
              const m = c as THREE.Mesh;
              m.geometry.dispose();
              (m.material as THREE.Material).dispose();
            }
          });
          state.cardMeshes.delete(slot.index);
        }
        continue;
      }

      const hasSticker = slot.hasStickerOnSheet !== false;

      if (existing && existing.stickerId === slot.sticker.id && existing.hasStickerOnSheet === hasSticker) {
        continue;
      }

      if (existing) {
        anchor.remove(existing.group);
        existing.group.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            const m = c as THREE.Mesh;
            m.geometry.dispose();
            (m.material as THREE.Material).dispose();
          }
        });
        state.cardMeshes.delete(slot.index);
      }

      const cardGroup = new THREE.Group();

      // White postcard backing sheet
      const backingGeo = new THREE.BoxGeometry(0.48, 0.52, 0.015);
      const backingMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.02,
      });
      const backingMesh = new THREE.Mesh(backingGeo, backingMat);
      cardGroup.add(backingMesh);

      // Sticker texture on front of postcard backing
      let tex = state.textureCache.get(slot.sticker.dataUrl);
      if (!tex) {
        tex = loadDataUrlTexture(slot.sticker.dataUrl, state.maxAnisotropy, () => {});
        state.textureCache.set(slot.sticker.dataUrl, tex);
      }

      // Always render the sticker clearly on the rack card so any placed paper is ready to be used
      const artGeo = new THREE.PlaneGeometry(0.38, 0.38);
      const artMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.05,
      });
      const artFront = new THREE.Mesh(artGeo, artMat);
      artFront.position.set(0, 0, 0.009);
      cardGroup.add(artFront);

      cardGroup.scale.setScalar(0.25);
      anchor.add(cardGroup);
      state.cardMeshes.set(slot.index, {
        group: cardGroup,
        stickerId: slot.sticker.id,
        hasStickerOnSheet: hasSticker,
        popProgress: 0,
      });
    }
  }, [slots]);

  // Update hovered slot indicator during drag (works for stickers, whole sheets, and empty papers)
  useEffect(() => {
    const state = rackStateRef.current;
    if (!state) return;

    if (!activeDrag || !dragClientPos) {
      state.hoveredEmptySlot = null;
      return;
    }

    const rect = state.renderer.domElement.getBoundingClientRect();
    const { x, y } = dragClientPos;
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
      state.hoveredEmptySlot = null;
      return;
    }

    _mouse.x = ((x - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((y - rect.top) / rect.height) * 2 + 1;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(_mouse, state.camera);
    const hitMeshes = state.slotAnchors.map((s) => s.hitMesh);
    const hits = raycaster.intersectObjects(hitMeshes, false);

    let found: number | null = null;
    for (const h of hits) {
      const idx = h.object.userData.rackSlotIndex as number | undefined;
      if (idx !== undefined && !slots[idx]?.sticker) {
        found = idx;
        break;
      }
    }
    if (found === null) {
      const firstEmpty = slots.find((s) => s.sticker === null);
      found = firstEmpty ? firstEmpty.index : null;
    }
    state.hoveredEmptySlot = found;
  }, [activeDrag, dragClientPos, slots]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full select-none"
      aria-label="Spinning 3D Postcard Rack"
    />
  );
};

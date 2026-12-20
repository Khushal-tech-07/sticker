/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import {
  DragPayload,
  OBJECT_SPECS,
  PlacedSticker,
  TargetObjectId,
} from '../types/sticker';
import {
  buildModelById,
  InteractiveLidControl,
  InteractivePhoneScreenControl,
  ProceduralModelResult,
} from '../three/models';
import { createStickerDecalMaterial } from '../three/stickerMaterials';
import {
  createContactShadowTexture,
  drawPixelScreenNotification,
  drawPixelScreenOff,
} from '../three/proceduralTextures';
import { detectSoftwareWebGL, loadDataUrlTexture } from '../three/webglUtils';
import { asmrAudio } from '../utils/asmrAudio';

const PHONE_NOTIFICATION_MESSAGES = [
  'u having fun??',
  'heyyyy',
  "babeee you're fire 🔥🔥",
  'wyd rn 👀✨',
  'obsessed w these stickers ngl',
  'wait show me the laptop!!',
  'ur creative era is unmatched 💙',
  'ok artist!! drop the link',
  '10/10 no notes 🔥',
  'text me when u finish!!',
];

export interface SurfaceHitInfo {
  meshName: string;
  localPoint: [number, number, number];
  localNormal: [number, number, number];
}

interface ObjectViewport3DProps {
  activeObjectId: TargetObjectId;
  placedStickers: PlacedSticker[];
  selectedStickerId: string | null;
  activeDrag: DragPayload | null;
  dragClientPos: { x: number; y: number } | null;
  onSelectSticker: (id: string | null) => void;
  onMoveSticker: (id: string, hit: SurfaceHitInfo) => void;
  onPickUpPlacedSticker: (id: string, clientX: number, clientY: number) => void;
  onClickPlaceCarriedSticker: (hit: SurfaceHitInfo) => void;
  onClickBackgroundPlace?: (clientX: number, clientY: number) => void;
  onRegisterDropResolver: (
    resolver: ((clientX: number, clientY: number) => SurfaceHitInfo | null) | null,
  ) => void;
}

const _vec3 = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _normal = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _rotZ = new THREE.Matrix4();
const _invMat = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _mouse = new THREE.Vector2();

function filterDecalToFrontFacingTriangles(
  geo: THREE.BufferGeometry,
  surfaceWorldNormal: THREE.Vector3,
): THREE.BufferGeometry {
  const posAttr = geo.getAttribute('position');
  if (!posAttr || posAttr.count < 3) return geo;

  const normAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  const index = geo.getIndex();
  const keptPositions: number[] = [];
  const keptNormals: number[] = [];
  const keptUvs: number[] = [];

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const triNorm = new THREE.Vector3();

  const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(posAttr, i0);
    b.fromBufferAttribute(posAttr, i1);
    c.fromBufferAttribute(posAttr, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    triNorm.crossVectors(ab, ac);
    if (triNorm.lengthSq() < 1e-12) continue;
    triNorm.normalize();
    if (triNorm.dot(surfaceWorldNormal) <= 0.15) continue;

    for (const idx of [i0, i1, i2]) {
      keptPositions.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      if (normAttr) {
        keptNormals.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
      }
      if (uvAttr) {
        keptUvs.push(uvAttr.getX(idx), uvAttr.getY(idx));
      }
    }
  }

  const filtered = new THREE.BufferGeometry();
  filtered.setAttribute('position', new THREE.Float32BufferAttribute(keptPositions, 3));
  if (normAttr && keptNormals.length > 0) {
    filtered.setAttribute('normal', new THREE.Float32BufferAttribute(keptNormals, 3));
  }
  if (uvAttr && keptUvs.length > 0) {
    filtered.setAttribute('uv', new THREE.Float32BufferAttribute(keptUvs, 2));
  }
  geo.dispose();
  return filtered;
}

function getWorldHitNormal(hit: THREE.Intersection, out: THREE.Vector3): THREE.Vector3 | null {
  if (!hit.face) return null;
  hit.object.updateWorldMatrix(true, false);
  return out.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).normalize();
}

function raycastVisibleStickerableHit(
  raycaster: THREE.Raycaster,
  modelGroup: THREE.Group | null,
): THREE.Intersection | null {
  if (!modelGroup) return null;
  const allHits = raycaster.intersectObject(modelGroup, true);
  const firstSolid = allHits.find((h) => !h.object.userData.placedStickerId);
  if (!firstSolid || !firstSolid.face || !firstSolid.object.userData.stickerable) {
    return null;
  }
  const worldNormal = getWorldHitNormal(firstSolid, _vec3C);
  if (!worldNormal || worldNormal.dot(raycaster.ray.direction) >= 0) {
    return null;
  }
  return firstSolid;
}

function raycastVisibleDecalHit(
  raycaster: THREE.Raycaster,
  decalMeshes: THREE.Mesh[],
  modelGroup: THREE.Group | null,
): THREE.Intersection | null {
  if (decalMeshes.length === 0) return null;
  const decalHits = raycaster.intersectObjects(decalMeshes, false);
  if (decalHits.length === 0) return null;

  const firstSolid = modelGroup
    ? raycaster.intersectObject(modelGroup, true).find((h) => !h.object.userData.placedStickerId)
    : undefined;

  for (const hit of decalHits) {
    if (firstSolid && hit.distance > firstSolid.distance + 0.012) {
      continue;
    }
    const worldNormal = getWorldHitNormal(hit, _vec3C);
    if (worldNormal && worldNormal.dot(raycaster.ray.direction) >= 0) {
      continue;
    }
    return hit;
  }
  return null;
}

function computeSurfaceBasis(
  worldNormal: THREE.Vector3,
  rotationDeg: number,
): THREE.Euler {
  const upRef =
    Math.abs(worldNormal.y) > 0.92
      ? _vec3B.set(0, 0, -1)
      : _vec3B.set(0, 1, 0);
  _right.crossVectors(upRef, worldNormal).normalize();
  _up.crossVectors(worldNormal, _right).normalize();
  _mat4.makeBasis(_right, _up, worldNormal);
  _rotZ.makeRotationZ(THREE.MathUtils.degToRad(rotationDeg));
  _mat4.multiply(_rotZ);
  return _euler.setFromRotationMatrix(_mat4).clone();
}

export const ObjectViewport3D: React.FC<ObjectViewport3DProps> = ({
  activeObjectId,
  placedStickers,
  selectedStickerId,
  activeDrag,
  dragClientPos,
  onSelectSticker,
  onMoveSticker,
  onPickUpPlacedSticker,
  onClickPlaceCarriedSticker,
  onClickBackgroundPlace,
  onRegisterDropResolver,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Refs for latest props inside imperative Three.js handlers
  const placedStickersRef = useRef(placedStickers);
  placedStickersRef.current = placedStickers;
  const selectedIdRef = useRef(selectedStickerId);
  selectedIdRef.current = selectedStickerId;
  const onSelectRef = useRef(onSelectSticker);
  onSelectRef.current = onSelectSticker;
  const onMoveRef = useRef(onMoveSticker);
  onMoveRef.current = onMoveSticker;
  const onPickUpRef = useRef(onPickUpPlacedSticker);
  onPickUpRef.current = onPickUpPlacedSticker;
  const onClickPlaceRef = useRef(onClickPlaceCarriedSticker);
  onClickPlaceRef.current = onClickPlaceCarriedSticker;
  const onClickBackgroundPlaceRef = useRef(onClickBackgroundPlace);
  onClickBackgroundPlaceRef.current = onClickBackgroundPlace;
  const activeDragRef = useRef(activeDrag);
  activeDragRef.current = activeDrag;
  const activeObjectRef = useRef(activeObjectId);
  activeObjectRef.current = activeObjectId;

  const sceneStateRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    modelGroup: THREE.Group | null;
    stickerableMeshes: THREE.Mesh[];
    interactiveLid: InteractiveLidControl | null;
    isCaseOpen: boolean;
    interactivePhoneScreen: InteractivePhoneScreenControl | null;
    phoneScreenAnim: {
      phase: 'off' | 'waking' | 'lit' | 'sleeping';
      brightness: number;
      sleepTimerId: number | null;
      lastMsgIndex: number;
    };
    disposables: ProceduralModelResult['disposables'] | null;
    decalGroup: THREE.Group;
    decalMeshes: THREE.Mesh[];
    selectionRing: THREE.Mesh;
    selectedPlacement: {
      targetMesh: THREE.Mesh;
      localPoint: THREE.Vector3;
      localNormal: THREE.Vector3;
      rotationDeg: number;
      sizeUnits: number;
    } | null;
    previewMesh: THREE.Mesh;
    textureCache: Map<string, THREE.Texture>;
    maxAnisotropy: number;
    targetCamPos: THREE.Vector3;
    targetLookAt: THREE.Vector3;
    isTransitioningCam: boolean;
    requestRender: () => void;
    shadowPlane: THREE.Mesh;
  } | null>(null);

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xfafafa);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
    const initialSpec = OBJECT_SPECS[activeObjectId];
    camera.position.set(...initialSpec.cameraPos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // 3-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xd4d4d8, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    keyLight.position.set(4, 7, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -3.5;
    keyLight.shadow.camera.right = 3.5;
    keyLight.shadow.camera.top = 3.5;
    keyLight.shadow.camera.bottom = -3.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe0f2fe, 0.75);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    // Grounded contact shadow beneath the centered object
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(4.4, 4.4);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = -0.02;
    scene.add(shadowPlane);

    const decalGroup = new THREE.Group();
    scene.add(decalGroup);

    // Selection ring indicator
    const ringGeo = new THREE.RingGeometry(0.47, 0.52, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x84cc16,
      side: THREE.FrontSide,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
      transparent: true,
      opacity: 0.95,
    });
    const selectionRing = new THREE.Mesh(ringGeo, ringMat);
    selectionRing.visible = false;
    selectionRing.renderOrder = 20;
    scene.add(selectionRing);

    // Drag-over live surface preview
    const previewGeo = new THREE.PlaneGeometry(1, 1);
    const previewMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.FrontSide,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    const previewMesh = new THREE.Mesh(previewGeo, previewMat);
    previewMesh.visible = false;
    previewMesh.renderOrder = 15;
    scene.add(previewMesh);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialSpec.cameraTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enablePan = false;
    controls.minDistance = 1.1;
    controls.maxDistance = 18;
    controls.update();

    const targetCamPos = new THREE.Vector3(...initialSpec.cameraPos);
    const targetLookAt = new THREE.Vector3(...initialSpec.cameraTarget);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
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

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const delta = Math.min((now - lastTime) / 1000, 0.1);
        lastTime = now;

        const state = sceneStateRef.current;
        if (state && state.isTransitioningCam) {
          camera.position.x = THREE.MathUtils.damp(
            camera.position.x,
            state.targetCamPos.x,
            7,
            delta,
          );
          camera.position.y = THREE.MathUtils.damp(
            camera.position.y,
            state.targetCamPos.y,
            7,
            delta,
          );
          camera.position.z = THREE.MathUtils.damp(
            camera.position.z,
            state.targetCamPos.z,
            7,
            delta,
          );
          controls.target.x = THREE.MathUtils.damp(
            controls.target.x,
            state.targetLookAt.x,
            7,
            delta,
          );
          controls.target.y = THREE.MathUtils.damp(
            controls.target.y,
            state.targetLookAt.y,
            7,
            delta,
          );
          controls.target.z = THREE.MathUtils.damp(
            controls.target.z,
            state.targetLookAt.z,
            7,
            delta,
          );

          if (
            camera.position.distanceTo(state.targetCamPos) < 0.015 &&
            controls.target.distanceTo(state.targetLookAt) < 0.015
          ) {
            state.isTransitioningCam = false;
          } else {
            renderDirty = true;
          }
        }

        if (state && state.interactiveLid) {
          const lid = state.interactiveLid;
          const targetRotX = state.isCaseOpen ? lid.openRotX : lid.closedRotX;
          const nextRotX = THREE.MathUtils.damp(lid.lidPivot.rotation.x, targetRotX, 9.5, delta);
          const rotDelta = Math.abs(nextRotX - targetRotX);
          if (rotDelta > 0.0015) {
            lid.lidPivot.rotation.x = nextRotX;
            renderDirty = true;
          } else {
            lid.lidPivot.rotation.x = targetRotX;
          }

          if (lid.openPivotY !== undefined && lid.closedPivotY !== undefined) {
            const targetPivotY = state.isCaseOpen ? lid.openPivotY : lid.closedPivotY;
            const nextPivotY = THREE.MathUtils.damp(
              lid.lidPivot.position.y,
              targetPivotY,
              9.5,
              delta,
            );
            if (Math.abs(nextPivotY - targetPivotY) > 0.0005) {
              lid.lidPivot.position.y = nextPivotY;
              renderDirty = true;
            } else {
              lid.lidPivot.position.y = targetPivotY;
            }
          }

          if (lid.buttonTravelMesh && lid.buttonRestZ !== undefined) {
            const nextBtnZ = THREE.MathUtils.damp(
              lid.buttonTravelMesh.position.z,
              lid.buttonRestZ,
              18,
              delta,
            );
            if (Math.abs(nextBtnZ - lid.buttonRestZ) > 0.0004) {
              lid.buttonTravelMesh.position.z = nextBtnZ;
              renderDirty = true;
            } else {
              lid.buttonTravelMesh.position.z = lid.buttonRestZ;
            }
          }

          if (state.selectedPlacement && state.selectionRing.visible) {
            const sp = state.selectedPlacement;
            sp.targetMesh.updateWorldMatrix(true, false);
            _vec3.copy(sp.localPoint).applyMatrix4(sp.targetMesh.matrixWorld);
            _normal
              .copy(sp.localNormal)
              .transformDirection(sp.targetMesh.matrixWorld)
              .normalize();
            const ringOrient = computeSurfaceBasis(_normal, sp.rotationDeg);
            state.selectionRing.position.copy(_vec3).addScaledVector(_normal, 0.008);
            state.selectionRing.setRotationFromEuler(ringOrient);
          }
        }

        if (state && state.interactivePhoneScreen) {
          const phone = state.interactivePhoneScreen;
          const anim = state.phoneScreenAnim;
          if (anim.phase === 'waking') {
            anim.brightness = THREE.MathUtils.damp(anim.brightness, 1, 16, delta);
            phone.screenMat.color.setHex(0xffffff);
            phone.screenMat.emissiveIntensity = anim.brightness * 0.9;
            if (anim.brightness >= 0.995) {
              anim.brightness = 1;
              phone.screenMat.emissiveIntensity = 0.9;
              anim.phase = 'lit';
            } else {
              renderDirty = true;
            }
          } else if (anim.phase === 'sleeping') {
            anim.brightness = THREE.MathUtils.damp(anim.brightness, 0, 7, delta);
            phone.screenMat.emissiveIntensity = anim.brightness * 0.9;
            phone.screenMat.color.setScalar(0.04 + anim.brightness * 0.96);
            if (anim.brightness <= 0.015) {
              anim.brightness = 0;
              drawPixelScreenOff(phone.canvas);
              phone.screenTex.needsUpdate = true;
              phone.screenMat.color.setHex(0xffffff);
              phone.screenMat.emissiveIntensity = 0;
              anim.phase = 'off';
            } else {
              renderDirty = true;
            }
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    controls.addEventListener('change', requestRender);
    controls.addEventListener('start', () => {
      if (sceneStateRef.current) {
        sceneStateRef.current.isTransitioningCam = false;
      }
    });

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    sceneStateRef.current = {
      scene,
      camera,
      renderer,
      controls,
      modelGroup: null,
      stickerableMeshes: [],
      interactiveLid: null,
      isCaseOpen: false,
      interactivePhoneScreen: null,
      phoneScreenAnim: {
        phase: 'off',
        brightness: 0,
        sleepTimerId: null,
        lastMsgIndex: -1,
      },
      disposables: null,
      decalGroup,
      decalMeshes: [],
      selectionRing,
      selectedPlacement: null,
      previewMesh,
      textureCache: new Map(),
      maxAnisotropy,
      targetCamPos,
      targetLookAt,
      isTransitioningCam: false,
      requestRender,
      shadowPlane,
    };

    // Raycast helper for both pointer dragging & drop resolution
    const raycaster = new THREE.Raycaster();
    let pendingPickupSticker: { id: string; startX: number; startY: number } | null = null;
    let pointerDownPos = { x: 0, y: 0 };
    let movedDuringPointer = false;

    const raycastSurfaceAtClient = (clientX: number, clientY: number): SurfaceHitInfo | null => {
      const state = sceneStateRef.current;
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
      const hit = raycastVisibleStickerableHit(raycaster, state.modelGroup);
      if (!hit || !hit.face) return null;

      const mesh = hit.object as THREE.Mesh;
      mesh.updateWorldMatrix(true, false);
      const localPt = mesh.worldToLocal(hit.point.clone());
      const localN = hit.face.normal.clone().normalize();
      return {
        meshName: mesh.name,
        localPoint: [localPt.x, localPt.y, localPt.z],
        localNormal: [localN.x, localN.y, localN.z],
      };
    };

    onRegisterDropResolver(raycastSurfaceAtClient);

    const handlePointerDown = (e: PointerEvent) => {
      const state = sceneStateRef.current;
      if (!state) return;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      movedDuringPointer = false;

      const isCarrying = activeDragRef.current?.phase === 'carry';

      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouse, camera);

      // While carrying on the mouse, let OrbitControls handle any drag freely
      if (!isCarrying) {
        const decalHit = raycastVisibleDecalHit(raycaster, state.decalMeshes, state.modelGroup);
        if (decalHit) {
          const hitId = decalHit.object.userData.placedStickerId as string | undefined;
          if (hitId) {
            pendingPickupSticker = { id: hitId, startX: e.clientX, startY: e.clientY };
            controls.enabled = false;
            renderer.domElement.style.cursor = 'grabbing';
            return;
          }
        }
      }

      // Material touch feedback when touching the 3D object itself (skip when carrying or over interactive lid trigger)
      if (!isCarrying && state.modelGroup) {
        const isOverLatchButton =
          state.interactiveLid?.mode === 'latch' &&
          raycaster.intersectObjects(state.interactiveLid.buttonMeshes, true).length > 0;
        const modelHits = raycaster.intersectObject(state.modelGroup, true);
        const firstMesh = modelHits.find((h) => !h.object.userData.placedStickerId)?.object;
        const laptopTriggers =
          state.interactiveLid?.mode === 'laptop'
            ? state.isCaseOpen
              ? state.interactiveLid.closeTriggerMeshes
              : state.interactiveLid.openTriggerMeshes
            : undefined;
        const isOverLaptopTrigger = Boolean(firstMesh && laptopTriggers?.includes(firstMesh));
        const isOverPhoneScreen = Boolean(
          state.interactivePhoneScreen && firstMesh === state.interactivePhoneScreen.screenMesh,
        );
        if (!isOverLatchButton && !isOverLaptopTrigger && !isOverPhoneScreen && modelHits.length > 0) {
          asmrAudio.playObjectTouch(activeObjectRef.current);
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 5) {
        movedDuringPointer = true;
      }

      if (pendingPickupSticker) {
        const dragDist = Math.hypot(
          e.clientX - pendingPickupSticker.startX,
          e.clientY - pendingPickupSticker.startY,
        );
        if (dragDist > 5) {
          const pickedId = pendingPickupSticker.id;
          pendingPickupSticker = null;
          controls.enabled = true;
          renderer.domElement.style.cursor = 'default';
          onPickUpRef.current(pickedId, e.clientX, e.clientY);
        }
        return;
      }

      const state = sceneStateRef.current;
      if (!state) return;

      if (
        activeDragRef.current?.phase === 'carry' &&
        activeDragRef.current?.dragKind === 'sticker'
      ) {
        const overSurface = raycastSurfaceAtClient(e.clientX, e.clientY) !== null;
        renderer.domElement.style.cursor = overSurface ? 'crosshair' : 'copy';
        return;
      }

      // Hover cursor over placed decals or interactive front case button
      const rect = renderer.domElement.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouse, camera);
      const decalHit = raycastVisibleDecalHit(raycaster, state.decalMeshes, state.modelGroup);
      if (decalHit) {
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      if (state.interactiveLid) {
        if (state.interactiveLid.mode === 'latch') {
          const btnHits = raycaster.intersectObjects(state.interactiveLid.buttonMeshes, true);
          if (btnHits.length > 0) {
            renderer.domElement.style.cursor = 'pointer';
            return;
          }
        } else if (state.interactiveLid.mode === 'laptop' && state.modelGroup) {
          const modelHits = raycaster.intersectObject(state.modelGroup, true);
          const firstMesh = modelHits.find((h) => !h.object.userData.placedStickerId)?.object;
          const triggers = state.isCaseOpen
            ? state.interactiveLid.closeTriggerMeshes
            : state.interactiveLid.openTriggerMeshes;
          if (firstMesh && triggers?.includes(firstMesh)) {
            renderer.domElement.style.cursor = 'pointer';
            return;
          }
        }
      }
      if (state.interactivePhoneScreen && state.modelGroup) {
        const modelHits = raycaster.intersectObject(state.modelGroup, true);
        const firstMesh = modelHits.find((h) => !h.object.userData.placedStickerId)?.object;
        if (firstMesh === state.interactivePhoneScreen.screenMesh) {
          renderer.domElement.style.cursor = 'pointer';
          return;
        }
      }
      renderer.domElement.style.cursor = 'default';
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (pendingPickupSticker) {
        const clickedId = pendingPickupSticker.id;
        pendingPickupSticker = null;
        controls.enabled = true;
        renderer.domElement.style.cursor = 'grab';
        if (selectedIdRef.current === clickedId) {
          onPickUpRef.current(clickedId, e.clientX, e.clientY);
        } else {
          onSelectRef.current(clickedId);
        }
        return;
      }

      if (!movedDuringPointer) {
        const state = sceneStateRef.current;
        if (!state) return;

        // If carrying a sticker on the mouse, a click on the object or empty background places it
        if (
          activeDragRef.current?.phase === 'carry' &&
          activeDragRef.current?.dragKind === 'sticker'
        ) {
          const hit = raycastSurfaceAtClient(e.clientX, e.clientY);
          if (hit) {
            onClickPlaceRef.current(hit);
            return;
          }
          const rectCarry = renderer.domElement.getBoundingClientRect();
          _mouse.x = ((e.clientX - rectCarry.left) / rectCarry.width) * 2 - 1;
          _mouse.y = -((e.clientY - rectCarry.top) / rectCarry.height) * 2 + 1;
          raycaster.setFromCamera(_mouse, camera);
          const modelHitsCarry = state.modelGroup
            ? raycaster.intersectObject(state.modelGroup, true)
            : [];
          if (modelHitsCarry.length === 0 && onClickBackgroundPlaceRef.current) {
            onClickBackgroundPlaceRef.current(e.clientX, e.clientY);
            return;
          }
        }

        const rect = renderer.domElement.getBoundingClientRect();
        _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(_mouse, camera);

        if (state.interactiveLid) {
          if (state.interactiveLid.mode === 'latch') {
            const btnHits = raycaster.intersectObjects(state.interactiveLid.buttonMeshes, true);
            if (btnHits.length > 0) {
              state.isCaseOpen = !state.isCaseOpen;
              asmrAudio.playCaseLatch(state.isCaseOpen);
              if (
                state.interactiveLid.buttonTravelMesh &&
                state.interactiveLid.buttonRestZ !== undefined
              ) {
                state.interactiveLid.buttonTravelMesh.position.z =
                  state.interactiveLid.buttonRestZ - 0.016;
              }
              state.requestRender();
              return;
            }
          } else if (state.interactiveLid.mode === 'laptop' && state.modelGroup) {
            const modelHits = raycaster.intersectObject(state.modelGroup, true);
            const firstMesh = modelHits.find((h) => !h.object.userData.placedStickerId)?.object;
            const triggers = state.isCaseOpen
              ? state.interactiveLid.closeTriggerMeshes
              : state.interactiveLid.openTriggerMeshes;
            if (firstMesh && triggers?.includes(firstMesh)) {
              state.isCaseOpen = !state.isCaseOpen;
              asmrAudio.playLaptopLid(state.isCaseOpen);
              state.requestRender();
              return;
            }
          }
        }

        if (state.interactivePhoneScreen && state.modelGroup) {
          const modelHits = raycaster.intersectObject(state.modelGroup, true);
          const firstMesh = modelHits.find((h) => !h.object.userData.placedStickerId)?.object;
          if (firstMesh === state.interactivePhoneScreen.screenMesh) {
            const phone = state.interactivePhoneScreen;
            const anim = state.phoneScreenAnim;

            let nextIndex = Math.floor(Math.random() * PHONE_NOTIFICATION_MESSAGES.length);
            if (PHONE_NOTIFICATION_MESSAGES.length > 1 && nextIndex === anim.lastMsgIndex) {
              nextIndex = (nextIndex + 1) % PHONE_NOTIFICATION_MESSAGES.length;
            }
            anim.lastMsgIndex = nextIndex;

            drawPixelScreenNotification(phone.canvas, PHONE_NOTIFICATION_MESSAGES[nextIndex]);
            phone.screenTex.needsUpdate = true;
            phone.screenMat.color.setHex(0xffffff);

            if (anim.sleepTimerId !== null) {
              clearTimeout(anim.sleepTimerId);
              anim.sleepTimerId = null;
            }

            if (anim.phase === 'lit' || anim.brightness > 0.85) {
              anim.brightness = 0.7;
            }
            anim.phase = 'waking';
            asmrAudio.playPhoneNotification();
            state.requestRender();

            anim.sleepTimerId = window.setTimeout(() => {
              const latest = sceneStateRef.current;
              if (!latest) return;
              latest.phoneScreenAnim.sleepTimerId = null;
              latest.phoneScreenAnim.phase = 'sleeping';
              latest.requestRender();
            }, 3600);
            return;
          }
        }

        const decalHit = raycastVisibleDecalHit(raycaster, state.decalMeshes, state.modelGroup);
        if (!decalHit && selectedIdRef.current !== null) {
          onSelectRef.current(null);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    const handleContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    return () => {
      onRegisterDropResolver(null);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.dispose();

      const state = sceneStateRef.current;
      if (state) {
        if (state.phoneScreenAnim.sleepTimerId !== null) {
          clearTimeout(state.phoneScreenAnim.sleepTimerId);
          state.phoneScreenAnim.sleepTimerId = null;
        }
        state.textureCache.forEach((t) => t.dispose());
        state.textureCache.clear();
        state.decalMeshes.forEach((m) => {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        });
        if (state.disposables) {
          state.disposables.geometries.forEach((g) => g.dispose());
          state.disposables.materials.forEach((m) => m.dispose());
          state.disposables.textures.forEach((t) => t.dispose());
        }
      }
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      previewGeo.dispose();
      previewMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneStateRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap 3D model cleanly when activeObjectId changes
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state) return;

    if (state.phoneScreenAnim.sleepTimerId !== null) {
      clearTimeout(state.phoneScreenAnim.sleepTimerId);
      state.phoneScreenAnim.sleepTimerId = null;
    }
    state.phoneScreenAnim.phase = 'off';
    state.phoneScreenAnim.brightness = 0;

    if (state.modelGroup) {
      state.scene.remove(state.modelGroup);
    }
    if (state.disposables) {
      state.disposables.geometries.forEach((g) => g.dispose());
      state.disposables.materials.forEach((m) => m.dispose());
      state.disposables.textures.forEach((t) => t.dispose());
    }

    const built = buildModelById(activeObjectId, state.maxAnisotropy);
    state.modelGroup = built.group;
    state.stickerableMeshes = built.stickerableMeshes;
    state.interactiveLid = built.interactiveLid ?? null;
    state.isCaseOpen = built.interactiveLid?.defaultOpen ?? false;
    state.interactivePhoneScreen = built.interactivePhoneScreen ?? null;
    state.disposables = built.disposables;
    state.scene.add(built.group);

    // Position contact shadow cleanly under the object
    if (activeObjectId === 'chromebook') {
      state.shadowPlane.position.y = -0.02;
      state.shadowPlane.scale.set(1.0, 1.0, 1.0);
    } else if (activeObjectId === 'laptop_lid') {
      state.shadowPlane.position.y = -0.008;
      state.shadowPlane.scale.set(1.08, 1.0, 0.82);
    } else if (activeObjectId === 'water_bottle') {
      state.shadowPlane.position.y = -0.008;
      state.shadowPlane.scale.set(0.36, 1.0, 0.36);
    } else if (activeObjectId === 'skateboard') {
      state.shadowPlane.position.y = -0.008;
      state.shadowPlane.scale.set(0.42, 1.0, 0.42);
    } else if (activeObjectId === 'pixel') {
      state.shadowPlane.position.y = -0.86;
      state.shadowPlane.scale.set(0.45, 0.45, 0.45);
    } else {
      state.shadowPlane.position.y = -0.18;
      state.shadowPlane.scale.set(0.45, 0.45, 0.45);
    }

    const spec = OBJECT_SPECS[activeObjectId];
    state.targetCamPos.set(...spec.cameraPos);
    state.targetLookAt.set(...spec.cameraTarget);
    state.isTransitioningCam = true;
    state.requestRender();
  }, [activeObjectId]);

  // Rebuild DecalGeometry stickers whenever placedStickers or selection changes
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state || !state.modelGroup) return;

    // Dispose previous decal meshes
    for (const m of state.decalMeshes) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    state.decalMeshes = [];
    state.selectionRing.visible = false;
    state.selectedPlacement = null;

    const liftedStickerId =
      activeDrag?.source === 'object' ? activeDrag.placedStickerId : null;
    const currentObjStickers = placedStickers.filter(
      (s) => s.objectId === activeObjectId && s.id !== liftedStickerId,
    );

    for (const item of currentObjStickers) {
      const targetMesh = state.stickerableMeshes.find((m) => m.name === item.meshName);
      if (!targetMesh) continue;

      targetMesh.updateWorldMatrix(true, false);

      const worldPos = new THREE.Vector3(...item.localPoint).applyMatrix4(targetMesh.matrixWorld);
      const worldNormal = _normal
        .set(...item.localNormal)
        .transformDirection(targetMesh.matrixWorld)
        .normalize();

      const orientation = computeSurfaceBasis(worldNormal, item.rotationDeg);
      const sizeUnits = item.sizeMm / 100;

      // Offset slightly along normal so DecalGeometry projects strictly onto the hit face
      // Curved surfaces (bottle cylinder, concave deck) need deeper projection so edges wrap cleanly
      const projPos = worldPos.clone().addScaledVector(worldNormal, 0.002);
      const decalDepth =
        targetMesh.name === 'water_bottle_body'
          ? Math.max(0.24, sizeUnits * 0.72)
          : targetMesh.name === 'skateboard_bottom'
            ? Math.max(0.08, sizeUnits * 0.25)
            : 0.018;
      const decalSize = new THREE.Vector3(sizeUnits, sizeUnits, decalDepth);

      let geo: THREE.BufferGeometry = filterDecalToFrontFacingTriangles(
        new DecalGeometry(targetMesh, projPos, orientation, decalSize),
        worldNormal,
      );

      // Fallback plane if decal landed on an edge with 0 clipped triangles
      if (!geo.attributes.position || geo.attributes.position.count === 0) {
        geo.dispose();
        geo = new THREE.PlaneGeometry(sizeUnits, sizeUnits);
        const fallbackMat = new THREE.Matrix4().compose(
          worldPos.clone().addScaledVector(worldNormal, 0.004),
          new THREE.Quaternion().setFromEuler(orientation),
          new THREE.Vector3(1, 1, 1),
        );
        geo.applyMatrix4(fallbackMat);
      }

      // Cache texture per dataUrl
      let tex = state.textureCache.get(item.dataUrl);
      if (!tex) {
        tex = loadDataUrlTexture(item.dataUrl, state.maxAnisotropy, () => {
          state.requestRender();
        });
        state.textureCache.set(item.dataUrl, tex);
      }

      const mat = createStickerDecalMaterial(tex, item.finish ?? 'glossy');

      _invMat.copy(targetMesh.matrixWorld).invert();
      geo.applyMatrix4(_invMat);

      const decalMesh = new THREE.Mesh(geo, mat);
      decalMesh.userData.placedStickerId = item.id;
      decalMesh.userData.stickerFinish = item.finish ?? 'glossy';
      decalMesh.renderOrder = 5;
      targetMesh.add(decalMesh);
      state.decalMeshes.push(decalMesh);

      if (item.id === selectedStickerId) {
        state.selectionRing.visible = true;
        state.selectionRing.position.copy(worldPos).addScaledVector(worldNormal, 0.008);
        state.selectionRing.setRotationFromEuler(orientation);
        state.selectionRing.scale.setScalar(sizeUnits * 1.06);
        state.selectedPlacement = {
          targetMesh,
          localPoint: new THREE.Vector3(...item.localPoint),
          localNormal: new THREE.Vector3(...item.localNormal),
          rotationDeg: item.rotationDeg,
          sizeUnits,
        };
      }
    }

    state.requestRender();
  }, [activeObjectId, placedStickers, selectedStickerId, activeDrag?.source, activeDrag?.placedStickerId]);

  // Live drag-over preview on the 3D surface
  useEffect(() => {
    const state = sceneStateRef.current;
    if (!state) return;

    if (
      !activeDrag ||
      !dragClientPos ||
      activeDrag.dragKind === 'paper'
    ) {
      state.previewMesh.visible = false;
      state.requestRender();
      return;
    }

    const rect = state.renderer.domElement.getBoundingClientRect();
    const { x, y } = dragClientPos;
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) {
      state.previewMesh.visible = false;
      state.requestRender();
      return;
    }

    _mouse.x = ((x - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((y - rect.top) / rect.height) * 2 + 1;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(_mouse, state.camera);
    const hit = raycastVisibleStickerableHit(raycaster, state.modelGroup);
    if (!hit || !hit.face) {
      state.previewMesh.visible = false;
      state.requestRender();
      return;
    }

    const mesh = hit.object as THREE.Mesh;
    mesh.updateWorldMatrix(true, false);

    const worldNormal = _normal
      .copy(hit.face.normal)
      .transformDirection(mesh.matrixWorld)
      .normalize();
    const previewRot = activeDrag.placedStickerMeta?.rotationDeg ?? 0;
    const previewSizeUnits =
      (activeDrag.placedStickerMeta?.sizeMm ?? OBJECT_SPECS[activeObjectId].defaultStickerMm) /
      100;
    const orientation = computeSurfaceBasis(worldNormal, previewRot);

    let tex = state.textureCache.get(activeDrag.sticker.dataUrl);
    if (!tex) {
      tex = loadDataUrlTexture(activeDrag.sticker.dataUrl, state.maxAnisotropy, () => {
        state.requestRender();
      });
      state.textureCache.set(activeDrag.sticker.dataUrl, tex);
    }

    const previewMat = state.previewMesh.material as THREE.MeshBasicMaterial;
    if (previewMat.map !== tex) {
      previewMat.map = tex;
      previewMat.needsUpdate = true;
    }

    state.previewMesh.visible = true;
    state.previewMesh.position.copy(hit.point).addScaledVector(worldNormal, 0.012);
    state.previewMesh.setRotationFromEuler(orientation);
    state.previewMesh.scale.setScalar(previewSizeUnits);
    state.requestRender();
  }, [activeDrag, dragClientPos, activeObjectId]);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full select-none"
      aria-label="Interactive 3D Object Customizer"
    />
  );
};

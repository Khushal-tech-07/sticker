/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  CHROMEBOOK_DECK_SPAN,
  CHROMEBOOK_KB_BOUNDS,
  createChromebookBottomTexture,
  createChromebookDeckTexture,
  createChromebookKeyboardTexture,
  createChromebookLidTexture,
  createChromebookScreenTexture,
  createLaptopLidTexture,
  createLimeMouthguardCaseTexture,
  createPixelBackTexture,
  createPixelScreenTexture,
  createSkateboardDeckTexture,
  createSkateboardGripTexture,
  createWaterBottleTexture,
  getChromebookKeyRects,
} from './proceduralTextures';
import { TargetObjectId } from '../types/sticker';

export interface InteractiveLidControl {
  mode: 'latch' | 'laptop';
  defaultOpen: boolean;
  buttonMeshes: THREE.Object3D[];
  buttonTravelMesh?: THREE.Object3D;
  buttonRestZ?: number;
  closeTriggerMeshes?: THREE.Object3D[];
  openTriggerMeshes?: THREE.Object3D[];
  lidPivot: THREE.Group;
  closedRotX: number;
  openRotX: number;
  closedPivotY?: number;
  openPivotY?: number;
}

export interface InteractivePhoneScreenControl {
  screenMesh: THREE.Mesh;
  screenMat: THREE.MeshPhysicalMaterial;
  screenTex: THREE.CanvasTexture;
  canvas: HTMLCanvasElement;
}

export interface ProceduralModelResult {
  group: THREE.Group;
  stickerableMeshes: THREE.Mesh[];
  interactiveLid?: InteractiveLidControl;
  interactivePhoneScreen?: InteractivePhoneScreenControl;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function normalizePlanarUVs(geo: THREE.BufferGeometry): void {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!bb || !pos || !uv) return;
  const spanX = bb.max.x - bb.min.x || 1;
  const spanY = bb.max.y - bb.min.y || 1;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) - bb.min.x) / spanX;
    const v = (pos.getY(i) - bb.min.y) / spanY;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function normalizeHorizontalXZUVs(
  geo: THREE.BufferGeometry,
  width: number,
  depth: number,
  flipU = false,
): void {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  if (!pos || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    const rawU = (pos.getX(i) + width / 2) / width;
    const u = flipU ? 1 - rawU : rawU;
    const v = 1 - (pos.getZ(i) + depth / 2) / depth;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
}

function buildMergedChromebookKeycapsGeo(): THREE.BufferGeometry {
  const rects = getChromebookKeyRects();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;
  const keyHeight = 0.013;
  const keyY = 0.1255;

  rects.forEach((r) => {
    const box = new THREE.BoxGeometry(r.width, keyHeight, r.depth);
    const pos = box.attributes.position;
    const norm = box.attributes.normal;
    const index = box.index;

    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const lz = pos.getZ(i);
      const wx = r.cx + lx;
      const wy = keyY + ly;
      const wz = r.cz + lz;
      positions.push(wx, wy, wz);
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));

      if (norm.getY(i) > 0.5) {
        const u = (wx - CHROMEBOOK_KB_BOUNDS.left) / CHROMEBOOK_KB_BOUNDS.width;
        const v = 1 - (wz - CHROMEBOOK_KB_BOUNDS.top) / CHROMEBOOK_KB_BOUNDS.depth;
        uvs.push(u, v);
      } else {
        uvs.push(0.002, 0.002);
      }
    }

    if (index) {
      for (let i = 0; i < index.count; i++) {
        indices.push(index.getX(i) + vertexOffset);
      }
    }
    vertexOffset += pos.count;
    box.dispose();
  });

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  return merged;
}

/**
 * Chromebook model in real-world scale: 1 Three.js unit = 100 mm.
 * Width: 325 mm (3.25), Depth: 225 mm (2.25), Open lid ~108 deg.
 */
export function buildChromebookModel(maxAnisotropy: number): ProceduralModelResult {
  const group = new THREE.Group();
  group.name = 'chromebook_root';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const stickerableMeshes: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const lidTex = createChromebookLidTexture(maxAnisotropy);
  const screenTex = createChromebookScreenTexture(maxAnisotropy);
  const deckTex = createChromebookDeckTexture(maxAnisotropy);
  const keyboardTex = createChromebookKeyboardTexture(maxAnisotropy);
  const bottomTex = createChromebookBottomTexture(maxAnisotropy);
  textures.push(lidTex, screenTex, deckTex, keyboardTex, bottomTex);

  const aluminumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6e8ed,
      roughness: 0.38,
      metalness: 0.36,
    }),
  );

  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: deckTex,
      roughness: 0.42,
      metalness: 0.28,
    }),
  );

  const bottomMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bottomTex,
      roughness: 0.44,
      metalness: 0.3,
    }),
  );

  const lidMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: lidTex,
      roughness: 0.36,
      metalness: 0.34,
    }),
  );

  const bezelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x121317,
      roughness: 0.24,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
    }),
  );

  const darkAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d1f24,
      roughness: 0.65,
      metalness: 0.1,
    }),
  );

  const keyWellMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b515d,
      roughness: 0.72,
      metalness: 0.08,
    }),
  );

  const keycapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: keyboardTex,
      roughness: 0.54,
      metalness: 0.06,
    }),
  );

  const rubberFootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa4a9b2,
      roughness: 0.82,
      metalness: 0.04,
    }),
  );

  const screenMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: screenTex,
      roughness: 0.045,
      metalness: 0.08,
      ior: 1.52,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.9,
    }),
  );

  // 1. Tapered beveled aluminum base chassis (3.25 x 2.25 x 0.116)
  const baseShape = createRoundedRectShape(3.2, 2.2, 0.11);
  const baseGeo = trackGeo(
    new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.068,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.025,
      bevelSegments: 4,
    }),
  );
  baseGeo.rotateX(-Math.PI / 2);
  baseGeo.center();

  const baseMesh = new THREE.Mesh(baseGeo, aluminumMat);
  baseMesh.name = 'chromebook_base';
  baseMesh.position.set(0, 0.06, 0);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  baseMesh.userData.stickerable = true;
  group.add(baseMesh);
  stickerableMeshes.push(baseMesh);

  // 1b. Detailed top deck surface (speaker grilles, dark keyboard well, gray chromebook badge, high-contrast trackpad)
  const deckShape = createRoundedRectShape(CHROMEBOOK_DECK_SPAN.width, CHROMEBOOK_DECK_SPAN.depth, 0.105);
  const deckGeo = trackGeo(new THREE.ShapeGeometry(deckShape));
  deckGeo.rotateX(-Math.PI / 2);
  normalizeHorizontalXZUVs(deckGeo, CHROMEBOOK_DECK_SPAN.width, CHROMEBOOK_DECK_SPAN.depth, false);
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.name = 'chromebook_deck';
  deckMesh.position.set(0, 0.1186, 0);
  deckMesh.receiveShadow = true;
  deckMesh.userData.stickerable = true;
  group.add(deckMesh);
  stickerableMeshes.push(deckMesh);

  // 1c. Detailed bottom underbase surface (perimeter seam, screws, vents, compliance markings)
  const bottomShape = createRoundedRectShape(3.16, 2.16, 0.1);
  const bottomGeo = trackGeo(new THREE.ShapeGeometry(bottomShape));
  bottomGeo.rotateX(Math.PI / 2);
  normalizeHorizontalXZUVs(bottomGeo, CHROMEBOOK_DECK_SPAN.width, CHROMEBOOK_DECK_SPAN.depth, true);
  const bottomMesh = new THREE.Mesh(bottomGeo, bottomMat);
  bottomMesh.position.set(0, 0.0014, 0);
  group.add(bottomMesh);

  // 2. Four elongated pill-shaped silicone rubber feet (matching BOTTOM VIEW reference)
  const footPillShape = createRoundedRectShape(0.28, 0.056, 0.028);
  const footGeo = trackGeo(
    new THREE.ExtrudeGeometry(footPillShape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    }),
  );
  footGeo.rotateX(Math.PI / 2);
  footGeo.center();

  const footPositions: [number, number][] = [
    [-1.24, -0.9],
    [1.24, -0.9],
    [-1.24, 0.9],
    [1.24, 0.9],
  ];
  footPositions.forEach(([fx, fz]) => {
    const foot = new THREE.Mesh(footGeo, rubberFootMat);
    foot.position.set(fx, -0.005, fz);
    group.add(foot);
  });

  // 3. Recessed dark slate keyboard well underneath 3D keys
  const trayGeo = trackGeo(
    new THREE.BoxGeometry(CHROMEBOOK_KB_BOUNDS.width + 0.04, 0.004, CHROMEBOOK_KB_BOUNDS.depth + 0.04),
  );
  const trayMesh = new THREE.Mesh(trayGeo, keyWellMat);
  trayMesh.position.set(0, 0.1195, (CHROMEBOOK_KB_BOUNDS.top + CHROMEBOOK_KB_BOUNDS.bottom) / 2);
  group.add(trayMesh);

  // 4. Merged 3D ChromeOS chiclet keycaps with crisp printed legends
  const keysGeo = trackGeo(buildMergedChromebookKeycapsGeo());
  const keysMesh = new THREE.Mesh(keysGeo, keycapMat);
  keysMesh.castShadow = true;
  keysMesh.receiveShadow = true;
  group.add(keysMesh);

  // 5. Front thumb-lift notch on base lip
  const notchGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.01, 0.032));
  const notchMesh = new THREE.Mesh(notchGeo, keyWellMat);
  notchMesh.position.set(0, 0.114, 1.115);
  group.add(notchMesh);

  // Side I/O ports (USB-C, USB-A, 3.5mm audio jack)
  const usbcPortGeo = trackGeo(new THREE.BoxGeometry(0.01, 0.024, 0.078));
  const usbaPortGeo = trackGeo(new THREE.BoxGeometry(0.01, 0.032, 0.125));
  const jackGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 14));
  jackGeo.rotateZ(Math.PI / 2);

  // Left side ports
  const leftUsbc = new THREE.Mesh(usbcPortGeo, darkAccentMat);
  leftUsbc.position.set(-1.638, 0.062, -0.58);
  group.add(leftUsbc);
  const leftUsba = new THREE.Mesh(usbaPortGeo, darkAccentMat);
  leftUsba.position.set(-1.638, 0.062, -0.4);
  group.add(leftUsba);

  // Right side ports
  const rightUsbc = new THREE.Mesh(usbcPortGeo, darkAccentMat);
  rightUsbc.position.set(1.638, 0.062, -0.58);
  group.add(rightUsbc);
  const rightUsba = new THREE.Mesh(usbaPortGeo, darkAccentMat);
  rightUsba.position.set(1.638, 0.062, -0.4);
  group.add(rightUsba);
  const audioJack = new THREE.Mesh(jackGeo, darkAccentMat);
  audioJack.position.set(1.638, 0.062, -0.24);
  group.add(audioJack);

  // 6. Hinge barrel at rear edge
  const hingeGeo = trackGeo(new THREE.CylinderGeometry(0.044, 0.044, 2.25, 20));
  hingeGeo.rotateZ(Math.PI / 2);
  const hinge = new THREE.Mesh(hingeGeo, keyWellMat);
  hinge.position.set(0, 0.105, -1.07);
  group.add(hinge);

  // 7. Upper Lid pivot group (hinged at rear, opened ~108 degrees)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.11, -1.07);
  lidPivot.rotation.x = -0.32;
  group.add(lidPivot);

  const lidShape = createRoundedRectShape(3.25, 2.22, 0.11);
  const lidGeo = trackGeo(
    new THREE.ExtrudeGeometry(lidShape, {
      depth: 0.042,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
    }),
  );
  // Shift geometry so bottom edge sits at pivot y=0, and normalize UVs for outer lid texture
  lidGeo.translate(0, 1.11, -0.03);
  normalizePlanarUVs(lidGeo);

  const lidMesh = new THREE.Mesh(lidGeo, lidMat);
  lidMesh.name = 'chromebook_lid';
  lidMesh.castShadow = true;
  lidMesh.receiveShadow = true;
  lidMesh.userData.stickerable = true;
  lidPivot.add(lidMesh);
  stickerableMeshes.push(lidMesh);

  // Glossy dark bezel with thin top/side margins
  const bezelShape = createRoundedRectShape(3.17, 2.13, 0.08);
  const bezelGeo = trackGeo(new THREE.ShapeGeometry(bezelShape));
  bezelGeo.translate(0, 1.11, 0.026);
  const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
  lidPivot.add(bezelMesh);

  // Black reflective display panel
  const screenGeo = trackGeo(new THREE.PlaneGeometry(3.04, 1.9));
  screenGeo.translate(0, 1.15, 0.029);
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.name = 'chromebook_screen';
  screenMesh.userData.stickerable = true;
  lidPivot.add(screenMesh);
  stickerableMeshes.push(screenMesh);

  // Webcam lens dot centered in top bezel
  const camGeo = trackGeo(new THREE.CircleGeometry(0.02, 16));
  camGeo.translate(0, 2.135, 0.029);
  const camMesh = new THREE.Mesh(camGeo, darkAccentMat);
  lidPivot.add(camMesh);

  const camOpticGeo = trackGeo(new THREE.CircleGeometry(0.009, 14));
  camOpticGeo.translate(0, 2.135, 0.03);
  const camOpticMesh = new THREE.Mesh(
    camOpticGeo,
    trackMat(new THREE.MeshBasicMaterial({ color: 0x263859 })),
  );
  lidPivot.add(camOpticMesh);

  return {
    group,
    stickerableMeshes,
    interactiveLid: {
      mode: 'laptop',
      defaultOpen: true,
      buttonMeshes: [],
      closeTriggerMeshes: [screenMesh, bezelMesh, camMesh, camOpticMesh],
      openTriggerMeshes: [lidMesh],
      lidPivot,
      openRotX: -0.32,
      closedRotX: Math.PI / 2 - 0.008,
      openPivotY: 0.11,
      closedPivotY: 0.148,
    },
    disposables: { geometries, materials, textures },
  };
}

/**
 * Google Pixel 9 Pro (Porcelain) in real-world scale: 1 Three.js unit = 100 mm.
 * Width: 72 mm (0.72), Height: 152.8 mm (1.528), Depth: 8.9 mm (0.089).
 */
export function buildPixelModel(maxAnisotropy: number): ProceduralModelResult {
  const group = new THREE.Group();
  group.name = 'pixel_root';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const stickerableMeshes: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const backTex = createPixelBackTexture(maxAnisotropy);
  const screenTex = createPixelScreenTexture(maxAnisotropy);
  textures.push(backTex, screenTex);

  const railMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdad7d0,
      roughness: 0.28,
      metalness: 0.78,
    }),
  );

  const backGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: backTex,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.52,
      clearcoatRoughness: 0.24,
    }),
  );

  const visorMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6d3cb,
      roughness: 0.22,
      metalness: 0.86,
    }),
  );

  const darkGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f1013,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 0.9,
    }),
  );

  const lensRingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2c32,
      roughness: 0.25,
      metalness: 0.65,
    }),
  );

  const opticsMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x162238,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
    }),
  );

  const portDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d1e22,
      roughness: 0.65,
      metalness: 0.15,
    }),
  );

  const antennaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2bfb7,
      roughness: 0.55,
      metalness: 0.1,
    }),
  );

  const flashMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf7f4e8,
      emissive: new THREE.Color(0xf5f0dc),
      emissiveIntensity: 0.22,
      roughness: 0.2,
      metalness: 0.05,
    }),
  );

  const screenMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: screenTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: screenTex,
      emissiveIntensity: 0,
      roughness: 0.04,
      metalness: 0.08,
      ior: 1.52,
      reflectivity: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.9,
    }),
  );

  // 1. Flat satin-brushed aluminum chassis rail (0.72 x 1.528 x 0.085)
  const bodyShape = createRoundedRectShape(0.72, 1.528, 0.115);
  const frameGeo = trackGeo(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: 0.068,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 4,
    }),
  );
  frameGeo.center();
  const frameMesh = new THREE.Mesh(frameGeo, railMat);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  group.add(frameMesh);

  // 2. Back Porcelain matte glass plate (-Z side) with normalized UVs for centered G logo
  const backShape = createRoundedRectShape(0.692, 1.5, 0.104);
  const backGeo = trackGeo(
    new THREE.ExtrudeGeometry(backShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
    }),
  );
  backGeo.center();
  normalizePlanarUVs(backGeo);
  const backMesh = new THREE.Mesh(backGeo, backGlassMat);
  backMesh.name = 'pixel_back';
  backMesh.position.set(0, 0, -0.041);
  backMesh.userData.stickerable = true;
  group.add(backMesh);
  stickerableMeshes.push(backMesh);

  // 3. Pixel 9 Pro Floating Pill Camera Island on upper back
  const islandShape = createRoundedRectShape(0.56, 0.22, 0.108);
  const islandGeo = trackGeo(
    new THREE.ExtrudeGeometry(islandShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 4,
    }),
  );
  islandGeo.center();
  const islandMesh = new THREE.Mesh(islandGeo, visorMetalMat);
  islandMesh.position.set(0, 0.48, -0.056);
  islandMesh.castShadow = true;
  group.add(islandMesh);

  // Glossy black pill visor inset inside left/center of the capsule (x=+0.055 when viewed from -Z)
  const blackPillShape = createRoundedRectShape(0.39, 0.158, 0.078);
  const blackPillGeo = trackGeo(
    new THREE.ExtrudeGeometry(blackPillShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelThickness: 0.002,
      bevelSize: 0.002,
      bevelSegments: 2,
    }),
  );
  blackPillGeo.center();
  const blackPillMesh = new THREE.Mesh(blackPillGeo, darkGlassMat);
  blackPillMesh.position.set(0.052, 0.48, -0.074);
  group.add(blackPillMesh);

  // Triple optical lenses inside the black pill:
  // Wide (+0.172), Main (+0.052), and Rectangular Periscope Telephoto (-0.068)
  const outerRingGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.005, 24));
  outerRingGeo.rotateX(Math.PI / 2);
  const glassDiskGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.006, 20));
  glassDiskGeo.rotateX(Math.PI / 2);

  [0.172, 0.052].forEach((lx) => {
    const ring = new THREE.Mesh(outerRingGeo, lensRingMat);
    ring.position.set(lx, 0.48, -0.079);
    group.add(ring);

    const lensGlass = new THREE.Mesh(glassDiskGeo, opticsMat);
    lensGlass.position.set(lx, 0.48, -0.0805);
    group.add(lensGlass);
  });

  // Periscope rectangular telephoto cutout
  const teleBezelGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.064, 0.005));
  const teleBezel = new THREE.Mesh(teleBezelGeo, lensRingMat);
  teleBezel.position.set(-0.068, 0.48, -0.079);
  group.add(teleBezel);

  const teleGlassGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.04, 0.006));
  const teleGlass = new THREE.Mesh(teleGlassGeo, opticsMat);
  teleGlass.position.set(-0.068, 0.48, -0.0805);
  group.add(teleGlass);

  // Right-side Flash LED & Temperature Sensor inside the metallic capsule (-X side)
  const flashGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 18));
  flashGeo.rotateX(Math.PI / 2);
  const flashMesh = new THREE.Mesh(flashGeo, flashMat);
  flashMesh.position.set(-0.195, 0.512, -0.076);
  group.add(flashMesh);

  const sensorGeo = trackGeo(new THREE.CylinderGeometry(0.017, 0.017, 0.006, 18));
  sensorGeo.rotateX(Math.PI / 2);
  const sensorMesh = new THREE.Mesh(sensorGeo, portDarkMat);
  sensorMesh.position.set(-0.195, 0.448, -0.076);
  group.add(sensorMesh);

  // 4. Front Display Glass (+Z side) with thin black bezel + Porcelain wallpaper
  const frontShape = createRoundedRectShape(0.692, 1.5, 0.104);
  const frontGeo = trackGeo(new THREE.ShapeGeometry(frontShape));
  normalizePlanarUVs(frontGeo);
  const frontMesh = new THREE.Mesh(frontGeo, screenMat);
  frontMesh.name = 'pixel_screen';
  frontMesh.position.set(0, 0, 0.044);
  frontMesh.userData.stickerable = true;
  group.add(frontMesh);
  stickerableMeshes.push(frontMesh);

  // 5. Right-side (+X) Power button & Volume rocker pill
  const btnShape = createRoundedRectShape(0.016, 0.1, 0.007);
  const powerGeo = trackGeo(
    new THREE.ExtrudeGeometry(btnShape, { depth: 0.012, bevelEnabled: false }),
  );
  powerGeo.rotateY(Math.PI / 2);
  powerGeo.center();
  const powerBtn = new THREE.Mesh(powerGeo, visorMetalMat);
  powerBtn.position.set(0.369, 0.18, 0);
  group.add(powerBtn);

  const volShape = createRoundedRectShape(0.016, 0.21, 0.007);
  const volGeo = trackGeo(
    new THREE.ExtrudeGeometry(volShape, { depth: 0.012, bevelEnabled: false }),
  );
  volGeo.rotateY(Math.PI / 2);
  volGeo.center();
  const volBtn = new THREE.Mesh(volGeo, visorMetalMat);
  volBtn.position.set(0.369, -0.04, 0);
  group.add(volBtn);

  // 6. Bottom edge USB-C port, speaker grille slot, and SIM tray outline
  const usbcGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.008, 0.026));
  const usbcMesh = new THREE.Mesh(usbcGeo, portDarkMat);
  usbcMesh.position.set(0, -0.771, 0);
  group.add(usbcMesh);

  const speakerGeo = trackGeo(new THREE.BoxGeometry(0.115, 0.008, 0.018));
  const speakerMesh = new THREE.Mesh(speakerGeo, portDarkMat);
  speakerMesh.position.set(-0.165, -0.771, 0);
  group.add(speakerMesh);

  const simOutlineGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.004, 0.032));
  const simMesh = new THREE.Mesh(simOutlineGeo, antennaMat);
  simMesh.position.set(0.175, -0.771, 0);
  group.add(simMesh);

  // Subtle antenna band seams on left/right/top/bottom rails
  const sideBandGeo = trackGeo(new THREE.BoxGeometry(0.006, 0.012, 0.07));
  [-0.58, 0.58].forEach((by) => {
    [-0.366, 0.366].forEach((bx) => {
      const band = new THREE.Mesh(sideBandGeo, antennaMat);
      band.position.set(bx, by, 0);
      group.add(band);
    });
  });

  return {
    group,
    stickerableMeshes,
    interactivePhoneScreen: {
      screenMesh: frontMesh,
      screenMat,
      screenTex,
      canvas: screenTex.image as HTMLCanvasElement,
    },
    disposables: { geometries, materials, textures },
  };
}

function createClamshellShape(width: number, depth: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const hd = depth / 2;
  const frontR = Math.min(0.28, hw * 0.65, hd * 0.65);
  const rearR = Math.min(0.14, hw * 0.35, hd * 0.35);

  shape.moveTo(-hw + rearR, -hd);
  shape.lineTo(hw - rearR, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + rearR);
  shape.lineTo(hw, hd - frontR);
  shape.quadraticCurveTo(hw, hd, hw - frontR, hd);
  shape.lineTo(-hw + frontR, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - frontR);
  shape.lineTo(-hw, -hd + rearR);
  shape.quadraticCurveTo(-hw, -hd, -hw + rearR, -hd);
  return shape;
}

function createHorseshoeOuterPath(
  outerHalfW: number,
  frontY: number,
  rearY: number,
  rearHalfW: number,
  tipRadius: number,
): THREE.Path {
  // Creates a smooth parabolic U-arch with curved front apex at -Y (which rotates to +Z front)
  // and rounded left/right molar tips at +Y (which rotates to -Z rear).
  const path = new THREE.Path();
  // Start at inner rear of left arm, go around left tip to outer left flank
  path.moveTo(-rearHalfW + tipRadius * 2, rearY - tipRadius);
  path.quadraticCurveTo(-rearHalfW + tipRadius, rearY, -rearHalfW, rearY - tipRadius);
  // Left outer cheek curving smoothly into front incisor arch
  path.bezierCurveTo(
    -outerHalfW * 1.04,
    rearY * 0.2,
    -outerHalfW * 0.92,
    frontY * 0.88,
    0,
    frontY,
  );
  // Right outer cheek back to right molar tip
  path.bezierCurveTo(
    outerHalfW * 0.92,
    frontY * 0.88,
    outerHalfW * 1.04,
    rearY * 0.2,
    rearHalfW,
    rearY - tipRadius,
  );
  path.quadraticCurveTo(rearHalfW - tipRadius, rearY, rearHalfW - tipRadius * 2, rearY - tipRadius);
  return path;
}

function createMouthguardArchShape(
  outerHalfW: number,
  frontY: number,
  rearY: number,
  thickness: number,
): THREE.Shape {
  const outer = createHorseshoeOuterPath(outerHalfW, frontY, rearY, outerHalfW * 0.94, 0.036);
  const innerHalfW = outerHalfW - thickness;
  const innerFrontY = frontY + thickness;
  const innerRearHalfW = outerHalfW * 0.94 - thickness;

  const shape = new THREE.Shape(outer.getPoints(36));
  // Trace inner lingual curve back from right molar tip to left molar tip
  shape.bezierCurveTo(
    innerHalfW * 0.96,
    rearY * 0.18,
    innerHalfW * 0.84,
    innerFrontY * 0.86,
    0,
    innerFrontY,
  );
  shape.bezierCurveTo(
    -innerHalfW * 0.84,
    innerFrontY * 0.86,
    -innerHalfW * 0.96,
    rearY * 0.18,
    -innerRearHalfW,
    rearY - 0.036,
  );
  shape.closePath();
  return shape;
}

/**
 * Lime Green Mouthguard Clamshell Case in real-world scale: 1 unit = 100 mm.
 * Width: 84 mm (0.84), Depth: 78 mm (0.78), Height: 30 mm (0.30).
 * Interactive front push-button toggles the hinged lid open to reveal the mouthguard inside.
 */
export function buildMouthguardCaseModel(maxAnisotropy: number): ProceduralModelResult {
  const group = new THREE.Group();
  group.name = 'mouthguard_root';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const stickerableMeshes: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const limeTex = createLimeMouthguardCaseTexture(maxAnisotropy);
  textures.push(limeTex);

  const limeShellMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: limeTex,
      roughness: 0.34,
      metalness: 0.03,
      clearcoat: 0.32,
      clearcoatRoughness: 0.28,
    }),
  );

  const interiorBasinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x74b312,
      roughness: 0.56,
      metalness: 0.02,
    }),
  );

  const seamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x619909,
      roughness: 0.62,
      metalness: 0.02,
    }),
  );

  const claspMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xbaf23f,
      roughness: 0.22,
      metalness: 0.04,
      clearcoat: 0.42,
    }),
  );

  const ventMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4d7c0f,
      roughness: 0.78,
      metalness: 0.0,
    }),
  );

  const mouthguardOuterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf4fff9,
      roughness: 0.16,
      metalness: 0.0,
      ior: 1.44,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      transparent: true,
      opacity: 0.92,
    }),
  );

  const mouthguardGelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x8ef5dc,
      roughness: 0.2,
      metalness: 0.0,
      clearcoat: 0.75,
      transparent: true,
      opacity: 0.88,
    }),
  );

  // 1. Hollowed lower base shell (floor cap + raised rim walls)
  const capShape = createClamshellShape(0.84, 0.78);
  const capGeo = trackGeo(
    new THREE.ExtrudeGeometry(capShape, {
      depth: 0.038,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.022,
      bevelSegments: 4,
    }),
  );
  capGeo.rotateX(Math.PI / 2);
  capGeo.center();

  const bottomCapMesh = new THREE.Mesh(capGeo, limeShellMat);
  bottomCapMesh.name = 'mouthguard_bottom';
  bottomCapMesh.position.set(0, -0.103, 0);
  bottomCapMesh.castShadow = true;
  bottomCapMesh.receiveShadow = true;
  bottomCapMesh.userData.stickerable = true;
  group.add(bottomCapMesh);
  stickerableMeshes.push(bottomCapMesh);

  // Lower hollowed wall ring (outer 0.84x0.78 minus inner basin 0.72x0.66)
  const wallOuter = createClamshellShape(0.84, 0.78);
  wallOuter.holes.push(createClamshellShape(0.72, 0.66));
  const lowerWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(wallOuter, {
      depth: 0.072,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  lowerWallGeo.rotateX(-Math.PI / 2);
  const lowerWallMesh = new THREE.Mesh(lowerWallGeo, limeShellMat);
  lowerWallMesh.position.set(0, -0.076, 0);
  lowerWallMesh.castShadow = true;
  lowerWallMesh.receiveShadow = true;
  group.add(lowerWallMesh);

  // Dark-lime recessed interior tray floor
  const basinFloorGeo = trackGeo(new THREE.ShapeGeometry(createClamshellShape(0.73, 0.67)));
  basinFloorGeo.rotateX(-Math.PI / 2);
  const basinFloor = new THREE.Mesh(basinFloorGeo, interiorBasinMat);
  basinFloor.position.set(0, -0.068, 0);
  basinFloor.receiveShadow = true;
  group.add(basinFloor);

  // 2. Sculpted Anatomical U-Shaped Athletic Mouthguard cradled inside the lower basin
  const mouthguardGroup = new THREE.Group();
  mouthguardGroup.name = 'mouthguard_insert';
  mouthguardGroup.position.set(0, -0.066, 0.02);
  group.add(mouthguardGroup);

  // Occlusal bite base (U-horseshoe floor)
  const mgBiteShape = createMouthguardArchShape(0.26, -0.21, 0.19, 0.105);
  const mgBiteGeo = trackGeo(
    new THREE.ExtrudeGeometry(mgBiteShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
    }),
  );
  mgBiteGeo.rotateX(-Math.PI / 2);
  const mgBiteMesh = new THREE.Mesh(mgBiteGeo, mouthguardOuterMat);
  mgBiteMesh.position.y = 0.008;
  mgBiteMesh.castShadow = true;
  mgBiteMesh.receiveShadow = true;
  mouthguardGroup.add(mgBiteMesh);

  // Mint-aqua inner dental cushion pad nested in the bite trough
  const mgGelShape = createMouthguardArchShape(0.232, -0.184, 0.17, 0.056);
  const mgGelGeo = trackGeo(
    new THREE.ExtrudeGeometry(mgGelShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    }),
  );
  mgGelGeo.rotateX(-Math.PI / 2);
  const mgGelMesh = new THREE.Mesh(mgGelGeo, mouthguardGelMat);
  mgGelMesh.position.y = 0.024;
  mouthguardGroup.add(mgGelMesh);

  // Outer labial shield wall (curved outer rim rising up to cradle upper teeth)
  const mgOuterWallShape = createMouthguardArchShape(0.262, -0.212, 0.19, 0.026);
  const mgOuterWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(mgOuterWallShape, {
      depth: 0.066,
      bevelEnabled: true,
      bevelThickness: 0.007,
      bevelSize: 0.007,
      bevelSegments: 3,
    }),
  );
  mgOuterWallGeo.rotateX(-Math.PI / 2);
  const mgOuterWallMesh = new THREE.Mesh(mgOuterWallGeo, mouthguardOuterMat);
  mgOuterWallMesh.position.y = 0.018;
  mgOuterWallMesh.castShadow = true;
  mouthguardGroup.add(mgOuterWallMesh);

  // Inner lingual rim wall (shorter inner curved arch forming the tooth channel)
  const mgInnerWallShape = createMouthguardArchShape(0.182, -0.132, 0.178, 0.022);
  const mgInnerWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(mgInnerWallShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 3,
    }),
  );
  mgInnerWallGeo.rotateX(-Math.PI / 2);
  const mgInnerWallMesh = new THREE.Mesh(mgInnerWallGeo, mouthguardOuterMat);
  mgInnerWallMesh.position.y = 0.018;
  mouthguardGroup.add(mgInnerWallMesh);

  // Subtle breathing slot relief on front labial wall
  const breathSlotGeo = trackGeo(new THREE.BoxGeometry(0.065, 0.012, 0.02));
  const breathSlot = new THREE.Mesh(breathSlotGeo, mouthguardGelMat);
  breathSlot.position.set(0, 0.026, 0.198);
  mouthguardGroup.add(breathSlot);

  // 3. Hinged Upper Lid Pivot at rear spine (-Z edge)
  const lidPivot = new THREE.Group();
  lidPivot.name = 'mouthguard_lid_pivot';
  lidPivot.position.set(0, 0.002, -0.408);
  group.add(lidPivot);

  // Upper domed lid cap (stickerable top face sits at world y = +0.144 when closed)
  const lidCapMesh = new THREE.Mesh(capGeo, limeShellMat);
  lidCapMesh.name = 'mouthguard_lid';
  lidCapMesh.position.set(0, 0.101, 0.408);
  lidCapMesh.castShadow = true;
  lidCapMesh.receiveShadow = true;
  lidCapMesh.userData.stickerable = true;
  lidPivot.add(lidCapMesh);
  stickerableMeshes.push(lidCapMesh);

  // Upper hollowed rim walls descending from lid cap
  const upperWallGeo = trackGeo(
    new THREE.ExtrudeGeometry(wallOuter, {
      depth: 0.072,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    }),
  );
  upperWallGeo.rotateX(Math.PI / 2);
  const upperWallMesh = new THREE.Mesh(upperWallGeo, limeShellMat);
  upperWallMesh.position.set(0, 0.074, 0.408);
  upperWallMesh.castShadow = true;
  lidPivot.add(upperWallMesh);

  // Dark-lime inner lid cavity ceiling (visible when lid is swung open)
  const lidCeilingGeo = trackGeo(new THREE.ShapeGeometry(createClamshellShape(0.73, 0.67)));
  lidCeilingGeo.rotateX(Math.PI / 2);
  const lidCeiling = new THREE.Mesh(lidCeilingGeo, interiorBasinMat);
  lidCeiling.position.set(0, 0.066, 0.408);
  lidPivot.add(lidCeiling);

  // Upper latch hook tab on lid front lip
  const upperHookGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.02, 0.024));
  const upperHook = new THREE.Mesh(upperHookGeo, seamMat);
  upperHook.position.set(0, 0.018, 0.82);
  lidPivot.add(upperHook);

  // Subtle rear breather vent pills on top of lid (swing open with lid)
  const ventShape = createRoundedRectShape(0.07, 0.022, 0.01);
  const ventGeo = trackGeo(new THREE.ShapeGeometry(ventShape));
  ventGeo.rotateX(-Math.PI / 2);
  [-0.14, 0, 0.14].forEach((vx) => {
    const vent = new THREE.Mesh(ventGeo, ventMat);
    vent.position.set(vx, 0.144, 0.148);
    lidPivot.add(vent);
  });

  // 4. Front Push-Button Latch Housing & Clickable Button (+Z edge)
  const buttonHousingGeo = trackGeo(new THREE.BoxGeometry(0.27, 0.095, 0.032));
  const buttonHousing = new THREE.Mesh(buttonHousingGeo, seamMat);
  buttonHousing.position.set(0, -0.004, 0.404);
  group.add(buttonHousing);

  const buttonGroup = new THREE.Group();
  const buttonRestZ = 0.422;
  buttonGroup.position.set(0, 0.002, buttonRestZ);
  group.add(buttonGroup);

  const claspShape = createRoundedRectShape(0.23, 0.074, 0.028);
  const claspGeo = trackGeo(
    new THREE.ExtrudeGeometry(claspShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 3,
    }),
  );
  claspGeo.center();
  const buttonMesh = new THREE.Mesh(claspGeo, claspMat);
  buttonMesh.name = 'mouthguard_button';
  buttonMesh.castShadow = true;
  buttonGroup.add(buttonMesh);

  // Tactile horizontal push-grip ridges on front button face
  const ridgeGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.007, 0.008));
  [-0.014, 0, 0.014].forEach((ry) => {
    const ridge = new THREE.Mesh(ridgeGeo, seamMat);
    ridge.position.set(0, ry, 0.019);
    buttonGroup.add(ridge);
  });

  // 5. Rear living-hinge spine (-Z edge)
  const hingeGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.48, 12));
  hingeGeo.rotateZ(Math.PI / 2);
  const hingeMesh = new THREE.Mesh(hingeGeo, seamMat);
  hingeMesh.position.set(0, 0.002, -0.408);
  group.add(hingeMesh);

  return {
    group,
    stickerableMeshes,
    interactiveLid: {
      mode: 'latch',
      defaultOpen: false,
      buttonMeshes: [buttonGroup],
      buttonTravelMesh: buttonGroup,
      buttonRestZ,
      lidPivot,
      closedRotX: 0,
      openRotX: -1.78,
    },
    disposables: { geometries, materials, textures },
  };
}

/**
 * Sleek closed anodized aluminum laptop lid target (340 x 235 x 16 mm).
 */
export function buildLaptopLidModel(maxAnisotropy: number): ProceduralModelResult {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const stickerableMeshes: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const width = 3.4;
  const depth = 2.35;
  const radius = 0.14;

  const lidTex = trackTex(createLaptopLidTexture(maxAnisotropy));

  // Brushed space-gray anodized aluminum for top lid
  const lidMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: lidTex,
      roughness: 0.34,
      metalness: 0.72,
      clearcoat: 0.18,
      clearcoatRoughness: 0.42,
    }),
  );

  // Darker CNC aluminum lower unibody chassis
  const baseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x626770,
      roughness: 0.42,
      metalness: 0.78,
    }),
  );

  // Machined metallic hinge & port trim
  const hingeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2c3036,
      roughness: 0.24,
      metalness: 0.88,
    }),
  );

  // Matte silicone feet & port interiors
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );

  // Subtle aluminum front thumb notch edge
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9aa0a8,
      roughness: 0.26,
      metalness: 0.85,
    }),
  );

  // 1. Four low-profile silicone rubber feet resting at y = 0
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 0.022, 20));
  const footOffsets: [number, number][] = [
    [-width * 0.41, -depth * 0.39],
    [width * 0.41, -depth * 0.39],
    [-width * 0.41, depth * 0.39],
    [width * 0.41, depth * 0.39],
  ];
  for (const [fx, fz] of footOffsets) {
    const foot = new THREE.Mesh(footGeo, rubberMat);
    foot.position.set(fx, 0.011, fz);
    foot.castShadow = true;
    foot.receiveShadow = true;
    group.add(foot);
  }

  // 2. Lower unibody base slab
  const baseShape = createRoundedRectShape(width, depth, radius);
  const baseGeo = trackGeo(
    new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.078,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.016,
      bevelSegments: 4,
      curveSegments: 16,
    }),
  );
  baseGeo.rotateX(Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.116;
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // 3. Recessed thin seam gasket between base & closed lid
  const seamShape = createRoundedRectShape(width - 0.05, depth - 0.05, radius - 0.02);
  const seamGeo = trackGeo(
    new THREE.ExtrudeGeometry(seamShape, {
      depth: 0.012,
      bevelEnabled: false,
      curveSegments: 12,
    }),
  );
  seamGeo.rotateX(Math.PI / 2);
  const seamMesh = new THREE.Mesh(seamGeo, rubberMat);
  seamMesh.position.y = 0.128;
  group.add(seamMesh);

  // 4. Upper closed aluminum lid slab (primary flat decal target)
  const lidShape = createRoundedRectShape(width, depth, radius);
  const lidGeo = trackGeo(
    new THREE.ExtrudeGeometry(lidShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 4,
      curveSegments: 16,
    }),
  );
  lidGeo.rotateX(Math.PI / 2);
  const lidMesh = new THREE.Mesh(lidGeo, lidMat);
  lidMesh.name = 'laptop_lid_shell';
  lidMesh.position.y = 0.172;
  lidMesh.castShadow = true;
  lidMesh.receiveShadow = true;
  group.add(lidMesh);

  // Dedicated flat UV-mapped top sticker canvas sitting seamlessly flush on the lid
  const lidTopGeo = trackGeo(new THREE.ShapeGeometry(createRoundedRectShape(width - 0.06, depth - 0.06, radius - 0.02), 16));
  // Normalize UVs [0..1]
  {
    const pos = lidTopGeo.attributes.position;
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (pos.getX(i) + (width - 0.06) / 2) / (width - 0.06);
      uv[i * 2 + 1] = (pos.getY(i) + (depth - 0.06) / 2) / (depth - 0.06);
    }
    lidTopGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  lidTopGeo.rotateX(-Math.PI / 2);
  const lidTopMesh = new THREE.Mesh(lidTopGeo, lidMat);
  lidTopMesh.name = 'laptop_lid_top';
  lidTopMesh.position.y = 0.1848;
  lidTopMesh.receiveShadow = true;
  lidTopMesh.userData.stickerable = true;
  group.add(lidTopMesh);
  stickerableMeshes.push(lidTopMesh);

  // 5. Rear machined hinge bar (-Z)
  const hingeGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, width * 0.72, 16));
  hingeGeo.rotateZ(Math.PI / 2);
  const hingeBar = new THREE.Mesh(hingeGeo, hingeMat);
  hingeBar.position.set(0, 0.125, -depth / 2 - 0.008);
  hingeBar.castShadow = true;
  group.add(hingeBar);

  // 6. Front thumb-lift scoop notch (+Z)
  const notchGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.026, 0.022));
  const notch = new THREE.Mesh(notchGeo, trimMat);
  notch.position.set(0, 0.118, depth / 2 + 0.012);
  group.add(notch);

  // 7. Side USB-C ports and speaker vent detailing (-X and +X)
  const portGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.024, 0.092));
  const portLeftZs = [-0.42, -0.22, -0.02];
  for (const pz of portLeftZs) {
    const port = new THREE.Mesh(portGeo, rubberMat);
    port.position.set(-width / 2 - 0.012, 0.078, pz);
    group.add(port);
  }
  const hdmiPort = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.028, 0.15)), rubberMat);
  hdmiPort.position.set(width / 2 + 0.012, 0.078, -0.35);
  group.add(hdmiPort);
  const audioJack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 12)), rubberMat);
  audioJack.rotation.z = Math.PI / 2;
  audioJack.position.set(width / 2 + 0.012, 0.078, -0.14);
  group.add(audioJack);

  // Subtle side speaker grille trim slots
  const ventGeo = trackGeo(new THREE.BoxGeometry(0.014, 0.012, 0.28));
  [-1, 1].forEach((side) => {
    const vent = new THREE.Mesh(ventGeo, rubberMat);
    vent.position.set(side * (width / 2 + 0.012), 0.055, 0.65);
    group.add(vent);
  });

  return {
    group,
    stickerableMeshes,
    disposables: { geometries, materials, textures },
  };
}

/**
 * Modern insulated wide-mouth stainless steel water bottle target (80 x 240 mm).
 */
export function buildWaterBottleModel(maxAnisotropy: number): ProceduralModelResult {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const stickerableMeshes: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const bodyTex = trackTex(createWaterBottleTexture(maxAnisotropy));

  // Powder-coat slate-teal bottle body (primary decal wrap surface)
  const bodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: bodyTex,
      roughness: 0.56,
      metalness: 0.14,
      clearcoat: 0.08,
      clearcoatRoughness: 0.65,
    }),
  );

  // Protective matte silicone boot at base
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a3f46,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );

  // Exposed brushed stainless steel neck collar
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd6dbe0,
      roughness: 0.22,
      metalness: 0.94,
    }),
  );

  // Matte polymer screw cap & carry loop
  const capMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2024,
      roughness: 0.68,
      metalness: 0.05,
    }),
  );

  const gasketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4b5159,
      roughness: 0.85,
      metalness: 0.0,
    }),
  );

  // 1. Protective silicone base boot resting at y = 0
  const bootPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.365, 0.0),
    new THREE.Vector2(0.415, 0.025),
    new THREE.Vector2(0.432, 0.085),
    new THREE.Vector2(0.432, 0.375),
    new THREE.Vector2(0.41, 0.382),
  ];
  const bootGeo = trackGeo(new THREE.LatheGeometry(bootPts, 48));
  const bootMesh = new THREE.Mesh(bootGeo, bootMat);
  bootMesh.castShadow = true;
  bootMesh.receiveShadow = true;
  group.add(bootMesh);

  // 2. Main insulated powder-coated cylindrical body (stickerable)
  const bodyPts = [
    new THREE.Vector2(0.405, 0.34),
    new THREE.Vector2(0.412, 0.42),
    new THREE.Vector2(0.412, 1.56),
    new THREE.Vector2(0.408, 1.66),
    new THREE.Vector2(0.388, 1.76),
    new THREE.Vector2(0.345, 1.84),
    new THREE.Vector2(0.312, 1.9),
    new THREE.Vector2(0.312, 1.93),
  ];
  const bodyGeo = trackGeo(new THREE.LatheGeometry(bodyPts, 56));
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'water_bottle_body';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.userData.stickerable = true;
  group.add(bodyMesh);
  stickerableMeshes.push(bodyMesh);

  // 3. Brushed stainless steel wide-mouth neck collar
  const neckPts = [
    new THREE.Vector2(0.305, 1.925),
    new THREE.Vector2(0.316, 1.935),
    new THREE.Vector2(0.316, 2.045),
    new THREE.Vector2(0.3, 2.055),
  ];
  const neckGeo = trackGeo(new THREE.LatheGeometry(neckPts, 48));
  const neckMesh = new THREE.Mesh(neckGeo, steelMat);
  neckMesh.castShadow = true;
  neckMesh.receiveShadow = true;
  group.add(neckMesh);

  // 4. Silicone sealing gasket ring
  const gasketGeo = trackGeo(new THREE.TorusGeometry(0.312, 0.011, 10, 44));
  gasketGeo.rotateX(Math.PI / 2);
  const gasket = new THREE.Mesh(gasketGeo, gasketMat);
  gasket.position.y = 2.055;
  group.add(gasket);

  // 5. Matte black wide-mouth screw cap
  const capPts = [
    new THREE.Vector2(0.0, 2.31),
    new THREE.Vector2(0.285, 2.31),
    new THREE.Vector2(0.322, 2.285),
    new THREE.Vector2(0.325, 2.065),
    new THREE.Vector2(0.31, 2.055),
  ];
  const capGeo = trackGeo(new THREE.LatheGeometry(capPts, 44));
  const capMesh = new THREE.Mesh(capGeo, capMat);
  capMesh.castShadow = true;
  capMesh.receiveShadow = true;
  group.add(capMesh);

  // Subtle vertical grip rib on cap side bosses
  const pivotGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.068, 20));
  pivotGeo.rotateZ(Math.PI / 2);
  [-1, 1].forEach((side) => {
    const boss = new THREE.Mesh(pivotGeo, capMat);
    boss.position.set(side * 0.325, 2.18, 0);
    boss.castShadow = true;
    group.add(boss);

    const pin = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.076, 16)),
      steelMat,
    );
    pin.rotation.z = Math.PI / 2;
    pin.position.set(side * 0.325, 2.18, 0);
    group.add(pin);
  });

  // 6. Hinged curved carry handle loop arching cleanly above cap
  const loopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.33, 2.19, 0),
    new THREE.Vector3(-0.31, 2.46, 0),
    new THREE.Vector3(-0.15, 2.66, 0),
    new THREE.Vector3(0, 2.71, 0),
    new THREE.Vector3(0.15, 2.66, 0),
    new THREE.Vector3(0.31, 2.46, 0),
    new THREE.Vector3(0.33, 2.19, 0),
  ]);
  const loopGeo = trackGeo(new THREE.TubeGeometry(loopCurve, 32, 0.032, 12, false));
  loopGeo.scale(1, 1, 1.85);
  const loopMesh = new THREE.Mesh(loopGeo, capMat);
  loopMesh.castShadow = true;
  group.add(loopMesh);

  return {
    group,
    stickerableMeshes,
    disposables: { geometries, materials, textures },
  };
}

/**
 * Helper to create a curved 7-ply popsicle skateboard surface geometry aligned so
 * the bottom graphic side faces +Z (toward the camera) with nose/tail kicks curving -Z.
 */
function buildCurvedDeckSurface(
  width: number,
  length: number,
  zOffset: number,
  segX: number,
  segY: number,
): THREE.BufferGeometry {
  const halfW = width / 2;
  const halfL = length / 2;
  const straightHalf = halfL - halfW; // semicircular nose & tail tips

  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iy = 0; iy <= segY; iy++) {
    const vRaw = iy / segY;
    // Cosine-clustered sampling gives dense, smooth vertices around rounded nose & tail tips
    const v = 0.5 - 0.5 * Math.cos(vRaw * Math.PI);
    const y = (v - 0.5) * length;
    const absY = Math.abs(y);

    // Taper width smoothly into popsicle semicircular nose & tail
    let localHalfW = halfW;
    if (absY > straightHalf) {
      const dy = Math.min(halfW, absY - straightHalf);
      localHalfW = Math.sqrt(Math.max(0.0001, halfW * halfW - dy * dy));
    }

    // Gentle nose & tail kick curving toward -Z (grip side)
    let kickZ = 0;
    const kickStart = halfL * 0.54;
    if (absY > kickStart) {
      const t = (absY - kickStart) / (halfL - kickStart);
      kickZ = -Math.pow(t, 1.65) * 0.24;
    }

    for (let ix = 0; ix <= segX; ix++) {
      const u = ix / segX;
      const xNorm = u * 2 - 1;
      const x = xNorm * localHalfW;
      // Subtle cross-deck concave curving toward -Z
      const concaveZ = -Math.pow(Math.abs(xNorm), 2) * 0.022;
      positions.push(x, y, zOffset + kickZ + concaveZ);
      uvs.push(u, v);
    }
  }

  const row = segX + 1;
  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Classic 7-ply maple popsicle skateboard deck target (203 x 812 mm) with trucks and wheels.
 */
export function buildSkateboardModel(maxAnisotropy: number): ProceduralModelResult {
  const group = new THREE.Group();
  const boardTilt = new THREE.Group();
  boardTilt.rotation.x = -0.18;
  boardTilt.rotation.y = 0.08;
  group.add(boardTilt);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const stickerableMeshes: THREE.Mesh[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const width = 0.84;
  const length = 3.16;
  const thickness = 0.052;

  const mapleTex = trackTex(createSkateboardDeckTexture(maxAnisotropy));
  const gripTex = trackTex(createSkateboardGripTexture(maxAnisotropy));

  // Warm satin natural maple bottom surface (primary sticker target)
  const mapleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: mapleTex,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.25,
      clearcoatRoughness: 0.36,
    }),
  );

  // Gritty matte charcoal grip-tape back surface
  const gripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: gripTex,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  // Multi-ply edge laminate
  const plyEdgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb9824f,
      roughness: 0.65,
      metalness: 0.0,
    }),
  );

  // Brushed aluminum trucks & hardware
  const metalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0d4da,
      roughness: 0.26,
      metalness: 0.88,
    }),
  );

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      roughness: 0.36,
      metalness: 0.82,
    }),
  );

  // Terracotta urethane bushings
  const bushingMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcf5633,
      roughness: 0.52,
      metalness: 0.0,
    }),
  );

  // Warm cream satin urethane wheels with crisp rim contrast against white studio
  const wheelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3dac2,
      roughness: 0.48,
      metalness: 0.04,
    }),
  );

  const segX = 20;
  const segY = 64;

  // 1. Front maple graphic surface (+Z outward normal)
  const bottomGeo = trackGeo(buildCurvedDeckSurface(width, length, thickness / 2, segX, segY));
  const bottomMesh = new THREE.Mesh(bottomGeo, mapleMat);
  bottomMesh.name = 'skateboard_bottom';
  bottomMesh.castShadow = true;
  bottomMesh.receiveShadow = true;
  bottomMesh.userData.stickerable = true;
  boardTilt.add(bottomMesh);
  stickerableMeshes.push(bottomMesh);

  // 2. Back grip-tape surface (-Z outward normal)
  const topGeo = trackGeo(buildCurvedDeckSurface(width, length, -thickness / 2, segX, segY));
  {
    const idx = topGeo.getIndex()!;
    const flipped = new Uint32Array(idx.count);
    for (let i = 0; i < idx.count; i += 3) {
      flipped[i] = idx.getX(i);
      flipped[i + 1] = idx.getX(i + 2);
      flipped[i + 2] = idx.getX(i + 1);
    }
    topGeo.setIndex(new THREE.BufferAttribute(flipped, 1));
    topGeo.computeVertexNormals();
  }
  const topMesh = new THREE.Mesh(topGeo, gripMat);
  topMesh.name = 'skateboard_grip';
  topMesh.castShadow = true;
  topMesh.receiveShadow = true;
  boardTilt.add(topMesh);

  // 3. Stitched perimeter ply-edge rim closing the gap between maple & grip faces
  {
    const bPos = bottomGeo.attributes.position;
    const tPos = topGeo.attributes.position;
    const row = segX + 1;
    const rimVerts: number[] = [];
    const rimIndices: number[] = [];

    const perimeter: number[] = [];
    // Bottom edge left -> right
    for (let ix = 0; ix <= segX; ix++) perimeter.push(ix);
    // Right edge bottom -> top
    for (let iy = 1; iy <= segY; iy++) perimeter.push(iy * row + segX);
    // Top edge right -> left
    for (let ix = segX - 1; ix >= 0; ix--) perimeter.push(segY * row + ix);
    // Left edge top -> bottom
    for (let iy = segY - 1; iy >= 0; iy--) perimeter.push(iy * row);

    for (let i = 0; i < perimeter.length; i++) {
      const idx = perimeter[i];
      rimVerts.push(bPos.getX(idx), bPos.getY(idx), bPos.getZ(idx));
      rimVerts.push(tPos.getX(idx), tPos.getY(idx), tPos.getZ(idx));
    }

    for (let i = 0; i < perimeter.length - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      rimIndices.push(a, c, d, a, d, b);
    }

    const rimGeo = trackGeo(new THREE.BufferGeometry());
    rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rimVerts, 3));
    rimGeo.setIndex(rimIndices);
    rimGeo.computeVertexNormals();
    const rimMesh = new THREE.Mesh(rimGeo, plyEdgeMat);
    rimMesh.castShadow = true;
    boardTilt.add(rimMesh);
  }

  // 4. Twin aluminum skateboard trucks + 4 urethane wheels on front (+Z) side
  const wheelProfile = [
    new THREE.Vector2(0.0, -0.068),
    new THREE.Vector2(0.095, -0.068),
    new THREE.Vector2(0.118, -0.048),
    new THREE.Vector2(0.122, 0.0),
    new THREE.Vector2(0.118, 0.048),
    new THREE.Vector2(0.095, 0.068),
    new THREE.Vector2(0.0, 0.068),
  ];
  const wheelGeo = trackGeo(new THREE.LatheGeometry(wheelProfile, 28));
  wheelGeo.rotateZ(Math.PI / 2);

  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 6));
  boltGeo.rotateX(Math.PI / 2);

  const truckYs = [-0.82, 0.82];
  for (const ty of truckYs) {
    const truck = new THREE.Group();
    truck.position.set(0, ty, thickness / 2 + 0.002);
    boardTilt.add(truck);

    // Baseplate
    const plate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.24, 0.34, 0.028)),
      metalMat,
    );
    plate.position.z = 0.014;
    plate.castShadow = true;
    truck.add(plate);

    // 4 mounting bolts per truck
    [
      [-0.08, -0.115],
      [0.08, -0.115],
      [-0.08, 0.115],
      [0.08, 0.115],
    ].forEach(([bx, by]) => {
      const bolt = new THREE.Mesh(boltGeo, darkMetalMat);
      bolt.position.set(bx, by, 0.032);
      truck.add(bolt);
    });

    // Pivot cup & hanger riser
    const bushing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.044, 0.048, 0.072, 16)),
      bushingMat,
    );
    bushing.rotation.x = Math.PI / 2;
    bushing.position.set(0, ty > 0 ? -0.02 : 0.02, 0.068);
    truck.add(bushing);

    const kingpinNut = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.034, 6)),
      darkMetalMat,
    );
    kingpinNut.rotation.x = Math.PI / 2;
    kingpinNut.position.set(0, ty > 0 ? -0.02 : 0.02, 0.112);
    truck.add(kingpinNut);

    // Cast hanger crossbar
    const hanger = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.62, 16)),
      metalMat,
    );
    hanger.rotation.z = Math.PI / 2;
    hanger.position.z = 0.145;
    hanger.castShadow = true;
    truck.add(hanger);

    // Steel axle rod
    const axle = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.88, 12)),
      darkMetalMat,
    );
    axle.rotation.z = Math.PI / 2;
    axle.position.z = 0.145;
    truck.add(axle);

    // Left & right urethane wheels + recessed bearings
    [-0.365, 0.365].forEach((wx) => {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(wx, 0, 0.145);
      wheel.castShadow = true;
      wheel.receiveShadow = true;
      truck.add(wheel);

      const hub = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.144, 16)),
        darkMetalMat,
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0, 0.145);
      truck.add(hub);
    });
  }

  // Center deck vertically so bottom tip rests cleanly near y = 0
  boardTilt.position.y = length / 2 - 0.03;

  return {
    group,
    stickerableMeshes,
    disposables: { geometries, materials, textures },
  };
}

export function buildModelById(
  id: TargetObjectId,
  maxAnisotropy: number,
): ProceduralModelResult {
  switch (id) {
    case 'chromebook':
      return buildChromebookModel(maxAnisotropy);
    case 'laptop_lid':
      return buildLaptopLidModel(maxAnisotropy);
    case 'water_bottle':
      return buildWaterBottleModel(maxAnisotropy);
    case 'skateboard':
      return buildSkateboardModel(maxAnisotropy);
    case 'pixel':
      return buildPixelModel(maxAnisotropy);
    case 'mouthguard':
      return buildMouthguardCaseModel(maxAnisotropy);
  }
}

export interface RackSlotAnchor {
  index: number;
  tier: number;
  face: number;
  anchor: THREE.Group;
  hitMesh: THREE.Mesh;
}

/**
 * Low-poly spinning wire postcard rack (4 tiers x 4 faces = 16 pockets).
 */
export function buildPostcardRackModel(): {
  group: THREE.Group;
  turntable: THREE.Group;
  slotAnchors: RackSlotAnchor[];
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] };
} {
  const group = new THREE.Group();
  const turntable = new THREE.Group();
  group.add(turntable);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const rackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0ccc6,
      roughness: 0.6,
      metalness: 0.08,
      flatShading: true,
    }),
  );

  // Helper to build a square-profile low-poly strut between two 3D points
  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const addStrut = (
    parent: THREE.Object3D,
    a: [number, number, number],
    b: [number, number, number],
    thickness = 0.024,
  ) => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 0.0001) return;
    const mesh = new THREE.Mesh(unitBoxGeo, rackMat);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.scale.set(thickness, len, thickness);
    mesh.castShadow = true;
    parent.add(mesh);
  };

  // 1. Chamfered 10-sided pedestal base
  const baseLowerGeo = trackGeo(new THREE.CylinderGeometry(0.92, 0.92, 0.11, 10));
  const baseLower = new THREE.Mesh(baseLowerGeo, rackMat);
  baseLower.position.y = 0.055;
  baseLower.castShadow = true;
  baseLower.receiveShadow = true;
  group.add(baseLower);

  const baseBevelGeo = trackGeo(new THREE.CylinderGeometry(0.78, 0.92, 0.075, 10));
  const baseBevel = new THREE.Mesh(baseBevelGeo, rackMat);
  baseBevel.position.y = 0.1475;
  baseBevel.castShadow = true;
  baseBevel.receiveShadow = true;
  group.add(baseBevel);

  // 2. Central octagonal vertical pole
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 3.85, 8));
  const pole = new THREE.Mesh(poleGeo, rackMat);
  pole.position.y = 2.08;
  pole.castShadow = true;
  turntable.add(pole);

  // 3. Faceted 8-sided gem / crystal finial at top
  const finialPts = [
    new THREE.Vector2(0.068, 0),
    new THREE.Vector2(0.138, 0.075),
    new THREE.Vector2(0.145, 0.155),
    new THREE.Vector2(0.098, 0.245),
    new THREE.Vector2(0, 0.295),
  ];
  const finialGeo = trackGeo(new THREE.LatheGeometry(finialPts, 8));
  const finial = new THREE.Mesh(finialGeo, rackMat);
  finial.position.y = 4.0;
  finial.castShadow = true;
  turntable.add(finial);

  // 4. Lower faceted collar hub + radial spokes supporting the bottom tier
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.145, 0.145, 0.085, 8));
  const bottomHub = new THREE.Mesh(hubGeo, rackMat);
  bottomHub.position.y = 0.78;
  turntable.add(bottomHub);

  const topHubGeo = trackGeo(new THREE.CylinderGeometry(0.105, 0.105, 0.055, 8));
  const topHub = new THREE.Mesh(topHubGeo, rackMat);
  topHub.position.y = 3.52;
  turntable.add(topHub);

  const slotAnchors: RackSlotAnchor[] = [];
  const tiers = 4;
  const faces = 4;
  const tierYs = [1.32, 2.04, 2.76, 3.48];
  const frameRadius = 0.46;

  // Radial spokes at top (y=3.48) and bottom hub (y=0.78) to each face's vertical side rails
  for (let f = 0; f < faces; f++) {
    const angle = (f / faces) * Math.PI * 2;
    const faceGroup = new THREE.Group();
    faceGroup.rotation.y = angle;
    turntable.add(faceGroup);

    // Top diagonal spokes from pole hub out to corners
    addStrut(faceGroup, [0, 3.52, 0], [-frameRadius, 3.48, frameRadius], 0.022);
    // Bottom hub spokes out to inner vertical rails
    addStrut(faceGroup, [0, 0.78, 0], [0, 0.78, frameRadius], 0.022);

    // Continuous vertical spine rails behind pocket side edges
    addStrut(faceGroup, [-0.19, 0.78, frameRadius - 0.01], [-0.19, 3.48, frameRadius - 0.01], 0.022);
    addStrut(faceGroup, [0.19, 0.78, frameRadius - 0.01], [0.19, 3.48, frameRadius - 0.01], 0.022);

    for (let t = 0; t < tiers; t++) {
      const ty = tierYs[t];

      // Horizontal square perimeter rail on this face at tier height
      addStrut(
        faceGroup,
        [-frameRadius, ty, frameRadius],
        [frameRadius, ty, frameRadius],
        0.024,
      );

      // Tapered open wire side-cradles (left & right wings)
      [-1, 1].forEach((side) => {
        const outerTopX = side * 0.34;
        const outerBotX = side * 0.29;
        const innerX = side * 0.19;

        // Top outward flare
        addStrut(faceGroup, [outerTopX, ty, frameRadius], [outerTopX, ty - 0.02, frameRadius + 0.14], 0.022);
        // Outer angled side drop (slants slightly inward from top to bottom)
        addStrut(
          faceGroup,
          [outerTopX, ty - 0.02, frameRadius + 0.14],
          [outerBotX, ty - 0.56, frameRadius + 0.085],
          0.022,
        );
        // Bottom short horizontal lip return
        addStrut(
          faceGroup,
          [outerBotX, ty - 0.56, frameRadius + 0.085],
          [innerX, ty - 0.56, frameRadius + 0.075],
          0.022,
        );
        // Inner vertical return bar
        addStrut(
          faceGroup,
          [innerX, ty - 0.56, frameRadius + 0.075],
          [innerX, ty - 0.02, frameRadius + 0.02],
          0.02,
        );
      });

      // Pocket container for sticker card + hit plane
      const pocket = new THREE.Group();
      pocket.position.set(0, ty - 0.28, frameRadius + 0.055);
      pocket.rotation.x = -0.09;
      faceGroup.add(pocket);

      const anchor = new THREE.Group();
      pocket.add(anchor);

      const hitPlaneGeo = trackGeo(new THREE.PlaneGeometry(0.62, 0.58));
      const hitMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xa3e635,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const hitMesh = new THREE.Mesh(hitPlaneGeo, hitMat);
      hitMesh.position.set(0, 0, 0.02);
      const index = t * faces + f;
      hitMesh.userData.rackSlotIndex = index;
      pocket.add(hitMesh);

      slotAnchors.push({ index, tier: t, face: f, anchor, hitMesh });
    }
  }

  return {
    group,
    turntable,
    slotAnchors,
    disposables: { geometries, materials },
  };
}

/**
 * Small low-poly wire paper bin matching the faceted wire-mesh aesthetic of buildPostcardRackModel.
 */
export function buildWireBinModel(): {
  group: THREE.Group;
  binRoot: THREE.Group;
  insideAnchor: THREE.Group;
  dropMesh: THREE.Mesh;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[] };
} {
  const group = new THREE.Group();
  const binRoot = new THREE.Group();
  group.add(binRoot);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const wireMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0ccc6,
      roughness: 0.6,
      metalness: 0.08,
      flatShading: true,
    }),
  );

  const unitBoxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const addStrut = (
    parent: THREE.Object3D,
    a: [number, number, number],
    b: [number, number, number],
    thickness = 0.024,
  ) => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    if (len < 0.0001) return;
    const mesh = new THREE.Mesh(unitBoxGeo, wireMat);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.scale.set(thickness, len, thickness);
    mesh.castShadow = true;
    parent.add(mesh);
  };

  // 1. Chamfered 10-sided solid base disc matching the rack's pedestal
  const baseLowerGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 10));
  const baseLower = new THREE.Mesh(baseLowerGeo, wireMat);
  baseLower.position.y = 0.03;
  baseLower.castShadow = true;
  baseLower.receiveShadow = true;
  binRoot.add(baseLower);

  const baseBevelGeo = trackGeo(new THREE.CylinderGeometry(0.4, 0.45, 0.045, 10));
  const baseBevel = new THREE.Mesh(baseBevelGeo, wireMat);
  baseBevel.position.y = 0.0825;
  baseBevel.castShadow = true;
  baseBevel.receiveShadow = true;
  binRoot.add(baseBevel);

  // 2. Tapered 10-sided open wire wastebasket ribs, hoops & diagonal criss-cross mesh
  const sides = 10;
  const botY = 0.1;
  const midY = 0.64;
  const topY = 1.24;
  const rBot = 0.39;
  const rMid = 0.47;
  const rTop = 0.56;

  const ringPoint = (idx: number, radius: number, y: number): [number, number, number] => {
    const angle = (idx / sides) * Math.PI * 2 + Math.PI / sides;
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  };

  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;

    const pBotA = ringPoint(i, rBot, botY);
    const pBotB = ringPoint(next, rBot, botY);
    const pMidA = ringPoint(i, rMid, midY);
    const pMidB = ringPoint(next, rMid, midY);
    const pTopA = ringPoint(i, rTop, topY);
    const pTopB = ringPoint(next, rTop, topY);

    // Main angled vertical rib
    addStrut(binRoot, pBotA, pTopA, 0.025);

    // Horizontal rings (bottom anchor, mid band, thicker top rolled rim)
    addStrut(binRoot, pBotA, pBotB, 0.022);
    addStrut(binRoot, pMidA, pMidB, 0.022);
    addStrut(binRoot, pTopA, pTopB, 0.038);

    // Criss-cross wire lattice in lower & upper bands
    addStrut(binRoot, pBotA, pMidB, 0.017);
    addStrut(binRoot, pBotB, pMidA, 0.017);
    addStrut(binRoot, pMidA, pTopB, 0.017);
    addStrut(binRoot, pMidB, pTopA, 0.017);
  }

  // 3. Container inside the basket for tossed paper sheets
  const insideAnchor = new THREE.Group();
  insideAnchor.position.set(0, 0.11, 0);
  binRoot.add(insideAnchor);

  // 4. Drop highlight mesh inside basket (visible only on drag hover)
  const dropGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.39, 1.14, 10));
  const dropMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xa3e635,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const dropMesh = new THREE.Mesh(dropGeo, dropMat);
  dropMesh.position.y = 0.67;
  binRoot.add(dropMesh);

  return {
    group,
    binRoot,
    insideAnchor,
    dropMesh,
    disposables: { geometries, materials },
  };
}

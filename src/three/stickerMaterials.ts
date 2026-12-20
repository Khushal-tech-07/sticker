/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import type { StickerFinish } from '../types/sticker';

/**
 * Creates a physically-based decal material matching the requested sticker laminate finish.
 * Uses Three.js MeshPhysicalMaterial + lightweight onBeforeCompile shader injection for
 * holographic diffraction foil and micro-flake glitter sparkle so scene lighting, shadows,
 * and RoomEnvironment reflections remain authentic.
 */
export function createStickerDecalMaterial(
  tex: THREE.Texture,
  finish: StickerFinish = 'glossy',
): THREE.Material {
  const baseProps = {
    map: tex,
    transparent: true,
    alphaTest: 0.08,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    side: THREE.FrontSide,
  };

  if (finish === 'matte') {
    return new THREE.MeshStandardMaterial({
      ...baseProps,
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.35,
    });
  }

  if (finish === 'glossy') {
    return new THREE.MeshPhysicalMaterial({
      ...baseProps,
      roughness: 0.14,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      reflectivity: 1.0,
      envMapIntensity: 1.9,
    });
  }

  if (finish === 'holographic') {
    const mat = new THREE.MeshPhysicalMaterial({
      ...baseProps,
      roughness: 0.14,
      metalness: 0.58,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      iridescence: 1.0,
      iridescenceIOR: 1.48,
      iridescenceThicknessMinimum: 150,
      iridescenceThicknessMaximum: 560,
      envMapIntensity: 2.1,
    });

    mat.customProgramCacheKey = () => 'sticker-decal-holographic-v2';
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        #ifdef USE_MAP
          vec3 holoView = normalize( vViewPosition );
          vec3 holoNrm = normalize( normal );
          float ndotv = clamp( abs( dot( holoNrm, holoView ) ), 0.0, 1.0 );
          float diag = vMapUv.x * 2.25 + vMapUv.y * 1.45;
          float sweep = diag * 6.2831853 + (1.0 - ndotv) * 10.5;
          float wave2 = sin( (vMapUv.x - vMapUv.y) * 14.0 + holoView.x * 5.0 ) * 0.5 + 0.5;
          vec3 rainbow = 0.5 + 0.5 * cos( sweep + vec3( 0.0, 2.094, 4.188 ) );
          float bandMask = 0.52 + 0.34 * wave2 + 0.14 * pow( 1.0 - ndotv, 1.2 );
          // Apply prismatic foil refraction cleanly across artwork and white die-cut border
          vec3 foil = mix( vec3( 0.92 ), rainbow, 0.85 );
          outgoingLight = mix( outgoingLight, outgoingLight * (0.48 + 0.72 * foil) + rainbow * 0.28, clamp( bandMask * 0.78, 0.0, 0.82 ) );
        #endif
        #include <opaque_fragment>
        `,
      );
    };

    return mat;
  }

  // finish === 'glitter'
  const mat = new THREE.MeshPhysicalMaterial({
    ...baseProps,
    roughness: 0.2,
    metalness: 0.45,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.95,
  });

  mat.customProgramCacheKey = () => 'sticker-decal-glitter-v2';
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      float stickerHash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      #ifdef USE_MAP
        vec3 glitView = normalize( vViewPosition );
        vec2 gridUv = vMapUv * 38.0;
        vec2 cell = floor( gridUv );
        vec2 local = fract( gridUv ) - 0.5;
        float h1 = stickerHash21( cell );
        float h2 = stickerHash21( cell + 17.3 );
        float h3 = stickerHash21( cell + 41.7 );
        vec2 flakeOffset = ( vec2( h1, h2 ) - 0.5 ) * 0.46;
        float dist = length( local - flakeOffset );
        float flakeMask = smoothstep( 0.34, 0.10, dist );
        vec3 glintColor = mix(
          vec3( 1.0, 0.99, 0.94 ),
          0.52 + 0.48 * cos( h1 * 6.2831853 + vec3( 0.0, 2.094, 4.188 ) ),
          0.62
        );
        // Distinct glittering flecks with bright starlight hits across light & dark ink
        float brightFlake = step( 0.58, h3 );
        float sparkle = flakeMask * brightFlake * (0.45 + 0.55 * step( 0.78, h2 ));
        float darkSpec = flakeMask * (1.0 - brightFlake) * 0.18;
        outgoingLight = mix( outgoingLight, outgoingLight * 0.82, darkSpec );
        outgoingLight += glintColor * sparkle * 0.95;
        // Micro fine dust shimmer
        vec2 fineCell = floor( vMapUv * 76.0 );
        float fh = stickerHash21( fineCell + 9.2 );
        float fineGlint = smoothstep( 0.86, 0.99, fh + 0.08 * sin( glitView.x * 9.0 + fh * 18.0 ) );
        outgoingLight += vec3( 1.0, 0.97, 0.90 ) * fineGlint * 0.55;
      #endif
      #include <opaque_fragment>
      `,
    );
  };

  return mat;
}

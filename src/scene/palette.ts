import * as THREE from 'three';
import type { Color, Square } from '../contracts';

export const SQUARE_SIZE = 1.0;
export const BOARD_EXTENT = SQUARE_SIZE * 8;
export const BOARD_HALF = BOARD_EXTENT * 0.5;

export interface SidePalette {
  name: string;
  primary: number;
  secondary: number;
  metal: number;
  dark: number;
  hair: number;
  skin: number;
  glow: number;
  rim: number;
  dissolveEdge: number;
  outline: number;
  eyeMain: string;
  eyeDeep: string;
  eyeAccent: string;
  blush: string;
  pedestalBase: number;
  pedestalRing: number;
}

export const PALETTES: Record<Color, SidePalette> = {
  w: {
    name: 'Dawn',
    primary: 0xfff3e8,     // warm ivory
    secondary: 0xff8ec2,   // sakura pink
    metal: 0xf6c85f,       // warm shrine gold
    dark: 0x5c3656,        // plum-burgundy contrast
    hair: 0xf4c7a1,        // warm honey-blonde / peach
    skin: 0xffe4d4,
    glow: 0xffa6d6,
    rim: 0xffd5ea,
    dissolveEdge: 0xff8ec7,
    outline: 0x2c172c,
    eyeMain: '#e85392',
    eyeDeep: '#6c1f49',
    eyeAccent: '#ffd480',
    blush: 'rgba(255, 122, 162, 0.55)',
    pedestalBase: 0xf7e6dc,
    pedestalRing: 0xf3be56,
  },
  b: {
    name: 'Dusk',
    primary: 0x2f2658,     // twilight indigo
    secondary: 0x8262f2,   // vivid shrine violet
    metal: 0x56e7ff,       // ethereal cyan
    dark: 0x181333,        // midnight indigo
    hair: 0x3b2d6d,        // deep violet hair
    skin: 0xf6e2dc,
    glow: 0x55ebff,
    rim: 0x73efff,
    dissolveEdge: 0x56eeff,
    outline: 0x0b0718,
    eyeMain: '#47d9ff',
    eyeDeep: '#1d2d73',
    eyeAccent: '#c09dff',
    blush: 'rgba(176, 120, 255, 0.45)',
    pedestalBase: 0x221b42,
    pedestalRing: 0x58e8ff,
  },
};

export interface SquareCoords {
  file: number; // 0..7 ('a'..'h')
  rank: number; // 0..7 (rank 1..8 -> 0..7)
}

export function parseSquare(sq: Square): SquareCoords {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  return {
    file: Math.max(0, Math.min(7, Number.isFinite(file) ? file : 0)),
    rank: Math.max(0, Math.min(7, Number.isFinite(rank) ? rank : 0)),
  };
}

export function coordsToSquare(file: number, rank: number): Square {
  return `${'abcdefgh'[file]}${rank + 1}`;
}

/** True for light (Dawn) squares; chess rule: a1 (0,0) is dark, h1 (7,0) is light. */
export function isLightSquare(file: number, rank: number): boolean {
  return (file + rank) % 2 === 1;
}

/** World position of the center of a square on the top surface of the board (y = 0). */
export function squareToWorldVec(sq: Square, out = new THREE.Vector3()): THREE.Vector3 {
  const { file, rank } = parseSquare(sq);
  const x = (file - 3.5) * SQUARE_SIZE;
  const z = (3.5 - rank) * SQUARE_SIZE;
  return out.set(x, 0, z);
}

/** Default facing yaw for a piece color (local +Z is forward). White faces -Z, Black faces +Z. */
export function defaultFacingYaw(color: Color): number {
  return color === 'w' ? Math.PI : 0;
}

/** Shared 4-step cel-shading toon gradient texture (nearest-neighbor hard steps). */
export function createToonGradientMap(): THREE.DataTexture {
  const steps = new Uint8Array([72, 136, 198, 255]);
  const tex = new THREE.DataTexture(steps, steps.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export interface RigShaderUniforms {
  uDissolve: { value: number };
  uDissolveColor: { value: THREE.Color };
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uAuraColor: { value: THREE.Color };
  uAuraIntensity: { value: number };
}

export function createRigShaderUniforms(color: Color): RigShaderUniforms {
  const pal = PALETTES[color];
  return {
    uDissolve: { value: 0 },
    uDissolveColor: { value: new THREE.Color(pal.dissolveEdge) },
    uRimColor: { value: new THREE.Color(pal.rim) },
    uRimStrength: { value: 0.42 },
    uAuraColor: { value: new THREE.Color(pal.glow) },
    uAuraIntensity: { value: 0 },
  };
}

const NOISE_GLSL = /* glsl */ `
float sakuraHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float sakuraNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(sakuraHash(i + vec3(0.0, 0.0, 0.0)), sakuraHash(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(sakuraHash(i + vec3(0.0, 1.0, 0.0)), sakuraHash(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(sakuraHash(i + vec3(0.0, 0.0, 1.0)), sakuraHash(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(sakuraHash(i + vec3(0.0, 1.0, 1.0)), sakuraHash(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}
`;

export interface ToonMaterialOptions {
  color: THREE.ColorRepresentation;
  emissive?: THREE.ColorRepresentation;
  emissiveIntensity?: number;
  map?: THREE.Texture | null;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  depthWrite?: boolean;
  alphaTest?: number;
}

/**
 * Creates a cel-shaded MeshToonMaterial with injected soft Fresnel rim lighting,
 * dynamic aura glow, and 3D procedural dissolve with glowing burning edge.
 */
export function createAnimeToonMaterial(
  gradientMap: THREE.DataTexture,
  rigUniforms: RigShaderUniforms,
  opts: ToonMaterialOptions,
): THREE.MeshToonMaterial {
  const mat = new THREE.MeshToonMaterial({
    color: opts.color,
    gradientMap,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    map: opts.map ?? null,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
    alphaTest: opts.alphaTest ?? 0,
  });

  mat.customProgramCacheKey = () => 'sakura-anime-toon-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDissolve = rigUniforms.uDissolve;
    shader.uniforms.uDissolveColor = rigUniforms.uDissolveColor;
    shader.uniforms.uRimColor = rigUniforms.uRimColor;
    shader.uniforms.uRimStrength = rigUniforms.uRimStrength;
    shader.uniforms.uAuraColor = rigUniforms.uAuraColor;
    shader.uniforms.uAuraIntensity = rigUniforms.uAuraIntensity;

    shader.vertexShader =
      'varying vec3 vDissolvePos;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vDissolvePos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader =
      `uniform float uDissolve;
      uniform vec3 uDissolveColor;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform vec3 uAuraColor;
      uniform float uAuraIntensity;
      varying vec3 vDissolvePos;
      ${NOISE_GLSL}\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 sakuraViewDir = normalize(vViewPosition);
        float sakuraNdotV = clamp(abs(dot(normal, sakuraViewDir)), 0.0, 1.0);
        float sakuraRim = pow(1.0 - sakuraNdotV, 2.35);
        totalEmissiveRadiance += uRimColor * sakuraRim * uRimStrength;
        if (uAuraIntensity > 0.001) {
          float sakuraAura = pow(1.0 - sakuraNdotV, 1.55);
          totalEmissiveRadiance += uAuraColor * (0.26 + sakuraAura * 1.15) * uAuraIntensity;
        }
        if (uDissolve > 0.001) {
          float dn = sakuraNoise(vDissolvePos * 6.5) * 0.72 + sakuraNoise(vDissolvePos * 14.0) * 0.28;
          float dCut = uDissolve * 1.14 - 0.07;
          if (dn < dCut) discard;
          float dEdge = 1.0 - smoothstep(dCut, dCut + 0.14, dn);
          totalEmissiveRadiance += uDissolveColor * dEdge * 4.2;
        }`,
      );
  };
  return mat;
}

/**
 * Inverted-hull anime ink outline material extruded along vertex normals,
 * synchronized with the rig's dissolve shader.
 */
export function createOutlineMaterial(
  outlineColor: THREE.ColorRepresentation,
  rigUniforms: RigShaderUniforms,
  thickness = 0.022,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uColor: { value: new THREE.Color(outlineColor) },
      uThickness: { value: thickness },
      uDissolve: rigUniforms.uDissolve,
      uDissolveColor: rigUniforms.uDissolveColor,
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      varying vec3 vDissolvePos;
      void main() {
        vec3 pos = position + normal * uThickness;
        vDissolvePos = (modelMatrix * vec4(pos, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uDissolve;
      uniform vec3 uDissolveColor;
      varying vec3 vDissolvePos;
      ${NOISE_GLSL}
      void main() {
        vec3 col = uColor;
        if (uDissolve > 0.001) {
          float dn = sakuraNoise(vDissolvePos * 6.5) * 0.72 + sakuraNoise(vDissolvePos * 14.0) * 0.28;
          float dCut = uDissolve * 1.14 - 0.07;
          if (dn < dCut) discard;
          float dEdge = 1.0 - smoothstep(dCut, dCut + 0.14, dn);
          col = mix(col, uDissolveColor * 2.5, dEdge);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

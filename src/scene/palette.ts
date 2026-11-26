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
  steel: number;
  wood: number;
  horse: number;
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

/**
 * ADR-5 Samurai Clans:
 * - Dawn ('w') = Crimson Sun: red-lacquer armour, gold trim, white sun mon.
 * - Dusk ('b') = Indigo Moon: indigo/black armour, silver trim, crescent mon.
 */
export const PALETTES: Record<Color, SidePalette> = {
  w: {
    name: 'Crimson Sun',
    primary: 0xc4202f,     // vermilion red-lacquer armour
    secondary: 0xf7eadc,   // warm ivory cloth / hachimaki / mon white
    metal: 0xf4c34c,       // samurai gold trim & maedate
    dark: 0x3a1219,        // dark oxblood lacquer / leather lacing
    steel: 0xeef3fa,       // polished steel blade
    wood: 0x6b3a24,        // lacquered hardwood shafts & yagura timber
    horse: 0x8f472a,       // chestnut warhorse coat
    hair: 0x3b211a,        // warm dark chestnut anime hair
    skin: 0xffe4d2,
    glow: 0xff6e3a,        // fiery crimson-amber aura
    rim: 0xffc78c,         // warm sunset gold rim
    dissolveEdge: 0xff5a2e,
    outline: 0x240b10,
    eyeMain: '#d93848',
    eyeDeep: '#6a1220',
    eyeAccent: '#ffd166',
    blush: 'rgba(255, 118, 130, 0.5)',
    pedestalBase: 0x5c1820,
    pedestalRing: 0xf2bf4b,
  },
  b: {
    name: 'Indigo Moon',
    primary: 0x262f61,     // deep indigo lacquer armour
    secondary: 0x16192d,   // black-lacquer plates & dark war cloth
    metal: 0xd4e2f5,       // burnished silver trim & crescent maedate
    dark: 0x0e101d,        // obsidian ink-black
    steel: 0xdbe9fa,       // moonlit steel blade
    wood: 0x2b2232,        // charred dark timber & shafts
    horse: 0x24283c,       // midnight charcoal-indigo warhorse coat
    hair: 0x1c2242,        // deep midnight indigo hair
    skin: 0xf5e3de,
    glow: 0x7a9cff,        // luminous moonlit indigo aura
    rim: 0xaecbff,         // cool silver-blue rim
    dissolveEdge: 0x6d8eff,
    outline: 0x080914,
    eyeMain: '#5a8dff',
    eyeDeep: '#1a2768',
    eyeAccent: '#d6e6ff',
    blush: 'rgba(154, 140, 255, 0.42)',
    pedestalBase: 0x181c36,
    pedestalRing: 0xcad9ef,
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

/** True for light (straw/sand) squares; chess rule: a1 (0,0) is dark, h1 (7,0) is light. */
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

export type ClanMonVariant = 'flag' | 'nobori' | 'maku' | 'emblem';

function drawSunMon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  ringColor?: string,
): void {
  ctx.save();
  if (ringColor) {
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = Math.max(2, r * 0.14);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Subtle traditional mon cardinal notches on outer halo
  if (ringColor) {
    ctx.fillStyle = ringColor;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 1.18, cy + Math.sin(a) * r * 1.18, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawCrescentMon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  cutColor: string,
  ringColor?: string,
): void {
  ctx.save();
  if (ringColor) {
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = Math.max(2, r * 0.12);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Outer moon disc
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // Offset inner cutout to form crisp samurai crescent (mikazuki)
  ctx.fillStyle = cutColor;
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.34, r * 0.82, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Generates procedural clan mon textures for sashimono flags, nobori war banners,
 * maku war curtains, and piece emblems. Safe in headless Node tests (falls back to DataTexture).
 */
export function createClanMonTexture(color: Color, variant: ClanMonVariant): THREE.Texture {
  if (typeof document === 'undefined') {
    const fallback = new THREE.DataTexture(
      new Uint8Array(color === 'w' ? [196, 32, 47, 255] : [38, 47, 97, 255]),
      1,
      1,
    );
    fallback.needsUpdate = true;
    return fallback;
  }

  const canvas = document.createElement('canvas');
  if (variant === 'nobori') {
    canvas.width = 256;
    canvas.height = 512;
  } else if (variant === 'maku') {
    canvas.width = 512;
    canvas.height = 256;
  } else {
    canvas.width = 256;
    canvas.height = 256;
  }

  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;

  if (variant === 'flag') {
    // Sashimono back-flag: Dawn = crimson cloth + gold trim + white sun mon;
    // Dusk = deep indigo/black cloth + silver trim + crescent moon mon.
    const bg = color === 'w' ? '#b81d2c' : '#1b2248';
    const border = color === 'w' ? '#f2c14e' : '#d2e0f5';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical cloth weave
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let x = 0; x < w; x += 8) ctx.fillRect(x, 0, 2, h);

    // Gold/silver frame border
    ctx.strokeStyle = border;
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, w - 20, h - 20);

    // Top and bottom accent stripes
    ctx.fillStyle = color === 'w' ? '#5e0f18' : '#0e1124';
    ctx.fillRect(16, 16, w - 32, 24);
    ctx.fillRect(16, h - 40, w - 32, 24);

    if (color === 'w') {
      drawSunMon(ctx, w / 2, h / 2, 56, '#fff6eb', '#f2c14e');
    } else {
      drawCrescentMon(ctx, w / 2, h / 2 + 4, 58, '#e6f0ff', bg, '#8aa8e8');
    }
  } else if (variant === 'nobori') {
    // Tall battlefield war banners:
    // Dawn: warm parchment/ivory with crimson trim & bold RED SUN mon.
    // Dusk: deep indigo/obsidian with silver trim & luminous INDIGO/SILVER CRESCENT MOON mon.
    if (color === 'w') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#f5e4ca');
      grad.addColorStop(0.75, '#e8cfa8');
      grad.addColorStop(1, '#c9a678');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Crimson lacquer top/bottom camp bands + side piping
      ctx.fillStyle = '#a81825';
      ctx.fillRect(0, 0, w, 44);
      ctx.fillRect(0, h - 56, w, 56);
      ctx.fillRect(0, 0, 16, h);
      ctx.fillRect(w - 16, 0, 16, h);

      // Gold trim rules
      ctx.fillStyle = '#f0be4a';
      ctx.fillRect(16, 44, w - 32, 8);
      ctx.fillRect(16, h - 64, w - 32, 8);

      // Bold Red Sun mon
      drawSunMon(ctx, w / 2, 185, 68, '#cf1928', '#d99a2e');

      // Decorative war-banner horizontal hash stripes below mon
      ctx.fillStyle = '#8f1722';
      ctx.fillRect(46, 318, w - 92, 18);
      ctx.fillRect(66, 354, w - 132, 14);
      ctx.fillStyle = '#331214';
      ctx.fillRect(88, 386, w - 176, 12);
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1e2858');
      grad.addColorStop(0.65, '#141a3b');
      grad.addColorStop(1, '#0b0e22');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Black-indigo border bands
      ctx.fillStyle = '#090b1a';
      ctx.fillRect(0, 0, w, 44);
      ctx.fillRect(0, h - 56, w, 56);
      ctx.fillRect(0, 0, 16, h);
      ctx.fillRect(w - 16, 0, 16, h);

      // Silver trim rules
      ctx.fillStyle = '#c8daf2';
      ctx.fillRect(16, 44, w - 32, 8);
      ctx.fillRect(16, h - 64, w - 32, 8);

      // Luminous Crescent Moon mon
      drawCrescentMon(ctx, w / 2, 188, 68, '#dceaff', '#19224d', '#6d8ef0');

      // Decorative camp stripes
      ctx.fillStyle = '#526ec9';
      ctx.fillRect(46, 318, w - 92, 18);
      ctx.fillRect(66, 354, w - 132, 14);
      ctx.fillStyle = '#b9d2f5';
      ctx.fillRect(88, 386, w - 176, 12);
    }
  } else if (variant === 'maku') {
    // Jinmaku horizontal war-camp enclosure curtain with repeated clan mon
    const mainBand = color === 'w' ? '#9e1925' : '#1a2248';
    const subBand = color === 'w' ? '#e7d5bc' : '#101324';
    const trim = color === 'w' ? '#e8b648' : '#b8cce8';

    ctx.fillStyle = subBand;
    ctx.fillRect(0, 0, w, h);

    // Wide central clan band
    ctx.fillStyle = mainBand;
    ctx.fillRect(0, 44, w, h - 88);

    // Subtle vertical pleat shading
    for (let x = 0; x < w; x += 32) {
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(x, 0, 8, h);
      ctx.fillStyle = 'rgba(255,255,255,0.04)';
      ctx.fillRect(x + 8, 0, 6, h);
    }

    // Horizontal trim lines
    ctx.fillStyle = trim;
    ctx.fillRect(0, 40, w, 6);
    ctx.fillRect(0, h - 46, w, 6);

    // Repeated clan mon emblems along the curtain
    for (const cx of [128, 384]) {
      if (color === 'w') {
        drawSunMon(ctx, cx, h / 2, 46, '#fff6eb', '#e8b648');
      } else {
        drawCrescentMon(ctx, cx, h / 2 + 4, 48, '#e3eeff', mainBand, '#7898e0');
      }
    }
  } else {
    // Round emblem (gunbai fan / armour badge)
    const bg = color === 'w' ? '#b31b29' : '#1a2042';
    const rim = color === 'w' ? '#f2c14e' : '#cfe0f5';
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = rim;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    if (color === 'w') {
      drawSunMon(ctx, w / 2, h / 2, 64, '#fff6eb', '#f2c14e');
    } else {
      drawCrescentMon(ctx, w / 2, h / 2 + 4, 66, '#e6f0ff', bg, '#86a6ea');
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
    uRimStrength: { value: 0.46 },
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

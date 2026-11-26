import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { SceneQuality } from '../contracts';

export interface PostParams {
  bloom: number;
  aberration: number;
  vignette: number;
  flash: number;
  saturation: number;
}

export interface PostPipeline {
  setPost(params: Partial<PostParams>): void;
  setQuality(quality: SceneQuality): void;
  resize(width: number, height: number): void;
  render(): void;
  dispose(): void;
}

const AnimePostShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uAberration: { value: 0.0 },
    uVignette: { value: 0.16 },
    uFlash: { value: 0.0 },
    uSaturation: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uFlash;
    uniform float uSaturation;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      vec3 col;
      if (uAberration > 0.0005) {
        vec2 offset = centered * uAberration * 0.018 * (0.4 + dist);
        float r = texture2D(tDiffuse, clamp(vUv + offset, 0.001, 0.999)).r;
        float g = texture2D(tDiffuse, vUv).g;
        float b = texture2D(tDiffuse, clamp(vUv - offset, 0.001, 0.999)).b;
        col = vec3(r, g, b);
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Luma-preserving saturation adjustment
      if (abs(uSaturation - 1.0) > 0.001) {
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma), col, max(0.0, uSaturation));
      }

      // Anime twilight vignette
      if (uVignette > 0.001) {
        float vig = smoothstep(0.32, 0.96, dist);
        vec3 vigTint = vec3(0.05, 0.02, 0.10);
        col = mix(col, vigTint, clamp(vig * uVignette * 0.88, 0.0, 0.92));
      }

      // Impact white flash
      if (uFlash > 0.001) {
        col = mix(col, vec3(1.0), clamp(uFlash, 0.0, 1.0));
      }

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const BASE_VIGNETTE = 0.16;
const DEFAULT_BLOOM = 0.38;

export function createPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  initialQuality: SceneQuality,
): PostPipeline {
  const state: PostParams = {
    bloom: DEFAULT_BLOOM,
    aberration: 0,
    vignette: 0,
    flash: 0,
    saturation: 1,
  };

  let quality = { ...initialQuality };

  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: initialQuality.tier === 'high' ? 4 : 0,
  });

  const composer = new EffectComposer(renderer, target);
  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), DEFAULT_BLOOM, 0.42, 0.76);
  const outputPass = new OutputPass();
  const finalPass = new ShaderPass(AnimePostShader);

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(finalPass);

  function syncUniforms(): void {
    const allowBloom = quality.tier === 'high' && state.bloom > 0.001;
    bloomPass.enabled = allowBloom;
    bloomPass.strength = state.bloom;

    finalPass.uniforms.uAberration.value = quality.reducedMotion ? 0 : Math.max(0, state.aberration);
    finalPass.uniforms.uVignette.value = Math.min(1.2, BASE_VIGNETTE + Math.max(0, state.vignette) * 0.85);
    finalPass.uniforms.uFlash.value = quality.reducedMotion ? Math.min(0.25, state.flash * 0.4) : Math.max(0, state.flash);
    finalPass.uniforms.uSaturation.value = Math.max(0, state.saturation);
  }

  function setPost(params: Partial<PostParams>): void {
    if (params.bloom !== undefined) state.bloom = params.bloom;
    if (params.aberration !== undefined) state.aberration = params.aberration;
    if (params.vignette !== undefined) state.vignette = params.vignette;
    if (params.flash !== undefined) state.flash = params.flash;
    if (params.saturation !== undefined) state.saturation = params.saturation;
    syncUniforms();
  }

  function setQuality(next: SceneQuality): void {
    quality = { ...next };
    syncUniforms();
  }

  function resize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
  }

  function render(): void {
    // On low tier with no active cinematic overrides, bypass composer for maximum FPS.
    const needsPost =
      quality.tier === 'high' ||
      state.aberration > 0.001 ||
      state.vignette > 0.001 ||
      state.flash > 0.001 ||
      Math.abs(state.saturation - 1) > 0.001;

    if (needsPost) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function dispose(): void {
    bloomPass.dispose();
    outputPass.dispose();
    finalPass.dispose();
    composer.dispose();
    target.dispose();
  }

  syncUniforms();

  return {
    setPost,
    setQuality,
    resize,
    render,
    dispose,
  };
}

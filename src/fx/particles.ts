import * as THREE from 'three';

/** Sprite shapes in the procedural atlas. */
export const Shape = { circle: 0, petal: 1, star: 2, spark: 3 } as const;
export type ShapeId = (typeof Shape)[keyof typeof Shape];

export interface EmitOptions {
  at: THREE.Vector3;
  count: number;
  shape: ShapeId;
  colors: THREE.ColorRepresentation[];
  /** Initial speed range (units/s). */
  speed?: [number, number];
  /** Bias added to every velocity (e.g. upward). */
  bias?: THREE.Vector3;
  /** Random spawn radius around `at`. */
  radius?: number;
  /** Restrict directions to the horizontal plane (ground rings). */
  flat?: boolean;
  gravity?: number;
  drag?: number;
  life?: [number, number];
  size?: [number, number];
  spin?: number;
}

const ATLAS_CELLS = 4;

function makeAtlas(): THREE.CanvasTexture {
  const s = 64;
  const c = document.createElement('canvas');
  c.width = s * ATLAS_CELLS;
  c.height = s;
  const g = c.getContext('2d')!;
  // 0 soft circle
  const rg = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.4, 'rgba(255,255,255,0.7)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, s, s);
  // 1 sakura petal (notched teardrop)
  g.save();
  g.translate(s * 1.5, s / 2);
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(0, 26);
  g.bezierCurveTo(-24, 8, -18, -22, -5, -26);
  g.lineTo(0, -18);
  g.lineTo(5, -26);
  g.bezierCurveTo(18, -22, 24, 8, 0, 26);
  g.fill();
  g.restore();
  // 2 four-point star
  g.save();
  g.translate(s * 2.5, s / 2);
  g.fillStyle = '#fff';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? 30 : 7;
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.restore();
  // 3 streak spark
  const lg = g.createLinearGradient(s * 3, 0, s * 4, 0);
  lg.addColorStop(0, 'rgba(255,255,255,0)');
  lg.addColorStop(0.5, 'rgba(255,255,255,1)');
  lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg;
  g.fillRect(s * 3, s / 2 - 4, s, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const vert = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  attribute float aSize;
  attribute float aShape;
  attribute float aRot;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vShape;
  varying float vRot;
  void main() {
    vColor = aColor; vAlpha = aAlpha; vShape = aShape; vRot = aRot;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(256.0, aSize * uScale / max(0.1, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const frag = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vShape;
  varying float vRot;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    p = mat2(c, -s, s, c) * p + 0.5;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) discard;
    vec4 tex = texture2D(uAtlas, vec2((vShape + p.x) / ${ATLAS_CELLS.toFixed(1)}, 1.0 - p.y));
    float a = tex.a * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * tex.rgb, a);
  }
`;

/**
 * Fixed-size pooled point-sprite system. One draw call; CPU-simulated.
 */
export class ParticlePool {
  readonly points: THREE.Points;
  private readonly cap: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private alpha: Float32Array;
  private size: Float32Array;
  private baseSize: Float32Array;
  private shape: Float32Array;
  private rot: Float32Array;
  private spin: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private cursor = 0;
  private live = 0;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  /** 0..1 multiplier on emitted counts (quality / reduced motion). */
  density = 1;

  constructor(cap: number, additive: boolean, atlas: THREE.Texture) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.alpha = new Float32Array(cap);
    this.size = new Float32Array(cap);
    this.baseSize = new Float32Array(cap);
    this.shape = new Float32Array(cap);
    this.rot = new Float32Array(cap);
    this.spin = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.geo = new THREE.BufferGeometry();
    const dyn = (arr: Float32Array, n: number) => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', dyn(this.pos, 3));
    this.geo.setAttribute('aColor', dyn(this.col, 3));
    this.geo.setAttribute('aAlpha', dyn(this.alpha, 1));
    this.geo.setAttribute('aSize', dyn(this.size, 1));
    this.geo.setAttribute('aShape', dyn(this.shape, 1));
    this.geo.setAttribute('aRot', dyn(this.rot, 1));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uAtlas: { value: atlas }, uScale: { value: 400 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  /** World-unit sizing: pixels per world unit at distance 1 for a perspective camera. */
  setViewportHeight(px: number, fovDeg = 45): void {
    this.mat.uniforms.uScale.value = px / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  emit(o: EmitOptions): void {
    const n = Math.max(1, Math.round(o.count * this.density));
    const colors = o.colors.map((c) => new THREE.Color(c));
    const [s0, s1] = o.speed ?? [1, 3];
    const [l0, l1] = o.life ?? [0.6, 1.2];
    const [z0, z1] = o.size ?? [0.15, 0.3];
    const r = o.radius ?? 0.1;
    const dir = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.cap;
      if (this.life[i] <= 0) this.live++;
      if (o.flat) {
        const a = Math.random() * Math.PI * 2;
        dir.set(Math.cos(a), 0, Math.sin(a));
      } else {
        dir.randomDirection();
      }
      const sp = s0 + Math.random() * (s1 - s0);
      this.pos[i * 3] = o.at.x + (Math.random() - 0.5) * r * 2;
      this.pos[i * 3 + 1] = o.at.y + (Math.random() - 0.5) * r * 2;
      this.pos[i * 3 + 2] = o.at.z + (Math.random() - 0.5) * r * 2;
      this.vel[i * 3] = dir.x * sp + (o.bias?.x ?? 0);
      this.vel[i * 3 + 1] = dir.y * sp + (o.bias?.y ?? 0);
      this.vel[i * 3 + 2] = dir.z * sp + (o.bias?.z ?? 0);
      const c = colors[(Math.random() * colors.length) | 0];
      this.col[i * 3] = c.r;
      this.col[i * 3 + 1] = c.g;
      this.col[i * 3 + 2] = c.b;
      this.baseSize[i] = z0 + Math.random() * (z1 - z0);
      this.shape[i] = o.shape;
      this.rot[i] = Math.random() * Math.PI * 2;
      this.spin[i] = (Math.random() - 0.5) * 2 * (o.spin ?? 4);
      this.maxLife[i] = this.life[i] = l0 + Math.random() * (l1 - l0);
      this.grav[i] = o.gravity ?? 0;
      this.drag[i] = o.drag ?? 1.5;
    }
  }

  update(dt: number, t: number): void {
    if (this.live <= 0) return;
    let alive = 0;
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      alive++;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= d;
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.vel[i * 3 + 2] *= d;
      // petals flutter
      if (this.shape[i] === Shape.petal) this.vel[i * 3] += Math.sin(t * 3 + i) * 0.6 * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.rot[i] += this.spin[i] * dt;
      const k = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.min(1, k * 2.5);
      this.size[i] = this.baseSize[i] * (this.shape[i] === Shape.spark ? k : 0.6 + 0.4 * k);
    }
    this.live = alive;
    for (const name of ['position', 'aColor', 'aAlpha', 'aSize', 'aShape', 'aRot']) {
      (this.geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  clear(): void {
    this.life.fill(0);
    this.alpha.fill(0);
    this.size.fill(0);
    this.live = 0;
    (this.geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

export class Particles {
  readonly glow: ParticlePool;
  readonly solid: ParticlePool;
  private atlas: THREE.CanvasTexture;

  constructor(parent: THREE.Object3D) {
    this.atlas = makeAtlas();
    this.glow = new ParticlePool(2400, true, this.atlas);
    this.solid = new ParticlePool(1600, false, this.atlas);
    parent.add(this.glow.points, this.solid.points);
  }

  /** Petals/confetti use normal blending; sparks/stars/fire use additive glow. */
  emit(o: EmitOptions): void {
    (o.shape === Shape.petal ? this.solid : this.glow).emit(o);
  }

  setDensity(d: number): void {
    this.glow.density = this.solid.density = d;
  }

  setViewportHeight(px: number, fovDeg?: number): void {
    this.glow.setViewportHeight(px, fovDeg);
    this.solid.setViewportHeight(px, fovDeg);
  }

  update(dt: number, t: number): void {
    this.glow.update(dt, t);
    this.solid.update(dt, t);
  }

  clear(): void {
    this.glow.clear();
    this.solid.clear();
  }

  dispose(): void {
    this.glow.points.removeFromParent();
    this.solid.points.removeFromParent();
    this.glow.dispose();
    this.solid.dispose();
    this.atlas.dispose();
  }
}

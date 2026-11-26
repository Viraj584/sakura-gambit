import * as THREE from 'three';
import type { FxClock } from './clock';
import { ease } from './clock';

/** Temporary 3D effect meshes. Every function cleans up after itself. */
export class Shapes {
  constructor(
    private layer: THREE.Group,
    private clock: FxClock,
    private camera: THREE.Camera,
  ) {}

  private additive(color: THREE.ColorRepresentation, opacity = 1): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private cleanup(obj: THREE.Mesh): void {
    obj.removeFromParent();
    obj.geometry.dispose();
    (obj.material as THREE.Material).dispose();
  }

  /** Crescent sword slash facing the camera, sweeping across `at`. */
  async slash(at: THREE.Vector3, color: THREE.ColorRepresentation, radius = 0.8, tilt = Math.random() * Math.PI): Promise<void> {
    const geo = new THREE.RingGeometry(radius * 0.82, radius, 48, 1, 0, Math.PI * 1.1);
    const mat = this.additive(color);
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(at);
    m.lookAt(this.camera.position);
    m.rotateZ(tilt);
    m.renderOrder = 12;
    this.layer.add(m);
    // inner white core
    const core = new THREE.Mesh(new THREE.RingGeometry(radius * 0.9, radius * 0.96, 48, 1, 0, Math.PI * 1.1), this.additive('#ffffff'));
    m.add(core);
    await this.clock.tween(0.32, (p) => {
      const s = 0.4 + p * 0.8;
      m.scale.setScalar(s);
      m.rotateZ(0.04);
      mat.opacity = 1 - p;
      (core.material as THREE.MeshBasicMaterial).opacity = 1 - p;
    }, ease.outCubic);
    this.cleanup(core);
    this.cleanup(m);
  }

  /** Ground ring expanding outward. */
  async shockwave(at: THREE.Vector3, color: THREE.ColorRepresentation, maxRadius = 2.2, duration = 0.6): Promise<void> {
    const geo = new THREE.RingGeometry(0.85, 1, 64);
    const mat = this.additive(color, 0.9);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(at).setY(at.y + 0.03);
    m.renderOrder = 11;
    this.layer.add(m);
    await this.clock.tween(duration, (p) => {
      m.scale.setScalar(0.1 + p * maxRadius);
      mat.opacity = 0.9 * (1 - p);
    });
    this.cleanup(m);
  }

  /** Vertical beam of light for promotions; returns a handle to fade it out. */
  pillar(at: THREE.Vector3, color: THREE.ColorRepresentation): { grow: Promise<void>; fade: () => Promise<void> } {
    const height = 8;
    const geo = new THREE.CylinderGeometry(0.45, 0.6, height, 40, 1, true);
    geo.translate(0, height / 2, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(color) }, uAlpha: { value: 0 }, uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; uniform float uAlpha; uniform float uTime;
        varying vec2 vUv;
        void main() {
          float fade = pow(1.0 - vUv.y, 1.6);
          float bands = 0.75 + 0.25 * sin(vUv.y * 40.0 - uTime * 12.0);
          float edge = 0.6 + 0.4 * sin(vUv.x * 6.2831 * 6.0 + uTime * 4.0);
          gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.35) * bands, fade * edge * uAlpha);
        }
      `,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(at);
    m.renderOrder = 11;
    this.layer.add(m);
    let alive = true;
    const spin = async () => {
      while (alive && !this.clock.isSkipping) {
        await this.clock.tween(1, (p) => {
          mat.uniforms.uTime.value += 0.016;
          m.rotation.y += 0.02 * p;
        }, ease.linear);
      }
    };
    void spin();
    const grow = this.clock.tween(0.5, (p) => {
      mat.uniforms.uAlpha.value = p;
      m.scale.set(0.3 + 0.7 * p, p, 0.3 + 0.7 * p);
    }, ease.outBack);
    const fade = async () => {
      await this.clock.tween(0.5, (p) => {
        mat.uniforms.uAlpha.value = 1 - p;
        m.scale.x = m.scale.z = 1 + p;
      });
      alive = false;
      this.cleanup(m);
    };
    return { grow, fade };
  }

  /** Spawns a fading additive copy of an object at its current transform (after-image). */
  async ghost(source: THREE.Object3D, color: THREE.ColorRepresentation, duration = 0.45, startOpacity = 0.55): Promise<void> {
    source.updateWorldMatrix(true, true);
    // Object3D.clone JSON-copies userData; rigs keep circular refs there, so stash it during the copy.
    const stash = new Map<THREE.Object3D, Record<string, unknown>>();
    source.traverse((o) => {
      stash.set(o, o.userData);
      o.userData = {};
    });
    let clone: THREE.Object3D;
    try {
      clone = source.clone(true);
    } finally {
      for (const [o, d] of stash) o.userData = d;
    }
    const mats: THREE.MeshBasicMaterial[] = [];
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        const mat = this.additive(color, startOpacity);
        mats.push(mat);
        mesh.material = mat;
        mesh.castShadow = mesh.receiveShadow = false;
      }
    });
    // place clone in world space under the fx layer
    const world = new THREE.Matrix4().copy(source.matrixWorld);
    const parentInv = new THREE.Matrix4().copy(this.layer.matrixWorld).invert();
    world.premultiply(parentInv).decompose(clone.position, clone.quaternion, clone.scale);
    this.layer.add(clone);
    await this.clock.tween(duration, (p) => {
      for (const m of mats) m.opacity = startOpacity * (1 - p);
      clone.scale.multiplyScalar(1 + 0.004);
    }, ease.linear);
    clone.removeFromParent();
    for (const m of mats) m.dispose();
  }

  /** Floating glyph disc (e.g., talisman seal) that spins and fades. */
  async seal(at: THREE.Vector3, color: THREE.ColorRepresentation, radius = 0.9): Promise<void> {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.strokeStyle = '#fff';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(128, 128, 118, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.arc(128, 128, 96, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 2; i++) {
      g.beginPath();
      for (let k = 0; k <= 3; k++) {
        const a = (k / 3) * Math.PI * 2 + i * Math.PI;
        g.lineTo(128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96);
      }
      g.stroke();
    }
    g.font = 'bold 64px "Zen Dots", sans-serif';
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('封', 128, 132);
    const tex = new THREE.CanvasTexture(c);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(at).setY(at.y + 0.05);
    this.layer.add(m);
    await this.clock.tween(0.9, (p) => {
      m.rotation.z = p * Math.PI;
      m.scale.setScalar(0.3 + p * 0.9);
      mat.opacity = p < 0.3 ? p / 0.3 : 1 - (p - 0.3) / 0.7;
    });
    tex.dispose();
    this.cleanup(m);
  }
}

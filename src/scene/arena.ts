import * as THREE from 'three';
import type { Color, SceneQuality } from '../contracts';
import { createClanMonTexture } from './palette';

export interface ArenaController {
  readonly group: THREE.Group;
  update(dt: number, t: number, quality: SceneQuality): void;
  setQuality(quality: SceneQuality): void;
  dispose(): void;
}

const MAX_EMBERS = 180;
const MAX_PETALS = 48;
const LOW_PETALS = 14;
const ARROW_COUNT = 26;

function createPetalGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0, -0.085, 0.01,
    -0.06, 0.01, 0.022,
    0, 0.038, 0,
    0, -0.085, 0.01,
    0, 0.038, 0,
    0.06, 0.01, 0.022,
    -0.06, 0.01, 0.022,
    -0.04, 0.09, -0.01,
    0, 0.038, 0,
    0, 0.038, 0,
    0.04, 0.09, -0.01,
    0.06, 0.01, 0.022,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeSmokeWispTexture(): THREE.Texture {
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([180, 120, 100, 128]), 1, 1);
    t.needsUpdate = true;
    return t;
  }
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, s, s);

  for (const [cx, cy, r, a] of [
    [64, 68, 42, 0.28],
    [48, 56, 30, 0.22],
    [80, 58, 32, 0.2],
    [64, 42, 26, 0.16],
  ]) {
    const rg = g.createRadialGradient(cx, cy, 4, cx, cy, r);
    rg.addColorStop(0, `rgba(235, 168, 145, ${a})`);
    rg.addColorStop(0.6, `rgba(128, 72, 74, ${a * 0.55})`);
    rg.addColorStop(1, 'rgba(60, 26, 32, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCastleTenshu(
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): THREE.Group {
  const castle = new THREE.Group();
  castle.name = 'DistantCastleTenshu';

  const stoneMat = new THREE.MeshBasicMaterial({ color: 0x1e0e14 });
  const roofMat = new THREE.MeshBasicMaterial({ color: 0x14080e });
  const wallMat = new THREE.MeshBasicMaterial({ color: 0x3b1b20 });
  const goldMat = new THREE.MeshBasicMaterial({ color: 0xde9142 });
  materials.push(stoneMat, roofMat, wallMat, goldMat);

  // Battered ishigaki stone fortress foundation
  const baseGeo = new THREE.CylinderGeometry(4.6, 6.2, 4.2, 4);
  geometries.push(baseGeo);
  const base = new THREE.Mesh(baseGeo, stoneMat);
  base.position.y = 2.0;
  base.rotation.y = Math.PI / 4;
  castle.add(base);

  // 4 stepped Japanese tenshu keep tiers with overhanging upturned pagoda eaves
  const tiers: [number, number, number, number][] = [
    [4.4, 2.2, 7.6, 5.2],
    [3.5, 2.0, 6.2, 7.6],
    [2.6, 1.8, 4.9, 9.8],
    [1.8, 1.5, 3.8, 11.7],
  ];

  for (const [w, h, roofW, y] of tiers) {
    const wallGeo = new THREE.BoxGeometry(w, h, w);
    const roofGeo = new THREE.ConeGeometry(roofW * 0.65, 1.15, 4);
    geometries.push(wallGeo, roofGeo);

    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.y = y;
    castle.add(wall);

    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = y + h * 0.5 + 0.42;
    roof.rotation.y = Math.PI / 4;
    castle.add(roof);
  }

  // Twin golden shachihoko roof-ridge finials
  const finialGeo = new THREE.ConeGeometry(0.24, 0.9, 5);
  geometries.push(finialGeo);
  for (const sx of [-0.75, 0.75]) {
    const fin = new THREE.Mesh(finialGeo, goldMat);
    fin.position.set(sx, 13.45, 0);
    fin.rotation.z = sx * -0.25;
    castle.add(fin);
  }

  // Side turret wing (ko-tenshu) for authentic Japanese castle silhouette
  const wingBaseGeo = new THREE.BoxGeometry(2.6, 3.6, 2.6);
  const wingRoofGeo = new THREE.ConeGeometry(2.5, 1.0, 4);
  geometries.push(wingBaseGeo, wingRoofGeo);
  const wingWall = new THREE.Mesh(wingBaseGeo, wallMat);
  wingWall.position.set(4.5, 5.4, 0.6);
  const wingRoof = new THREE.Mesh(wingRoofGeo, roofMat);
  wingRoof.position.set(4.5, 7.6, 0.6);
  wingRoof.rotation.y = Math.PI / 4;
  castle.add(wingWall, wingRoof);

  return castle;
}

function buildKatanaRack(
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
): THREE.Group {
  const rack = new THREE.Group();
  rack.name = 'KatanaRack';

  const woodMat = new THREE.MeshBasicMaterial({ color: 0x26130e });
  const redSayaMat = new THREE.MeshBasicMaterial({ color: 0x991926 });
  const indigoSayaMat = new THREE.MeshBasicMaterial({ color: 0x1e2854 });
  const goldMat = new THREE.MeshBasicMaterial({ color: 0xe6b448 });
  const silverMat = new THREE.MeshBasicMaterial({ color: 0xcbdcf2 });
  materials.push(woodMat, redSayaMat, indigoSayaMat, goldMat, silverMat);

  // Two carved wooden uprights + base feet + crossbars
  const uprightGeo = new THREE.BoxGeometry(0.06, 0.68, 0.08);
  const footGeo = new THREE.BoxGeometry(0.08, 0.06, 0.34);
  const railGeo = new THREE.BoxGeometry(0.82, 0.05, 0.06);
  const sayaGeo = new THREE.CylinderGeometry(0.024, 0.022, 1.08, 8);
  const hiltGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.24, 8);
  const tsubaGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.02, 10);
  geometries.push(uprightGeo, footGeo, railGeo, sayaGeo, hiltGeo, tsubaGeo);

  for (const sx of [-0.34, 0.34]) {
    const up = new THREE.Mesh(uprightGeo, woodMat);
    up.position.set(sx, 0.34, 0);
    const ft = new THREE.Mesh(footGeo, woodMat);
    ft.position.set(sx, 0.03, 0);
    rack.add(up, ft);
  }
  const rail = new THREE.Mesh(railGeo, woodMat);
  rail.position.set(0, 0.14, 0);
  rack.add(rail);

  // Two resting katana (Crimson Sun upper, Indigo Moon lower)
  const specs: [number, THREE.Material, THREE.Material][] = [
    [0.56, redSayaMat, goldMat],
    [0.36, indigoSayaMat, silverMat],
  ];
  for (const [y, sayaMat, trimMat] of specs) {
    const sword = new THREE.Group();
    sword.position.set(0, y, 0);
    const saya = new THREE.Mesh(sayaGeo, sayaMat);
    saya.rotation.z = Math.PI / 2;
    saya.position.x = -0.08;
    const tsuba = new THREE.Mesh(tsubaGeo, trimMat);
    tsuba.rotation.z = Math.PI / 2;
    tsuba.position.x = 0.45;
    const hilt = new THREE.Mesh(hiltGeo, woodMat);
    hilt.rotation.z = Math.PI / 2;
    hilt.position.x = 0.58;
    sword.add(saya, tsuba, hilt);
    rack.add(sword);
  }

  return rack;
}

export function createArena(initialQuality: SceneQuality): ArenaController {
  const group = new THREE.Group();
  group.name = 'SamuraiWarArena';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // 1. Blood-red sunset sky dome (recoloured existing sky shader + huge low red sun)
  const skyGeo = new THREE.SphereGeometry(96, 36, 24);
  geometries.push(skyGeo);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color(0x160912) },
      uMidSky: { value: new THREE.Color(0x6d1820) },
      uHorizon: { value: new THREE.Color(0xde4721) },
      uGlow: { value: new THREE.Color(0xff8f3d) },
      uSunDir: { value: new THREE.Vector3(0.08, 0.145, -0.986).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uMidSky;
      uniform vec3 uHorizon;
      uniform vec3 uGlow;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.25, 1.0);

        // Blood-red sunset gradient: blazing orange-red horizon -> crimson mid -> smoky dark zenith
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.30, h));
        col = mix(col, uZenith, smoothstep(0.22, 0.78, h));

        // Fiery dusk horizon band strongest toward the setting sun (-Z)
        float horizonBand = exp(-abs(d.y - 0.03) * 7.2);
        float backFocus = pow(max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), vec3(0.0, 0.0, -1.0))), 1.6);
        col += uGlow * horizonBand * (0.24 + 0.52 * backFocus);

        // Sweeping crimson dusk cloud bands across the sky
        float cloudAngle = atan(d.x, -d.z);
        float c1 = sin(cloudAngle * 5.0 + d.y * 18.0 + uTime * 0.06) * 0.5 + 0.5;
        float c2 = cos(cloudAngle * 11.0 - d.y * 26.0 - uTime * 0.04) * 0.5 + 0.5;
        float cloudMask = smoothstep(0.06, 0.24, d.y) * (1.0 - smoothstep(0.32, 0.62, d.y));
        col += vec3(0.32, 0.07, 0.05) * c1 * c2 * cloudMask;

        // Huge blood-red setting sun low on the horizon!
        float sunDot = dot(d, uSunDir);
        float sunDisc = smoothstep(0.978, 0.9825, sunDot);
        float sunCore = smoothstep(0.986, 0.994, sunDot);
        float sunHalo = pow(max(0.0, sunDot), 20.0) * 0.62 + pow(max(0.0, sunDot), 6.0) * 0.22;
        vec3 sunColor = mix(vec3(1.0, 0.22, 0.12), vec3(1.0, 0.62, 0.26), sunCore * 0.65);
        col = mix(col, sunColor * 1.45, sunDisc);
        col += vec3(1.0, 0.38, 0.16) * sunHalo;

        // Below horizon dark earth bounce
        if (d.y < 0.0) {
          col = mix(col, vec3(0.11, 0.05, 0.05), smoothstep(0.0, -0.18, d.y));
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  materials.push(skyMat);
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // 2. Scorched battlefield plain ground (replaces the shrine water)
  const groundGeo = new THREE.PlaneGeometry(190, 190, 1, 1);
  geometries.push(groundGeo);
  const groundMat = new THREE.ShaderMaterial({
    uniforms: {
      uNear: { value: new THREE.Color(0x281813) },
      uMid: { value: new THREE.Color(0x1f1110) },
      uHorizon: { value: new THREE.Color(0x5a1e18) },
      uEmberGlow: { value: new THREE.Color(0x9a3719) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uNear;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uEmberGlow;
      varying vec3 vWorldPos;

      float dirtHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float dist = length(p);

        // Coarse scorched soil patches & tread tracks
        float g1 = sin(p.x * 0.45) * cos(p.y * 0.42) * 0.5 + 0.5;
        float g2 = dirtHash(floor(p * 1.4));
        vec3 col = mix(uNear, uMid, smoothstep(5.5, 22.0, dist));
        col *= 0.85 + 0.24 * g1 + 0.08 * g2;

        // Warm sunset reflection across the distant battlefield plain toward -Z
        float sunWash = smoothstep(4.0, -58.0, p.y) * smoothstep(8.0, 52.0, dist);
        col = mix(col, uHorizon * 0.72, smoothstep(26.0, 78.0, dist));
        col += uEmberGlow * sunWash * 0.22;

        // Subtle warm brazier bounce near the 4 platform corners
        float cornerGlow = exp(-abs(dist - 7.1) * 0.75) * 0.12;
        col += uEmberGlow * cornerGlow;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  materials.push(groundMat);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -1.12;
  group.add(ground);

  // 3. Distant Castle Tenshu silhouette on a rocky ridge + layered mountains
  const tenshu = buildCastleTenshu(geometries, materials);
  tenshu.position.set(-12.5, -1.2, -41);
  tenshu.rotation.y = 0.22;
  tenshu.scale.setScalar(1.05);
  group.add(tenshu);

  // Two depth layers of jagged mountains ringing the sunset battlefield
  const nearMtnMat = new THREE.MeshBasicMaterial({ color: 0x1b0b12 });
  const farMtnMat = new THREE.MeshBasicMaterial({ color: 0x3b121b });
  materials.push(nearMtnMat, farMtnMat);
  const mtnGeo = new THREE.ConeGeometry(1, 1, 6);
  geometries.push(mtnGeo);

  const farMountains: [number, number, number, number, number][] = [
    [-46, -54, 28, 17, 16],
    [-16, -58, 24, 13.5, 16],
    [22, -56, 30, 18.5, 18],
    [52, -44, 24, 14, 16],
    [-54, -20, 22, 12, 18],
    [54, -14, 23, 12.5, 18],
    [-38, 52, 26, 12, 16],
    [36, 54, 28, 13, 16],
  ];
  for (const [mx, mz, rx, ry, rz] of farMountains) {
    const m = new THREE.Mesh(mtnGeo, farMtnMat);
    m.position.set(mx, -1.2 + ry * 0.44, mz);
    m.scale.set(rx, ry, rz);
    group.add(m);
  }

  const nearMountains: [number, number, number, number, number][] = [
    [-32, -40, 19, 10.5, 13],
    [16, -42, 20, 11.2, 14],
    [38, -28, 17, 9.0, 13],
    [-40, -10, 16, 7.8, 14],
    [-34, 34, 19, 8.2, 13],
    [34, 36, 18, 8.0, 13],
  ];
  for (const [mx, mz, rx, ry, rz] of nearMountains) {
    const m = new THREE.Mesh(mtnGeo, nearMtnMat);
    m.position.set(mx, -1.2 + ry * 0.42, mz);
    m.scale.set(rx, ry, rz);
    group.add(m);
  }

  // 4. Maku war curtains (jinmaku) with clan mon flanking the duel camp
  const makuDawnTex = createClanMonTexture('w', 'maku');
  const makuDuskTex = createClanMonTexture('b', 'maku');
  textures.push(makuDawnTex, makuDuskTex);

  const makuDawnMat = new THREE.MeshBasicMaterial({ map: makuDawnTex, side: THREE.DoubleSide });
  const makuDuskMat = new THREE.MeshBasicMaterial({ map: makuDuskTex, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshBasicMaterial({ color: 0x2a1810 });
  const cordMat = new THREE.MeshBasicMaterial({ color: 0xc29b62 });
  materials.push(makuDawnMat, makuDuskMat, poleMat, cordMat);

  const makuPanelGeo = new THREE.PlaneGeometry(4.8, 1.72, 1, 1);
  const makuPoleGeo = new THREE.CylinderGeometry(0.055, 0.065, 2.35, 6);
  geometries.push(makuPanelGeo, makuPoleGeo);

  const makuSegments: { x: number; z: number; rotY: number; color: Color }[] = [
    // Left flank: Dusk half (-Z) & Dawn half (+Z)
    { x: -7.6, z: -2.6, rotY: Math.PI / 2, color: 'b' },
    { x: -7.6, z: 2.6, rotY: Math.PI / 2, color: 'w' },
    // Right flank: Dusk half (-Z) & Dawn half (+Z)
    { x: 7.6, z: -2.6, rotY: -Math.PI / 2, color: 'b' },
    { x: 7.6, z: 2.6, rotY: -Math.PI / 2, color: 'w' },
    // Angled rear corner enclosures (stay clear of center camera sightline!)
    { x: -6.2, z: -6.8, rotY: Math.PI * 0.24, color: 'b' },
    { x: 6.2, z: -6.8, rotY: -Math.PI * 0.24, color: 'b' },
    { x: -6.2, z: 6.8, rotY: Math.PI * 0.76, color: 'w' },
    { x: 6.2, z: 6.8, rotY: -Math.PI * 0.76, color: 'w' },
  ];

  for (const seg of makuSegments) {
    const sg = new THREE.Group();
    sg.position.set(seg.x, -1.12, seg.z);
    sg.rotation.y = seg.rotY;

    const panel = new THREE.Mesh(makuPanelGeo, seg.color === 'w' ? makuDawnMat : makuDuskMat);
    panel.position.y = 1.05;
    sg.add(panel);

    for (const px of [-2.42, 0, 2.42]) {
      const p = new THREE.Mesh(makuPoleGeo, poleMat);
      p.position.set(px, 1.15, 0);
      sg.add(p);
    }
    group.add(sg);
  }

  // 5. Nobori war banners per side waving in a vertex shader!
  // Dawn (+Z side) = Red Sun nobori; Dusk (-Z side) = Indigo Moon nobori.
  const noboriDawnTex = createClanMonTexture('w', 'nobori');
  const noboriDuskTex = createClanMonTexture('b', 'nobori');
  textures.push(noboriDawnTex, noboriDuskTex);

  const noboriClothGeo = new THREE.PlaneGeometry(0.94, 2.65, 8, 18);
  const noboriPoleGeo = new THREE.CylinderGeometry(0.036, 0.045, 4.15, 6);
  const noboriCrossGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.02, 6);
  geometries.push(noboriClothGeo, noboriPoleGeo, noboriCrossGeo);

  const makeBannerMaterial = (tex: THREE.Texture, phase: number): THREE.ShaderMaterial => {
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uMap: { value: tex },
        uTime: { value: 0 },
        uWaveAmp: { value: initialQuality.tier === 'low' || initialQuality.reducedMotion ? 0 : 1 },
        uPhase: { value: phase },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uWaveAmp;
        uniform float uPhase;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 pos = position;
          // Pin top edge (uv.y = 1) and pole side (uv.x = 0); ripple free cloth edge in battlefield wind!
          float freeX = smoothstep(0.0, 0.9, uv.x);
          float freeY = smoothstep(1.0, 0.08, uv.y);
          float pinMask = freeX * (0.35 + 0.65 * freeY);
          float wave1 = sin(uTime * 3.1 + uv.y * 5.8 - uv.x * 3.4 + uPhase);
          float wave2 = cos(uTime * 5.2 + uv.y * 9.5 + uPhase * 1.7) * 0.35;
          pos.z += (wave1 + wave2) * 0.14 * pinMask * uWaveAmp;
          pos.x += sin(uTime * 2.4 + uv.y * 4.0 + uPhase) * 0.04 * freeY * uWaveAmp;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec2 vUv;
        void main() {
          vec4 texCol = texture2D(uMap, vUv);
          // Warm sunset ambient tint so banners sit naturally in the dusk war camp
          vec3 col = texCol.rgb * vec3(1.02, 0.92, 0.86);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    materials.push(mat);
    return mat;
  };

  const bannerMaterials: THREE.ShaderMaterial[] = [];
  const noboriSpecs: { x: number; z: number; rotY: number; color: Color; phase: number }[] = [
    // Behind Dawn (+Z side) — Red Sun banners framing left & right
    { x: -4.8, z: 6.7, rotY: 0.25, color: 'w', phase: 0.2 },
    { x: -6.4, z: 5.5, rotY: 0.58, color: 'w', phase: 1.5 },
    { x: 4.8, z: 6.7, rotY: -0.25, color: 'w', phase: 2.7 },
    { x: 6.4, z: 5.5, rotY: -0.58, color: 'w', phase: 4.0 },
    // Behind Dusk (-Z side) — Indigo Moon banners framing left & right
    { x: -4.8, z: -6.7, rotY: Math.PI - 0.25, color: 'b', phase: 0.9 },
    { x: -6.4, z: -5.5, rotY: Math.PI - 0.58, color: 'b', phase: 2.2 },
    { x: 4.8, z: -6.7, rotY: Math.PI + 0.25, color: 'b', phase: 3.4 },
    { x: 6.4, z: -5.5, rotY: Math.PI + 0.58, color: 'b', phase: 4.8 },
  ];

  for (const nb of noboriSpecs) {
    const ng = new THREE.Group();
    ng.position.set(nb.x, -1.12, nb.z);
    ng.rotation.y = nb.rotY;

    const pole = new THREE.Mesh(noboriPoleGeo, poleMat);
    pole.position.set(-0.5, 2.05, 0);
    const cross = new THREE.Mesh(noboriCrossGeo, poleMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0.0, 4.08, 0);

    const bMat = makeBannerMaterial(nb.color === 'w' ? noboriDawnTex : noboriDuskTex, nb.phase);
    bannerMaterials.push(bMat);
    const cloth = new THREE.Mesh(noboriClothGeo, bMat);
    cloth.position.set(0.0, 2.72, 0);

    ng.add(pole, cross, cloth);
    group.add(ng);
  }

  // 6. Four Corner Fire Braziers (kagaribi) with animated flame shader & flickering PointLights
  const ironMat = new THREE.MeshBasicMaterial({ color: 0x191314 });
  const coalMat = new THREE.MeshBasicMaterial({ color: 0xff621a });
  materials.push(ironMat, coalMat);

  const tripodLegGeo = new THREE.CylinderGeometry(0.04, 0.05, 1.08, 6);
  const bowlGeo = new THREE.CylinderGeometry(0.36, 0.22, 0.28, 8);
  const coalGeo = new THREE.SphereGeometry(0.25, 10, 8);
  const flameGeo = new THREE.ConeGeometry(0.28, 0.78, 8, 6, true);
  geometries.push(tripodLegGeo, bowlGeo, coalGeo, flameGeo);

  const flameMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uFlicker: { value: initialQuality.tier === 'high' && !initialQuality.reducedMotion ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlicker;
      varying vec2 vUv;
      varying float vH;
      void main() {
        vUv = uv;
        vH = clamp((position.y + 0.39) / 0.78, 0.0, 1.0);
        vec3 pos = position;
        float sway = sin(uTime * 8.5 + position.y * 7.0 + modelMatrix[3].x * 2.3) * 0.08 * vH * uFlicker;
        float swayZ = cos(uTime * 7.1 + position.y * 6.0 + modelMatrix[3].z * 2.7) * 0.07 * vH * uFlicker;
        pos.x += sway;
        pos.z += swayZ;
        pos.y += sin(uTime * 11.0 + modelMatrix[3].x) * 0.05 * vH * uFlicker;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlicker;
      varying vec2 vUv;
      varying float vH;
      void main() {
        float tongue = sin(vUv.x * 18.84 + uTime * 7.5 * uFlicker) * 0.16 +
                       cos(vUv.x * 12.56 - uTime * 11.0 * uFlicker) * 0.1;
        float mask = smoothstep(0.0, 0.18, vH) * (1.0 - smoothstep(0.55 + tongue, 1.0, vH));
        vec3 core = vec3(1.0, 0.94, 0.56);
        vec3 mid = vec3(1.0, 0.48, 0.1);
        vec3 tip = vec3(0.85, 0.12, 0.04);
        vec3 col = mix(core, mid, smoothstep(0.05, 0.48, vH));
        col = mix(col, tip, smoothstep(0.45, 0.9, vH));
        gl_FragColor = vec4(col * 1.45, mask * 0.92);
      }
    `,
  });
  materials.push(flameMat);

  interface BrazierLightRecord {
    light: THREE.PointLight;
    phase: number;
  }
  const brazierLights: BrazierLightRecord[] = [];
  const brazierCorners: [number, number][] = [
    [-4.95, -4.95],
    [4.95, -4.95],
    [-4.95, 4.95],
    [4.95, 4.95],
  ];

  brazierCorners.forEach(([bx, bz], idx) => {
    const bg = new THREE.Group();
    bg.position.set(bx, -0.28, bz);

    // Three wrought-iron tripod legs
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const leg = new THREE.Mesh(tripodLegGeo, ironMat);
      leg.position.set(Math.cos(a) * 0.2, 0.48, Math.sin(a) * 0.2);
      leg.rotation.set(Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18);
      bg.add(leg);
    }

    const bowl = new THREE.Mesh(bowlGeo, ironMat);
    bowl.position.y = 0.98;
    const coals = new THREE.Mesh(coalGeo, coalMat);
    coals.position.y = 1.05;
    coals.scale.set(1.15, 0.52, 1.15);

    const flameOuter = new THREE.Mesh(flameGeo, flameMat);
    flameOuter.position.y = 1.44;
    const flameInner = new THREE.Mesh(flameGeo, flameMat);
    flameInner.position.y = 1.38;
    flameInner.scale.set(0.62, 0.72, 0.62);
    flameInner.rotation.y = Math.PI * 0.35;

    bg.add(bowl, coals, flameOuter, flameInner);

    // Flickering warm fire PointLight (disabled on tier 'low' -> emissive only!)
    const light = new THREE.PointLight(
      0xff7426,
      initialQuality.tier === 'high' ? 2.4 : 0,
      11.5,
      1.75,
    );
    light.position.set(0, 1.65, 0);
    bg.add(light);
    brazierLights.push({ light, phase: idx * 1.93 });

    group.add(bg);
  });

  // 7. Battlefield Props: Katana Rack + Instanced Arrows Stuck in Ground + Smoke Wisps
  const katanaRack = buildKatanaRack(geometries, materials);
  katanaRack.position.set(5.48, -0.28, 0.35);
  katanaRack.rotation.y = -Math.PI / 2;
  group.add(katanaRack);

  // Arrows embedded at dramatic impact angles in the surrounding earth (InstancedMesh = 2 draw calls!)
  const arrowShaftGeo = new THREE.CylinderGeometry(0.014, 0.016, 0.92, 5);
  const arrowFletchGeo = new THREE.ConeGeometry(0.048, 0.16, 4);
  geometries.push(arrowShaftGeo, arrowFletchGeo);

  const arrowShaftMat = new THREE.MeshBasicMaterial({ color: 0x3b2316 });
  const arrowFletchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  materials.push(arrowShaftMat, arrowFletchMat);

  const arrowShafts = new THREE.InstancedMesh(arrowShaftGeo, arrowShaftMat, ARROW_COUNT);
  const arrowFletches = new THREE.InstancedMesh(arrowFletchGeo, arrowFletchMat, ARROW_COUNT);
  const dummy = new THREE.Object3D();

  let seed = 7919;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const fletchColors = [
    new THREE.Color(0xece0cc),
    new THREE.Color(0xc92634),
    new THREE.Color(0x526ec9),
  ];

  for (let i = 0; i < ARROW_COUNT; i++) {
    const a = (i / ARROW_COUNT) * Math.PI * 2 + (rand() - 0.5) * 0.25;
    const radius = 6.2 + rand() * 6.5;
    const ax = Math.cos(a) * radius;
    const az = Math.sin(a) * radius;
    const tiltX = (rand() - 0.5) * 0.65;
    const tiltZ = (rand() - 0.5) * 0.65;
    const yaw = rand() * Math.PI * 2;

    dummy.position.set(ax, -0.78, az);
    dummy.rotation.set(tiltX, yaw, tiltZ);
    dummy.scale.setScalar(0.9 + rand() * 0.35);
    dummy.updateMatrix();
    arrowShafts.setMatrixAt(i, dummy.matrix);

    // Position fletching at upper end of shaft along its tilted local +Y
    const up = new THREE.Vector3(0, 0.42, 0).applyEuler(dummy.rotation).multiplyScalar(dummy.scale.y);
    dummy.position.add(up);
    dummy.updateMatrix();
    arrowFletches.setMatrixAt(i, dummy.matrix);
    arrowFletches.setColorAt(i, fletchColors[i % fletchColors.length]);
  }
  arrowShafts.instanceMatrix.needsUpdate = true;
  arrowFletches.instanceMatrix.needsUpdate = true;
  if (arrowFletches.instanceColor) arrowFletches.instanceColor.needsUpdate = true;
  group.add(arrowShafts, arrowFletches);

  // Soft rising smoke wisps across the distant battlefield
  const smokeTex = makeSmokeWispTexture();
  textures.push(smokeTex);
  const smokeGeo = new THREE.PlaneGeometry(3.4, 3.4);
  geometries.push(smokeGeo);
  const smokeMat = new THREE.MeshBasicMaterial({
    map: smokeTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(smokeMat);

  interface SmokeRecord {
    mesh: THREE.Mesh;
    baseX: number;
    baseZ: number;
    baseY: number;
    speed: number;
    phase: number;
  }
  const smokeWisps: SmokeRecord[] = [];
  const smokeSpots: [number, number][] = [
    [-8.8, -9.2],
    [9.2, -8.5],
    [-11.5, -2.2],
    [11.0, 2.4],
    [-5.0, -5.0],
    [5.0, -5.0],
    [-8.5, 8.8],
    [8.6, 9.0],
  ];
  smokeSpots.forEach(([sx, sz], i) => {
    const m = new THREE.Mesh(smokeGeo, smokeMat);
    const by = 0.8 + (i % 3) * 0.7;
    m.position.set(sx, by, sz);
    m.rotation.y = (i * 0.85) % Math.PI;
    m.scale.setScalar(0.85 + (i % 3) * 0.32);
    group.add(m);
    smokeWisps.push({
      mesh: m,
      baseX: sx,
      baseZ: sz,
      baseY: by,
      speed: 0.32 + (i % 4) * 0.08,
      phase: i * 1.4,
    });
  });

  // 8. Instanced Rising Embers (cut completely on tier 'low'!)
  const emberGeo = new THREE.OctahedronGeometry(0.042, 0);
  geometries.push(emberGeo);
  const emberMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(emberMat);

  const embersMesh = new THREE.InstancedMesh(emberGeo, emberMat, MAX_EMBERS);
  embersMesh.frustumCulled = false;
  embersMesh.name = 'RisingEmbers';
  group.add(embersMesh);

  const ex = new Float32Array(MAX_EMBERS);
  const ey = new Float32Array(MAX_EMBERS);
  const ez = new Float32Array(MAX_EMBERS);
  const eRise = new Float32Array(MAX_EMBERS);
  const ePhase = new Float32Array(MAX_EMBERS);
  const eScale = new Float32Array(MAX_EMBERS);

  const emberPalette = [
    new THREE.Color(0xff9b2e),
    new THREE.Color(0xff5a1f),
    new THREE.Color(0xffd466),
    new THREE.Color(0xff381c),
  ];

  for (let i = 0; i < MAX_EMBERS; i++) {
    ex[i] = (rand() - 0.5) * 24;
    ey[i] = rand() * 11 - 0.9;
    ez[i] = (rand() - 0.5) * 24;
    eRise[i] = 0.55 + rand() * 0.85;
    ePhase[i] = rand() * Math.PI * 2;
    eScale[i] = 0.55 + rand() * 1.05;
    embersMesh.setColorAt(i, emberPalette[i % emberPalette.length]);
  }
  if (embersMesh.instanceColor) embersMesh.instanceColor.needsUpdate = true;

  let activeEmbers = initialQuality.tier === 'low' ? 0 : MAX_EMBERS;
  embersMesh.count = activeEmbers;
  embersMesh.visible = activeEmbers > 0;

  function syncEmbersMatrix(count: number, t: number): void {
    if (count === 0) return;
    for (let i = 0; i < count; i++) {
      const flicker = 0.72 + 0.38 * Math.sin(t * 7.0 + ePhase[i]);
      dummy.position.set(ex[i], ey[i], ez[i]);
      dummy.rotation.set(t + ePhase[i], t * 1.3 + ePhase[i], 0);
      dummy.scale.setScalar(eScale[i] * flicker);
      dummy.updateMatrix();
      embersMesh.setMatrixAt(i, dummy.matrix);
    }
    embersMesh.instanceMatrix.needsUpdate = true;
  }
  syncEmbersMatrix(activeEmbers, 0);

  // 9. A few poetic drifting sakura petals amidst the battlefield embers
  const petalGeo = createPetalGeometry();
  geometries.push(petalGeo);
  const petalMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
  });
  materials.push(petalMat);

  const petalsMesh = new THREE.InstancedMesh(petalGeo, petalMat, MAX_PETALS);
  petalsMesh.frustumCulled = false;
  petalsMesh.name = 'BattlefieldPetals';
  group.add(petalsMesh);

  const px = new Float32Array(MAX_PETALS);
  const py = new Float32Array(MAX_PETALS);
  const pz = new Float32Array(MAX_PETALS);
  const rx = new Float32Array(MAX_PETALS);
  const ry = new Float32Array(MAX_PETALS);
  const rz = new Float32Array(MAX_PETALS);
  const fallSpeed = new Float32Array(MAX_PETALS);
  const driftPhase = new Float32Array(MAX_PETALS);
  const pScale = new Float32Array(MAX_PETALS);

  const petalPalette = [
    new THREE.Color(0xffc2d6),
    new THREE.Color(0xff9bb8),
    new THREE.Color(0xffe1ea),
  ];

  for (let i = 0; i < MAX_PETALS; i++) {
    px[i] = (rand() - 0.5) * 22;
    py[i] = rand() * 10;
    pz[i] = (rand() - 0.5) * 22;
    rx[i] = rand() * Math.PI * 2;
    ry[i] = rand() * Math.PI * 2;
    rz[i] = rand() * Math.PI * 2;
    fallSpeed[i] = 0.34 + rand() * 0.36;
    driftPhase[i] = rand() * Math.PI * 2;
    pScale[i] = 0.8 + rand() * 0.7;
    petalsMesh.setColorAt(i, petalPalette[i % petalPalette.length]);
  }
  if (petalsMesh.instanceColor) petalsMesh.instanceColor.needsUpdate = true;

  let activePetals = initialQuality.tier === 'low' ? LOW_PETALS : MAX_PETALS;
  petalsMesh.count = activePetals;

  function syncPetalsMatrix(count: number): void {
    for (let i = 0; i < count; i++) {
      dummy.position.set(px[i], py[i], pz[i]);
      dummy.rotation.set(rx[i], ry[i], rz[i]);
      dummy.scale.setScalar(pScale[i]);
      dummy.updateMatrix();
      petalsMesh.setMatrixAt(i, dummy.matrix);
    }
    petalsMesh.instanceMatrix.needsUpdate = true;
  }
  syncPetalsMatrix(activePetals);

  function setQuality(q: SceneQuality): void {
    const high = q.tier === 'high';
    const allowAnim = high && !q.reducedMotion;

    // Tier 'low' cuts embers, banner vertex animation, and brazier point lights (emissive only)
    activeEmbers = high ? MAX_EMBERS : 0;
    embersMesh.count = activeEmbers;
    embersMesh.visible = activeEmbers > 0;
    if (activeEmbers > 0) syncEmbersMatrix(activeEmbers, 0);

    activePetals = high ? MAX_PETALS : LOW_PETALS;
    petalsMesh.count = activePetals;
    syncPetalsMatrix(activePetals);

    for (const bMat of bannerMaterials) {
      bMat.uniforms.uWaveAmp.value = allowAnim ? 1.0 : 0.0;
    }

    flameMat.uniforms.uFlicker.value = allowAnim ? 1.0 : 0.0;
    for (const b of brazierLights) {
      b.light.intensity = high ? 2.4 : 0;
    }
  }

  function update(dt: number, t: number, quality: SceneQuality): void {
    const high = quality.tier === 'high';
    const motionFactor = quality.reducedMotion ? 0.12 : 1.0;
    const effDt = dt * motionFactor;

    skyMat.uniforms.uTime.value = t * motionFactor;

    // Animated nobori banner shader time (frozen on tier 'low')
    if (high && !quality.reducedMotion) {
      for (const bMat of bannerMaterials) {
        bMat.uniforms.uTime.value = t;
      }
    }

    // Corner braziers flame flicker + PointLight flicker (emissive only on tier 'low')
    flameMat.uniforms.uTime.value = high ? t * motionFactor : 0;
    if (high) {
      for (const b of brazierLights) {
        if (quality.reducedMotion) {
          b.light.intensity = 2.2;
        } else {
          const flick =
            Math.sin(t * 9.3 + b.phase) * 0.34 +
            Math.sin(t * 17.7 + b.phase * 1.9) * 0.18 +
            Math.cos(t * 4.6 + b.phase) * 0.16;
          b.light.intensity = 2.35 + flick;
        }
      }
    }

    // Gently drifting battlefield smoke wisps
    for (const s of smokeWisps) {
      const cycle = ((t * s.speed * motionFactor + s.phase) % 4.2) / 4.2;
      s.mesh.position.y = s.baseY + cycle * 2.6;
      s.mesh.position.x = s.baseX + Math.sin(t * 0.5 * motionFactor + s.phase) * 0.65;
      const sc = 0.75 + cycle * 0.75;
      s.mesh.scale.setScalar(sc);
    }

    // Rising instanced embers (high tier only)
    if (activeEmbers > 0) {
      for (let i = 0; i < activeEmbers; i++) {
        const ph = ePhase[i];
        ey[i] += eRise[i] * effDt;
        ex[i] += (0.28 + Math.sin(t * 1.2 + ph) * 0.42) * effDt;
        ez[i] += (0.14 + Math.cos(t * 1.0 + ph) * 0.36) * effDt;
        if (ey[i] > 10.2) {
          ey[i] = -0.9;
          ex[i] = ((ex[i] + 12) % 24) - 12;
          ez[i] = ((ez[i] + 12) % 24) - 12;
        }
        if (ex[i] > 12.5) ex[i] -= 25;
        if (ez[i] > 12.5) ez[i] -= 25;
      }
      syncEmbersMatrix(activeEmbers, t);
    }

    // Poetic drifting sakura petals
    for (let i = 0; i < activePetals; i++) {
      const ph = driftPhase[i];
      py[i] -= fallSpeed[i] * effDt;
      px[i] += (0.6 + Math.sin(t * 0.75 + ph) * 0.35) * effDt;
      pz[i] += (0.2 + Math.cos(t * 0.6 + ph) * 0.3) * effDt;
      rx[i] += (1.1 + (i % 3) * 0.4) * effDt;
      ry[i] += (0.85 + (i % 4) * 0.3) * effDt;
      rz[i] += 0.6 * effDt;

      if (py[i] < -1.0) {
        py[i] = 10.0;
        px[i] = ((px[i] + 11) % 22) - 11;
        pz[i] = ((pz[i] + 11) % 22) - 11;
      }
      if (px[i] > 11.5) px[i] -= 23;
      if (pz[i] > 11.5) pz[i] -= 23;
    }
    syncPetalsMatrix(activePetals);
  }

  function dispose(): void {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  }

  return {
    group,
    update,
    setQuality,
    dispose,
  };
}

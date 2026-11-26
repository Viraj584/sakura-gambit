import * as THREE from 'three';
import type { SceneQuality } from '../contracts';

export interface ArenaController {
  readonly group: THREE.Group;
  update(dt: number, t: number, quality: SceneQuality): void;
  setQuality(quality: SceneQuality): void;
  dispose(): void;
}

const MAX_PETALS = 260;
const LOW_PETALS = 70;

function createPetalGeometry(): THREE.BufferGeometry {
  // Curved sakura petal with notched tip
  const positions = new Float32Array([
    // base -> left mid -> center
    0, -0.09, 0.01,
    -0.065, 0.01, 0.025,
    0, 0.04, 0,
    // base -> center -> right mid
    0, -0.09, 0.01,
    0, 0.04, 0,
    0.065, 0.01, 0.025,
    // left mid -> left tip -> center
    -0.065, 0.01, 0.025,
    -0.042, 0.095, -0.01,
    0, 0.04, 0,
    // center -> right tip -> right mid
    0, 0.04, 0,
    0.042, 0.095, -0.01,
    0.065, 0.01, 0.025,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildToriiGate(mat: THREE.Material, accentMat: THREE.Material): THREE.Group {
  const torii = new THREE.Group();
  // Two slightly inward-tilted main pillars (hashira)
  const pillarGeo = new THREE.CylinderGeometry(0.42, 0.56, 11.5, 10);
  const baseGeo = new THREE.CylinderGeometry(0.76, 0.92, 1.3, 10);
  for (const sx of [-1, 1]) {
    const p = new THREE.Mesh(pillarGeo, mat);
    p.position.set(sx * 4.2, 5.2, 0);
    p.rotation.z = sx * 0.035;
    torii.add(p);

    const b = new THREE.Mesh(baseGeo, accentMat);
    b.position.set(sx * 4.4, 0.3, 0);
    torii.add(b);
  }
  // Lower tie beam (nuki)
  const nuki = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.65, 0.65), mat);
  nuki.position.set(0, 8.6, 0);
  torii.add(nuki);
  // Central strut (gakuzuka)
  const strut = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.85, 0.55), accentMat);
  strut.position.set(0, 9.75, 0);
  torii.add(strut);
  // Upper lintel (shimaki + curved kasagi wings)
  const shimaki = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.65, 0.85), mat);
  shimaki.position.set(0, 10.65, 0);
  torii.add(shimaki);

  const kasagiCenter = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.55, 1.1), accentMat);
  kasagiCenter.position.set(0, 11.15, 0);
  torii.add(kasagiCenter);

  const wingGeo = new THREE.BoxGeometry(2.6, 0.55, 1.15);
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(wingGeo, accentMat);
    wing.position.set(sx * 6.5, 11.45, 0);
    wing.rotation.z = sx * 0.24;
    torii.add(wing);
  }
  return torii;
}

export function createArena(initialQuality: SceneQuality): ArenaController {
  const group = new THREE.Group();
  group.name = 'SakuraShrineArena';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // 1. Twilight gradient sky dome with twinkling stars & glowing sakura moon
  const skyGeo = new THREE.SphereGeometry(95, 36, 24);
  geometries.push(skyGeo);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uZenith: { value: new THREE.Color(0x0c0a21) },
      uMidSky: { value: new THREE.Color(0x2d1d4f) },
      uHorizon: { value: new THREE.Color(0xb85e85) },
      uGlow: { value: new THREE.Color(0xffb59e) },
      uMoonDir: { value: new THREE.Vector3(-0.18, 0.29, -0.94).normalize() },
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
      uniform vec3 uMoonDir;
      varying vec3 vDir;

      float starHash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.25, 1.0);
        // Smooth twilight gradient: horizon -> mid violet -> zenith indigo
        vec3 col = mix(uHorizon, uMidSky, smoothstep(0.0, 0.32, h));
        col = mix(col, uZenith, smoothstep(0.24, 0.78, h));

        // Warm dusk band near the torii horizon (-Z)
        float horizonBand = exp(-abs(d.y - 0.02) * 8.5);
        float backFocus = pow(max(0.0, dot(normalize(vec3(d.x, 0.0, d.z)), vec3(0.0, 0.0, -1.0))), 2.0);
        col += uGlow * horizonBand * (0.28 + 0.42 * backFocus);

        // Glowing sakura moon disc + halo
        float moonDot = dot(d, uMoonDir);
        float moonDisc = smoothstep(0.9968, 0.9978, moonDot);
        float moonHalo = pow(max(0.0, moonDot), 48.0) * 0.65 + pow(max(0.0, moonDot), 10.0) * 0.22;
        col += vec3(1.0, 0.88, 0.92) * moonDisc * 1.4;
        col += vec3(1.0, 0.72, 0.85) * moonHalo;

        // Subtle procedural twilight stars in upper sky
        if (d.y > 0.12) {
          vec3 cell = floor(d * 130.0);
          float r = starHash(cell);
          if (r > 0.992) {
            float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + fract(r * 97.0) * 3.0) + r * 62.0);
            float mask = smoothstep(0.12, 0.45, d.y);
            col += vec3(1.0, 0.92, 0.98) * twinkle * mask * 0.9;
          }
        }

        // Below horizon water mirror tint
        if (d.y < 0.0) {
          col = mix(col, uZenith * 0.65, smoothstep(0.0, -0.2, d.y));
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  materials.push(skyMat);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 2. Reflective twilight shrine water plane
  const waterGeo = new THREE.PlaneGeometry(180, 180, 1, 1);
  geometries.push(waterGeo);
  const waterMat = new THREE.ShaderMaterial({
    transparent: false,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(0x131029) },
      uMid: { value: new THREE.Color(0x2c204d) },
      uHorizon: { value: new THREE.Color(0xa6537b) },
      uMoonReflect: { value: new THREE.Color(0xffc9dc) },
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
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uMoonReflect;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz;
        float dist = length(p);

        // Multi-directional gentle ripples
        float w1 = sin(p.x * 1.1 + uTime * 0.9) * cos(p.y * 0.9 - uTime * 0.7);
        float w2 = sin((p.x * 0.7 - p.y * 0.8) * 1.9 + uTime * 1.3) * 0.5;
        float daisRing = sin(dist * 3.8 - uTime * 2.2) * exp(-max(0.0, dist - 8.2) * 0.32);
        float ripple = (w1 + w2) * 0.5 + daisRing * 0.45;

        // Fresnel-like distance fade toward twilight horizon color
        vec3 col = mix(uDeep, uMid, smoothstep(6.0, 26.0, dist));
        col = mix(col, uHorizon * 0.75, smoothstep(22.0, 72.0, dist));

        // Shimmering moon reflection path toward -Z
        float moonLane = exp(-pow((p.x + 3.5 + ripple * 0.75) * 0.22, 2.0)) * smoothstep(2.0, -45.0, p.y);
        float sparkle = smoothstep(0.35, 0.92, ripple * 0.5 + 0.5);
        col += uMoonReflect * moonLane * (0.28 + 0.52 * sparkle);

        // Soft dais perimeter foam/light ring
        float shore = exp(-pow((dist - 8.55) * 2.2, 2.0));
        col += vec3(0.95, 0.72, 0.88) * shore * (0.35 + 0.15 * sin(uTime * 2.4));

        // Subtle wave crest highlights
        col += vec3(0.36, 0.28, 0.54) * max(0.0, ripple) * 0.12;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  materials.push(waterMat);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.12;
  group.add(water);

  // 3. Distant O-Torii gate silhouette + misty twilight hills & sakura silhouettes
  const toriiMat = new THREE.MeshBasicMaterial({ color: 0x26142c });
  const toriiAccentMat = new THREE.MeshBasicMaterial({ color: 0x3b1a36 });
  materials.push(toriiMat, toriiAccentMat);

  const torii = buildToriiGate(toriiMat, toriiAccentMat);
  torii.position.set(0, -1.3, -34);
  torii.scale.setScalar(1.25);
  group.add(torii);

  // Distant layered twilight mountains / islands around the lake
  const hillMat = new THREE.MeshBasicMaterial({ color: 0x1b1433 });
  materials.push(hillMat);
  const hillSpecs: [number, number, number, number, number][] = [
    [-26, -42, 16, 8.5, 11],
    [25, -40, 18, 9.2, 12],
    [-40, -18, 14, 6.2, 14],
    [40, -16, 15, 6.5, 14],
    [-28, 36, 17, 7.0, 12],
    [28, 38, 16, 6.5, 11],
  ];
  for (const [hx, hz, rx, ry, rz] of hillSpecs) {
    const hGeo = new THREE.ConeGeometry(1, 1, 7);
    geometries.push(hGeo);
    const hill = new THREE.Mesh(hGeo, hillMat);
    hill.position.set(hx, -1.2 + ry * 0.42, hz);
    hill.scale.set(rx, ry, rz);
    group.add(hill);
  }

  // Stylized distant sakura tree silhouettes framing the shrine
  const trunkMat = new THREE.MeshBasicMaterial({ color: 0x1f142e });
  const canopyMat = new THREE.MeshBasicMaterial({ color: 0x6b3a63 });
  materials.push(trunkMat, canopyMat);
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.55, 5.2, 7);
  const canopyGeo = new THREE.IcosahedronGeometry(2.6, 1);
  geometries.push(trunkGeo, canopyGeo);
  for (const [tx, tz, sc] of [
    [-16, -20, 1.15],
    [17, -19, 1.05],
    [-19, 17, 0.95],
    [18, 18, 1.0],
  ] as [number, number, number][]) {
    const tree = new THREE.Group();
    tree.position.set(tx, -1.1, tz);
    tree.scale.setScalar(sc);
    const tr = new THREE.Mesh(trunkGeo, trunkMat);
    tr.position.y = 2.4;
    tr.rotation.z = tx < 0 ? -0.12 : 0.12;
    tree.add(tr);
    for (const [cx, cy, cz, cr] of [
      [0, 5.4, 0, 1.05],
      [-1.5, 4.7, 0.4, 0.75],
      [1.4, 4.9, -0.3, 0.82],
    ]) {
      const cMesh = new THREE.Mesh(canopyGeo, canopyMat);
      cMesh.position.set(cx, cy, cz);
      cMesh.scale.set(cr * 1.25, cr * 0.65, cr);
      tree.add(cMesh);
    }
    group.add(tree);
  }

  // 4. Floating paper lanterns (tōrō / chōchin) with warm glow
  const lanternGroup = new THREE.Group();
  lanternGroup.name = 'FloatingLanterns';
  group.add(lanternGroup);

  const lanBodyGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.48, 8);
  const lanCapGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.06, 8);
  const lanHaloGeo = new THREE.SphereGeometry(0.46, 10, 8);
  geometries.push(lanBodyGeo, lanCapGeo, lanHaloGeo);

  const lanWoodMat = new THREE.MeshBasicMaterial({ color: 0x38202c });
  const lanPaperWarm = new THREE.MeshBasicMaterial({ color: 0xffd28a });
  const lanPaperPink = new THREE.MeshBasicMaterial({ color: 0xffb3cf });
  const lanHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffb366,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materials.push(lanWoodMat, lanPaperWarm, lanPaperPink, lanHaloMat);

  interface LanternRecord {
    mesh: THREE.Group;
    baseY: number;
    angle: number;
    radius: number;
    bobSpeed: number;
    driftSpeed: number;
    phase: number;
  }

  const lanterns: LanternRecord[] = [];
  const lanternCount = 14;
  for (let i = 0; i < lanternCount; i++) {
    const angle = (i / lanternCount) * Math.PI * 2 + (i % 2) * 0.22;
    const isWater = i % 3 === 0;
    const radius = isWater ? 10.2 + (i % 4) * 2.1 : 9.4 + (i % 5) * 2.8;
    const baseY = isWater ? -0.78 : 1.6 + (i % 4) * 1.45;

    const lg = new THREE.Group();
    const body = new THREE.Mesh(lanBodyGeo, i % 4 === 1 ? lanPaperPink : lanPaperWarm);
    const topCap = new THREE.Mesh(lanCapGeo, lanWoodMat);
    topCap.position.y = 0.26;
    const botCap = new THREE.Mesh(lanCapGeo, lanWoodMat);
    botCap.position.y = -0.26;
    const halo = new THREE.Mesh(lanHaloGeo, lanHaloMat);
    lg.add(body, topCap, botCap, halo);

    const sc = isWater ? 0.92 : 0.78 + (i % 3) * 0.16;
    lg.scale.setScalar(sc);
    lg.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
    lanternGroup.add(lg);
    lanterns.push({
      mesh: lg,
      baseY,
      angle,
      radius,
      bobSpeed: 0.7 + (i % 5) * 0.18,
      driftSpeed: (i % 2 === 0 ? 1 : -1) * (0.018 + (i % 4) * 0.006),
      phase: i * 1.37,
    });
  }

  // 5. Instanced drifting sakura petals
  const petalGeo = createPetalGeometry();
  geometries.push(petalGeo);
  const petalMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  materials.push(petalMat);

  const petalsMesh = new THREE.InstancedMesh(petalGeo, petalMat, MAX_PETALS);
  petalsMesh.frustumCulled = false;
  petalsMesh.name = 'SakuraPetals';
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
    new THREE.Color(0xffc7de),
    new THREE.Color(0xffa4cc),
    new THREE.Color(0xffe6f1),
    new THREE.Color(0xffd2e5),
  ];

  // Deterministic pseudo-random seed for pleasant repeatable spread
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < MAX_PETALS; i++) {
    px[i] = (rand() - 0.5) * 26;
    py[i] = rand() * 12 - 0.5;
    pz[i] = (rand() - 0.5) * 26;
    rx[i] = rand() * Math.PI * 2;
    ry[i] = rand() * Math.PI * 2;
    rz[i] = rand() * Math.PI * 2;
    fallSpeed[i] = 0.38 + rand() * 0.45;
    driftPhase[i] = rand() * Math.PI * 2;
    pScale[i] = 0.75 + rand() * 0.85;
    petalsMesh.setColorAt(i, petalPalette[i % petalPalette.length]);
  }
  if (petalsMesh.instanceColor) petalsMesh.instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();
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
    activePetals = q.tier === 'low' ? LOW_PETALS : MAX_PETALS;
    petalsMesh.count = activePetals;
    syncPetalsMatrix(activePetals);
  }

  function update(dt: number, t: number, quality: SceneQuality): void {
    const motionFactor = quality.reducedMotion ? 0.12 : 1.0;
    const effDt = dt * motionFactor;

    skyMat.uniforms.uTime.value = t * motionFactor;
    waterMat.uniforms.uTime.value = t * motionFactor;

    // Gentle floating lanterns
    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      l.angle += l.driftSpeed * effDt;
      const bob = Math.sin(t * l.bobSpeed * motionFactor + l.phase) * (l.baseY < 0 ? 0.06 : 0.24);
      l.mesh.position.set(Math.cos(l.angle) * l.radius, l.baseY + bob, Math.sin(l.angle) * l.radius);
      l.mesh.rotation.y = t * 0.25 * motionFactor + l.phase;
    }

    // Drifting instanced sakura petals
    for (let i = 0; i < activePetals; i++) {
      const ph = driftPhase[i];
      py[i] -= fallSpeed[i] * effDt;
      px[i] += (0.55 + Math.sin(t * 0.7 + ph) * 0.35) * effDt;
      pz[i] += (0.2 + Math.cos(t * 0.55 + ph) * 0.3) * effDt;
      rx[i] += (1.1 + (i % 3) * 0.4) * effDt;
      ry[i] += (0.85 + (i % 4) * 0.3) * effDt;
      rz[i] += 0.6 * effDt;

      if (py[i] < -1.0) {
        py[i] = 11.2;
        px[i] = ((px[i] + 13) % 26) - 13;
        pz[i] = ((pz[i] + 13) % 26) - 13;
      }
      if (px[i] > 13.5) px[i] -= 27;
      if (pz[i] > 13.5) pz[i] -= 27;
    }
    syncPetalsMatrix(activePetals);
  }

  function dispose(): void {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  }

  return {
    group,
    update,
    setQuality,
    dispose,
  };
}

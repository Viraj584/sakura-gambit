import * as THREE from 'three';
import type { HighlightKind, Square } from '../contracts';
import {
  BOARD_EXTENT,
  BOARD_HALF,
  SQUARE_SIZE,
  coordsToSquare,
  isLightSquare,
  squareToWorldVec,
} from './palette';

export interface BoardController {
  readonly group: THREE.Group;
  readonly pickTargets: THREE.Object3D[];
  setHighlights(kind: HighlightKind, squares: Square[]): void;
  clearHighlights(kind?: HighlightKind): void;
  update(t: number, reducedMotion: boolean): void;
  setShadows(enabled: boolean): void;
  dispose(): void;
}

interface HighlightConfig {
  color: string;
  accent: string;
  yOffset: number;
  baseOpacity: number;
  pulseSpeed: number;
  pulseAmp: number;
  rotSpeed: number;
  style: 'selected' | 'legal' | 'capture' | 'check' | 'lastMove' | 'hover';
}

const HIGHLIGHT_CONFIG: Record<HighlightKind, HighlightConfig> = {
  lastMove: {
    color: '#f2c166',
    accent: '#ffdf9e',
    yOffset: 0.012,
    baseOpacity: 0.44,
    pulseSpeed: 1.6,
    pulseAmp: 0.08,
    rotSpeed: 0,
    style: 'lastMove',
  },
  hover: {
    color: '#fff6e6',
    accent: '#f5c774',
    yOffset: 0.016,
    baseOpacity: 0.56,
    pulseSpeed: 3.0,
    pulseAmp: 0.1,
    rotSpeed: 0,
    style: 'hover',
  },
  legal: {
    color: '#88f2c8',
    accent: '#ffe29e',
    yOffset: 0.02,
    baseOpacity: 0.84,
    pulseSpeed: 2.8,
    pulseAmp: 0.18,
    rotSpeed: 0.55,
    style: 'legal',
  },
  selected: {
    color: '#ffd257',
    accent: '#ff7b47',
    yOffset: 0.025,
    baseOpacity: 0.94,
    pulseSpeed: 3.6,
    pulseAmp: 0.16,
    rotSpeed: 0.85,
    style: 'selected',
  },
  capture: {
    color: '#ff4238',
    accent: '#ffd06b',
    yOffset: 0.028,
    baseOpacity: 0.96,
    pulseSpeed: 4.5,
    pulseAmp: 0.18,
    rotSpeed: -1.1,
    style: 'capture',
  },
  check: {
    color: '#ff1832',
    accent: '#ff9066',
    yOffset: 0.032,
    baseOpacity: 1.0,
    pulseSpeed: 6.2,
    pulseAmp: 0.25,
    rotSpeed: 1.35,
    style: 'check',
  },
};

function fallbackTexture(r: number, g: number, b: number): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}

function makeRuneTexture(cfg: HighlightConfig): THREE.Texture {
  if (typeof document === 'undefined') return fallbackTexture(255, 220, 140);
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d')!;
  const mid = s / 2;

  g.clearRect(0, 0, s, s);
  g.strokeStyle = cfg.color;
  g.fillStyle = cfg.color;
  g.shadowColor = cfg.color;
  g.shadowBlur = 14;

  if (cfg.style === 'lastMove') {
    const rg = g.createRadialGradient(mid, mid, 10, mid, mid, 118);
    rg.addColorStop(0, 'rgba(245, 195, 102, 0.3)');
    rg.addColorStop(1, 'rgba(245, 195, 102, 0.03)');
    g.fillStyle = rg;
    g.fillRect(14, 14, s - 28, s - 28);
    g.lineWidth = 7;
    g.strokeStyle = cfg.accent;
    const pad = 20;
    const len = 36;
    for (const [x, y, dx, dy] of [
      [pad, pad, 1, 1],
      [s - pad, pad, -1, 1],
      [pad, s - pad, 1, -1],
      [s - pad, s - pad, -1, -1],
    ]) {
      g.beginPath();
      g.moveTo(x + dx * len, y);
      g.lineTo(x, y);
      g.lineTo(x, y + dy * len);
      g.stroke();
    }
  } else if (cfg.style === 'hover') {
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(255, 244, 224, 0.9)';
    g.strokeRect(18, 18, s - 36, s - 36);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(245, 199, 116, 0.7)';
    g.strokeRect(28, 28, s - 56, s - 56);
  } else if (cfg.style === 'legal') {
    const rg = g.createRadialGradient(mid, mid, 0, mid, mid, 50);
    rg.addColorStop(0, '#ffffff');
    rg.addColorStop(0.35, cfg.color);
    rg.addColorStop(1, 'rgba(136, 242, 200, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(mid, mid, 50, 0, Math.PI * 2);
    g.fill();

    g.lineWidth = 4;
    g.beginPath();
    g.arc(mid, mid, 68, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([12, 10]);
    g.beginPath();
    g.arc(mid, mid, 86, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    g.strokeStyle = cfg.accent;
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const x = mid + Math.cos(a) * 68;
      const y = mid + Math.sin(a) * 68;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.stroke();
  } else {
    const rg = g.createRadialGradient(mid, mid, 24, mid, mid, 118);
    rg.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    rg.addColorStop(0.75, cfg.style === 'check' ? 'rgba(255, 24, 50, 0.36)' : 'rgba(255, 200, 100, 0.16)');
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(mid, mid, 118, 0, Math.PI * 2);
    g.fill();

    g.lineWidth = cfg.style === 'check' ? 8 : 6;
    g.beginPath();
    g.arc(mid, mid, 108, 0, Math.PI * 2);
    g.stroke();

    g.lineWidth = 3.5;
    g.strokeStyle = cfg.accent;
    g.beginPath();
    g.arc(mid, mid, 90, 0, Math.PI * 2);
    g.stroke();

    const pts = cfg.style === 'capture' ? 4 : cfg.style === 'check' ? 6 : 5;
    g.lineWidth = 3.5;
    g.strokeStyle = cfg.color;
    for (let pass = 0; pass < (cfg.style === 'capture' ? 2 : 1); pass++) {
      g.beginPath();
      const rotOff = pass * (Math.PI / pts);
      for (let i = 0; i <= pts; i++) {
        const idx = (i * (pts === 5 ? 2 : 1)) % pts;
        const a = (idx / pts) * Math.PI * 2 - Math.PI / 2 + rotOff;
        const r = 90;
        const px = mid + Math.cos(a) * r;
        const py = mid + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.stroke();
    }

    g.lineWidth = 3;
    g.strokeStyle = '#ffffff';
    const ticks = cfg.style === 'check' ? 16 : 12;
    for (let i = 0; i < ticks; i++) {
      const a = (i / ticks) * Math.PI * 2;
      g.beginPath();
      g.moveTo(mid + Math.cos(a) * 93, mid + Math.sin(a) * 93);
      g.lineTo(mid + Math.cos(a) * 105, mid + Math.sin(a) * 105);
      g.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Light squares: pale woven straw / compacted battlefield sand.
 * Dark squares: scorched dark cedar wood planks.
 */
function makeTileTexture(light: boolean): THREE.Texture {
  if (typeof document === 'undefined') {
    return light ? fallbackTexture(216, 194, 152) : fallbackTexture(54, 34, 24);
  }
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d')!;

  if (light) {
    // Pale straw / warm tatami-sand gradient
    const grad = g.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, '#e3cfa9');
    grad.addColorStop(0.55, '#d5bc90');
    grad.addColorStop(1, '#c4a678');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);

    // Fine tatami-straw weave lines & subtle sand speckles
    g.fillStyle = 'rgba(130, 96, 52, 0.14)';
    for (let y = 0; y < s; y += 6) {
      g.fillRect(0, y, s, 2);
    }
    g.fillStyle = 'rgba(255, 245, 220, 0.18)';
    for (let x = 0; x < s; x += 16) {
      g.fillRect(x, 0, 2, s);
    }
    // Scattered fine sand flecks (deterministic)
    for (let i = 0; i < 42; i++) {
      const fx = (i * 37) % s;
      const fy = (i * 53 + 11) % s;
      g.fillStyle = i % 2 === 0 ? 'rgba(98, 70, 38, 0.16)' : 'rgba(255, 242, 214, 0.22)';
      g.fillRect(fx, fy, 3, 2);
    }

    // Worn bevel frame border
    g.strokeStyle = 'rgba(110, 76, 40, 0.32)';
    g.lineWidth = 4;
    g.strokeRect(3, 3, s - 6, s - 6);
  } else {
    // Scorched dark cedar wood planks
    const grad = g.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, '#442b1d');
    grad.addColorStop(0.55, '#331e14');
    grad.addColorStop(1, '#24140d');
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);

    // Wood grain streaks & charred ember seams
    g.strokeStyle = 'rgba(16, 8, 4, 0.45)';
    g.lineWidth = 2;
    for (let y = 10; y < s; y += 14) {
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(s * 0.35, y + ((y % 3) - 1) * 4, s * 0.65, y - ((y % 2) * 3), s, y);
      g.stroke();
    }
    // Subtle lighter amber wood highlight streaks
    g.fillStyle = 'rgba(168, 96, 52, 0.09)';
    for (let y = 4; y < s; y += 22) {
      g.fillRect(0, y, s, 4);
    }
    // Charred plank seam
    g.fillStyle = 'rgba(12, 6, 4, 0.52)';
    g.fillRect(0, s / 2 - 1, s, 2);

    g.strokeStyle = 'rgba(16, 9, 6, 0.6)';
    g.lineWidth = 4;
    g.strokeRect(3, 3, s - 6, s - 6);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeRopeTexture(): THREE.Texture {
  if (typeof document === 'undefined') return fallbackTexture(190, 155, 102);
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;

  g.fillStyle = '#b9935c';
  g.fillRect(0, 0, w, h);

  // Diagonal braided hemp rope twist pattern
  g.lineWidth = 10;
  for (let i = -h; i < w + h; i += 22) {
    g.strokeStyle = '#8b6636';
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + h, h);
    g.stroke();
    g.strokeStyle = '#d9ba82';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(i + 7, 0);
    g.lineTo(i + h + 7, h);
    g.stroke();
    g.lineWidth = 10;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 14);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeLabelStripTexture(labels: string[]): THREE.Texture {
  if (typeof document === 'undefined') return fallbackTexture(230, 190, 120);
  const w = 1024;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);

  g.font = '700 44px "Zen Dots", "M PLUS Rounded 1c", sans-serif';
  g.fillStyle = 'rgba(244, 206, 134, 0.88)';
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  const cellW = w / labels.length;
  labels.forEach((ch, idx) => {
    g.fillText(ch, cellW * (idx + 0.5), h / 2 + 2);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBoard(gradientMap: THREE.DataTexture): BoardController {
  const group = new THREE.Group();
  group.name = 'SamuraiDuelPlatform';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const pickTargets: THREE.Object3D[] = [];
  const shadowReceivers: THREE.Mesh[] = [];
  const shadowCasters: THREE.Mesh[] = [];

  // 1. 64 beveled tiles (top at y = 0): pale straw/sand & scorched dark wood
  const tileH = 0.18;
  const tileGeo = new THREE.BoxGeometry(SQUARE_SIZE * 0.985, tileH, SQUARE_SIZE * 0.985);
  geometries.push(tileGeo);

  const lightTex = makeTileTexture(true);
  const darkTex = makeTileTexture(false);
  textures.push(lightTex, darkTex);

  const lightMat = new THREE.MeshToonMaterial({
    color: 0xded6ca, // slightly damped so bloom never washes out pale straw tiles
    map: lightTex,
    gradientMap,
  });
  const darkMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: darkTex,
    gradientMap,
  });
  materials.push(lightMat, darkMat);

  const tilesGroup = new THREE.Group();
  tilesGroup.name = 'BoardSquares';
  const pos = new THREE.Vector3();

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const sq = coordsToSquare(file, rank);
      const mesh = new THREE.Mesh(tileGeo, isLightSquare(file, rank) ? lightMat : darkMat);
      squareToWorldVec(sq, pos);
      mesh.position.set(pos.x, -tileH / 2, pos.z);
      mesh.userData.square = sq;
      mesh.receiveShadow = true;
      tilesGroup.add(mesh);
      pickTargets.push(mesh);
      shadowReceivers.push(mesh);
    }
  }
  group.add(tilesGroup);

  // 2. Charred war-timber frame + braided hemp rope edges + corner stakes
  const timberMat = new THREE.MeshToonMaterial({ color: 0x2a1a12, gradientMap });
  const timberDarkMat = new THREE.MeshToonMaterial({ color: 0x1c110c, gradientMap });
  const brassMat = new THREE.MeshToonMaterial({
    color: 0xd9a248,
    emissive: 0x3b2208,
    emissiveIntensity: 0.25,
    gradientMap,
  });
  const ropeTex = makeRopeTexture();
  textures.push(ropeTex);
  const ropeMat = new THREE.MeshToonMaterial({
    color: 0xe6cfa2,
    map: ropeTex,
    gradientMap,
  });
  materials.push(timberMat, timberDarkMat, brassMat, ropeMat);

  const frameSize = BOARD_EXTENT + 1.15;
  const frameGeo = new THREE.BoxGeometry(frameSize, 0.28, frameSize);
  geometries.push(frameGeo);
  const frameMesh = new THREE.Mesh(frameGeo, timberMat);
  frameMesh.position.y = -0.16;
  frameMesh.receiveShadow = true;
  frameMesh.castShadow = true;
  group.add(frameMesh);
  shadowReceivers.push(frameMesh);
  shadowCasters.push(frameMesh);

  // Inner tarnished brass border trim framing the 8x8 duel squares
  const borderBarLong = new THREE.BoxGeometry(BOARD_EXTENT + 0.14, 0.035, 0.06);
  const borderBarSide = new THREE.BoxGeometry(0.06, 0.035, BOARD_EXTENT + 0.14);
  geometries.push(borderBarLong, borderBarSide);
  for (const s of [-1, 1]) {
    const bZ = new THREE.Mesh(borderBarLong, brassMat);
    bZ.position.set(0, -0.008, s * (BOARD_HALF + 0.035));
    group.add(bZ);
    const bX = new THREE.Mesh(borderBarSide, brassMat);
    bX.position.set(s * (BOARD_HALF + 0.035), -0.008, 0);
    group.add(bX);
  }

  // Thick braided hemp battle-ring ropes along all 4 frame edges!
  const ropeSpan = frameSize + 0.04;
  const ropeEdgeGeo = new THREE.CylinderGeometry(0.072, 0.072, ropeSpan, 10);
  const stakeGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.62, 8);
  const knotGeo = new THREE.TorusGeometry(0.125, 0.042, 8, 14);
  geometries.push(ropeEdgeGeo, stakeGeo, knotGeo);

  const ropeDist = frameSize * 0.5 - 0.04;
  for (const s of [-1, 1]) {
    const rZ = new THREE.Mesh(ropeEdgeGeo, ropeMat);
    rZ.rotation.z = Math.PI / 2;
    rZ.position.set(0, 0.015, s * ropeDist);
    rZ.castShadow = true;
    rZ.receiveShadow = true;
    group.add(rZ);
    shadowCasters.push(rZ);
    shadowReceivers.push(rZ);

    const rX = new THREE.Mesh(ropeEdgeGeo, ropeMat);
    rX.rotation.x = Math.PI / 2;
    rX.position.set(s * ropeDist, 0.015, 0);
    rX.castShadow = true;
    rX.receiveShadow = true;
    group.add(rX);
    shadowCasters.push(rX);
    shadowReceivers.push(rX);
  }

  // Corner wooden binding stakes (kui) with coiled rope lashings
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const stake = new THREE.Mesh(stakeGeo, timberDarkMat);
      stake.position.set(sx * ropeDist, -0.1, sz * ropeDist);
      stake.castShadow = true;
      group.add(stake);
      shadowCasters.push(stake);

      const knot = new THREE.Mesh(knotGeo, ropeMat);
      knot.rotation.x = Math.PI / 2;
      knot.position.set(sx * ropeDist, 0.02, sz * ropeDist);
      group.add(knot);
    }
  }

  // File (a-h) and rank (1-8) labels on all four borders
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const fileTex = makeLabelStripTexture(files);
  const fileRevTex = makeLabelStripTexture([...files].reverse());
  const rankAscTex = makeLabelStripTexture(ranks);
  const rankDescTex = makeLabelStripTexture([...ranks].reverse());
  textures.push(fileTex, fileRevTex, rankAscTex, rankDescTex);

  const labelGeo = new THREE.PlaneGeometry(BOARD_EXTENT, 0.34);
  geometries.push(labelGeo);
  const addLabelStrip = (tex: THREE.Texture, x: number, z: number, rotZ: number) => {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    materials.push(mat);
    const m = new THREE.Mesh(labelGeo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotZ;
    m.position.set(x, -0.012, z);
    group.add(m);
  };
  const labelDist = BOARD_HALF + 0.27;
  addLabelStrip(fileTex, 0, labelDist, 0);
  addLabelStrip(fileRevTex, 0, -labelDist, Math.PI);
  addLabelStrip(rankAscTex, -labelDist, 0, Math.PI / 2);
  addLabelStrip(rankDescTex, labelDist, 0, -Math.PI / 2);

  // 3. Raised war-camp timber & stone duel platform resting on the battlefield ground (y = -1.12)
  const stoneWallMat = new THREE.MeshToonMaterial({ color: 0x3a2e2b, gradientMap });
  const earthSlopeMat = new THREE.MeshToonMaterial({ color: 0x261a16, gradientMap });
  materials.push(stoneWallMat, earthSlopeMat);

  // Heavy wooden war-deck apron beneath the board (supports corner braziers & katana rack)
  const deckGeo = new THREE.BoxGeometry(10.8, 0.32, 10.8);
  const stoneBaseGeo = new THREE.CylinderGeometry(7.9, 8.8, 0.68, 4);
  const postSupportGeo = new THREE.BoxGeometry(0.42, 0.88, 0.42);
  geometries.push(deckGeo, stoneBaseGeo, postSupportGeo);

  const deckMesh = new THREE.Mesh(deckGeo, timberDarkMat);
  deckMesh.position.y = -0.44;
  deckMesh.receiveShadow = true;
  group.add(deckMesh);
  shadowReceivers.push(deckMesh);

  // Battered ishigaki stone embankment plinth underneath the timber deck
  const stoneBase = new THREE.Mesh(stoneBaseGeo, stoneWallMat);
  stoneBase.position.y = -0.84;
  stoneBase.rotation.y = Math.PI / 4;
  stoneBase.receiveShadow = true;
  group.add(stoneBase);
  shadowReceivers.push(stoneBase);

  // Heavy timber deck support beams along all 4 sides
  for (const s of [-1, 1]) {
    for (const offset of [-3.6, 0, 3.6]) {
      const pZ = new THREE.Mesh(postSupportGeo, timberMat);
      pZ.position.set(offset, -0.78, s * 5.2);
      group.add(pZ);

      const pX = new THREE.Mesh(postSupportGeo, timberMat);
      pX.position.set(s * 5.2, -0.78, offset);
      group.add(pX);
    }
  }

  // 4. Pulsing samurai war-sigil highlight pools per HighlightKind
  const highlightGroup = new THREE.Group();
  highlightGroup.name = 'RuneHighlights';
  group.add(highlightGroup);

  const highlightGeo = new THREE.PlaneGeometry(SQUARE_SIZE * 0.96, SQUARE_SIZE * 0.96);
  geometries.push(highlightGeo);

  interface KindPool {
    cfg: HighlightConfig;
    material: THREE.MeshBasicMaterial;
    meshes: THREE.Mesh[];
    activeCount: number;
  }

  const pools = new Map<HighlightKind, KindPool>();
  (Object.keys(HIGHLIGHT_CONFIG) as HighlightKind[]).forEach((kind) => {
    const cfg = HIGHLIGHT_CONFIG[kind];
    const tex = makeRuneTexture(cfg);
    textures.push(tex);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: cfg.baseOpacity,
      blending: kind === 'hover' ? THREE.NormalBlending : THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    materials.push(mat);
    pools.set(kind, { cfg, material: mat, meshes: [], activeCount: 0 });
  });

  function setHighlights(kind: HighlightKind, squares: Square[]): void {
    const pool = pools.get(kind);
    if (!pool) return;
    const uniq = Array.from(new Set(squares));
    while (pool.meshes.length < uniq.length) {
      const m = new THREE.Mesh(highlightGeo, pool.material);
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 3 + Math.round(pool.cfg.yOffset * 200);
      m.visible = false;
      highlightGroup.add(m);
      pool.meshes.push(m);
    }
    const p = new THREE.Vector3();
    for (let i = 0; i < pool.meshes.length; i++) {
      const m = pool.meshes[i];
      if (i < uniq.length) {
        squareToWorldVec(uniq[i], p);
        m.position.set(p.x, pool.cfg.yOffset, p.z);
        m.visible = true;
      } else {
        m.visible = false;
      }
    }
    pool.activeCount = uniq.length;
  }

  function clearHighlights(kind?: HighlightKind): void {
    if (kind) {
      setHighlights(kind, []);
      return;
    }
    for (const k of pools.keys()) setHighlights(k, []);
  }

  function update(t: number, reducedMotion: boolean): void {
    for (const pool of pools.values()) {
      if (pool.activeCount === 0) continue;
      const { cfg, material, meshes, activeCount } = pool;
      if (reducedMotion) {
        material.opacity = cfg.baseOpacity;
        for (let i = 0; i < activeCount; i++) {
          meshes[i].scale.setScalar(1);
        }
        continue;
      }
      const pulse = Math.sin(t * cfg.pulseSpeed);
      material.opacity = Math.max(0.15, Math.min(1, cfg.baseOpacity + pulse * cfg.pulseAmp));
      const scale =
        cfg.style === 'check'
          ? 1 + pulse * 0.06
          : cfg.style === 'selected' || cfg.style === 'capture'
            ? 1 + pulse * 0.035
            : 1;
      for (let i = 0; i < activeCount; i++) {
        meshes[i].scale.setScalar(scale);
        if (cfg.rotSpeed !== 0) {
          meshes[i].rotation.z = t * cfg.rotSpeed + i * 0.6;
        }
      }
    }
  }

  function setShadows(enabled: boolean): void {
    for (const m of shadowReceivers) m.receiveShadow = enabled;
    for (const m of shadowCasters) m.castShadow = enabled;
  }

  function dispose(): void {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  }

  return {
    group,
    pickTargets,
    setHighlights,
    clearHighlights,
    update,
    setShadows,
    dispose,
  };
}

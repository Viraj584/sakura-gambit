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
    color: '#d9b5ff',
    accent: '#ffd999',
    yOffset: 0.012,
    baseOpacity: 0.42,
    pulseSpeed: 1.6,
    pulseAmp: 0.08,
    rotSpeed: 0,
    style: 'lastMove',
  },
  hover: {
    color: '#ffffff',
    accent: '#ffdff0',
    yOffset: 0.016,
    baseOpacity: 0.52,
    pulseSpeed: 3.0,
    pulseAmp: 0.1,
    rotSpeed: 0,
    style: 'hover',
  },
  legal: {
    color: '#7ef2ff',
    accent: '#ffd9ef',
    yOffset: 0.02,
    baseOpacity: 0.82,
    pulseSpeed: 2.8,
    pulseAmp: 0.18,
    rotSpeed: 0.55,
    style: 'legal',
  },
  selected: {
    color: '#ffd66b',
    accent: '#ff96cf',
    yOffset: 0.025,
    baseOpacity: 0.94,
    pulseSpeed: 3.6,
    pulseAmp: 0.16,
    rotSpeed: 0.85,
    style: 'selected',
  },
  capture: {
    color: '#ff5277',
    accent: '#ffd06b',
    yOffset: 0.028,
    baseOpacity: 0.95,
    pulseSpeed: 4.5,
    pulseAmp: 0.18,
    rotSpeed: -1.1,
    style: 'capture',
  },
  check: {
    color: '#ff1f45',
    accent: '#ff8a9e',
    yOffset: 0.032,
    baseOpacity: 1.0,
    pulseSpeed: 6.2,
    pulseAmp: 0.25,
    rotSpeed: 1.35,
    style: 'check',
  },
};

function makeRuneTexture(cfg: HighlightConfig): THREE.CanvasTexture {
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
    // Soft translucent inner glow + golden corner L-brackets
    const rg = g.createRadialGradient(mid, mid, 10, mid, mid, 118);
    rg.addColorStop(0, 'rgba(225, 190, 255, 0.32)');
    rg.addColorStop(1, 'rgba(225, 190, 255, 0.04)');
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
    g.strokeStyle = 'rgba(255, 245, 252, 0.9)';
    g.strokeRect(18, 18, s - 36, s - 36);
    g.lineWidth = 2;
    g.strokeStyle = 'rgba(255, 200, 230, 0.65)';
    g.strokeRect(28, 28, s - 56, s - 56);
  } else if (cfg.style === 'legal') {
    // Delicate glowing magic rune dot + rotating inner sigil
    const rg = g.createRadialGradient(mid, mid, 0, mid, mid, 52);
    rg.addColorStop(0, '#ffffff');
    rg.addColorStop(0.35, cfg.color);
    rg.addColorStop(1, 'rgba(126, 242, 255, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(mid, mid, 52, 0, Math.PI * 2);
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

    // 4-point sakura diamond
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
    // Full arcane rune circle for selected, capture, check
    const rg = g.createRadialGradient(mid, mid, 24, mid, mid, 118);
    rg.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    rg.addColorStop(0.75, cfg.style === 'check' ? 'rgba(255, 30, 68, 0.35)' : 'rgba(255, 210, 120, 0.14)');
    rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.arc(mid, mid, 118, 0, Math.PI * 2);
    g.fill();

    // Outer & inner concentric rune rings
    g.lineWidth = cfg.style === 'check' ? 8 : 6;
    g.beginPath();
    g.arc(mid, mid, 108, 0, Math.PI * 2);
    g.stroke();

    g.lineWidth = 3.5;
    g.strokeStyle = cfg.accent;
    g.beginPath();
    g.arc(mid, mid, 90, 0, Math.PI * 2);
    g.stroke();

    // Inscribed star polygon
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

    // Rune tick marks around outer band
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

function makeTileTexture(light: boolean): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const g = c.getContext('2d')!;

  // Base subtle gradient
  const grad = g.createLinearGradient(0, 0, s, s);
  if (light) {
    grad.addColorStop(0, '#fdf2ec');
    grad.addColorStop(0.55, '#f6e1e4');
    grad.addColorStop(1, '#ecced8');
  } else {
    grad.addColorStop(0, '#4f3f75');
    grad.addColorStop(0.55, '#3d3060');
    grad.addColorStop(1, '#2f244d');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);

  // Subtle carved tile inner bevel border
  g.strokeStyle = light ? 'rgba(255, 255, 255, 0.55)' : 'rgba(145, 120, 225, 0.25)';
  g.lineWidth = 4;
  g.strokeRect(4, 4, s - 8, s - 8);

  // Faint sakura petal watermark on light squares or star diamond on dark
  g.save();
  g.translate(s / 2, s / 2);
  g.fillStyle = light ? 'rgba(244, 152, 189, 0.14)' : 'rgba(110, 220, 255, 0.08)';
  for (let i = 0; i < 5; i++) {
    g.rotate((Math.PI * 2) / 5);
    g.beginPath();
    g.ellipse(0, -14, 5, 11, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeLabelStripTexture(labels: string[]): THREE.CanvasTexture {
  const w = 1024;
  const h = 96;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);

  g.font = '700 44px "Zen Dots", "M PLUS Rounded 1c", sans-serif';
  g.fillStyle = 'rgba(246, 206, 154, 0.78)';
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
  group.name = 'SakuraChessBoard';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const pickTargets: THREE.Object3D[] = [];
  const shadowReceivers: THREE.Mesh[] = [];
  const shadowCasters: THREE.Mesh[] = [];

  // 1. 64 beveled square tiles (top at y = 0)
  const tileH = 0.18;
  const tileGeo = new THREE.BoxGeometry(SQUARE_SIZE * 0.985, tileH, SQUARE_SIZE * 0.985);
  geometries.push(tileGeo);

  const lightTex = makeTileTexture(true);
  const darkTex = makeTileTexture(false);
  textures.push(lightTex, darkTex);

  const lightMat = new THREE.MeshToonMaterial({
    color: 0xffffff,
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

  // 2. Lacquered shrine wood frame + gold trim around the 8x8 grid
  const frameMat = new THREE.MeshToonMaterial({ color: 0x261a36, gradientMap });
  const trimMat = new THREE.MeshToonMaterial({
    color: 0xeec06a,
    emissive: 0x5c3b18,
    emissiveIntensity: 0.35,
    gradientMap,
  });
  materials.push(frameMat, trimMat);

  const frameSize = BOARD_EXTENT + 0.95;
  const frameGeo = new THREE.BoxGeometry(frameSize, 0.24, frameSize);
  geometries.push(frameGeo);
  const frameMesh = new THREE.Mesh(frameGeo, frameMat);
  frameMesh.position.y = -0.14;
  frameMesh.receiveShadow = true;
  frameMesh.castShadow = true;
  group.add(frameMesh);
  shadowReceivers.push(frameMesh);
  shadowCasters.push(frameMesh);

  // Gold border inlays
  const borderBarLong = new THREE.BoxGeometry(BOARD_EXTENT + 0.16, 0.04, 0.08);
  const borderBarSide = new THREE.BoxGeometry(0.08, 0.04, BOARD_EXTENT + 0.16);
  geometries.push(borderBarLong, borderBarSide);
  for (const s of [-1, 1]) {
    const bZ = new THREE.Mesh(borderBarLong, trimMat);
    bZ.position.set(0, -0.01, s * (BOARD_HALF + 0.04));
    group.add(bZ);
    const bX = new THREE.Mesh(borderBarSide, trimMat);
    bX.position.set(s * (BOARD_HALF + 0.04), -0.01, 0);
    group.add(bX);
  }

  // Subtle file (a-h) and rank (1-8) labels on all four borders
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const fileTex = makeLabelStripTexture(files);
  const fileRevTex = makeLabelStripTexture([...files].reverse());
  const rankAscTex = makeLabelStripTexture(ranks);
  const rankDescTex = makeLabelStripTexture([...ranks].reverse());
  textures.push(fileTex, fileRevTex, rankAscTex, rankDescTex);

  const labelGeo = new THREE.PlaneGeometry(BOARD_EXTENT, 0.36);
  geometries.push(labelGeo);
  const addLabelStrip = (tex: THREE.CanvasTexture, x: number, z: number, rotZ: number) => {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    materials.push(mat);
    const m = new THREE.Mesh(labelGeo, mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = rotZ;
    m.position.set(x, -0.015, z);
    group.add(m);
  };
  const labelDist = BOARD_HALF + 0.27;
  addLabelStrip(fileTex, 0, labelDist, 0);
  addLabelStrip(fileRevTex, 0, -labelDist, Math.PI);
  addLabelStrip(rankAscTex, -labelDist, 0, Math.PI / 2);
  addLabelStrip(rankDescTex, labelDist, 0, -Math.PI / 2);

  // 3. Stepped carved stone dais rising out of the water
  const stoneMainMat = new THREE.MeshToonMaterial({ color: 0x3b3552, gradientMap });
  const stoneDarkMat = new THREE.MeshToonMaterial({ color: 0x28233b, gradientMap });
  const sakuraGlowMat = new THREE.MeshBasicMaterial({ color: 0xffa6d2 });
  materials.push(stoneMainMat, stoneDarkMat, sakuraGlowMat);

  const daisTopGeo = new THREE.CylinderGeometry(7.2, 7.6, 0.55, 8);
  const daisMidGeo = new THREE.CylinderGeometry(8.1, 8.6, 0.72, 8);
  const daisRimGeo = new THREE.CylinderGeometry(7.35, 7.35, 0.06, 8);
  geometries.push(daisTopGeo, daisMidGeo, daisRimGeo);

  const daisTop = new THREE.Mesh(daisTopGeo, stoneMainMat);
  daisTop.position.y = -0.53;
  daisTop.rotation.y = Math.PI / 8;
  daisTop.receiveShadow = true;
  group.add(daisTop);
  shadowReceivers.push(daisTop);

  const daisRim = new THREE.Mesh(daisRimGeo, sakuraGlowMat);
  daisRim.position.y = -0.27;
  daisRim.rotation.y = Math.PI / 8;
  group.add(daisRim);

  const daisMid = new THREE.Mesh(daisMidGeo, stoneDarkMat);
  daisMid.position.y = -1.16;
  daisMid.rotation.y = Math.PI / 8;
  group.add(daisMid);

  // 4 stone shrine corner lanterns on the dais corners
  const pillarGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.9, 6);
  const lanternCoreGeo = new THREE.BoxGeometry(0.28, 0.32, 0.28);
  const lanternCapGeo = new THREE.ConeGeometry(0.36, 0.24, 4);
  geometries.push(pillarGeo, lanternCoreGeo, lanternCapGeo);
  const cornerGlowMat = new THREE.MeshBasicMaterial({ color: 0xffcb82 });
  materials.push(cornerGlowMat);

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Group();
      post.position.set(sx * 4.88, -0.25, sz * 4.88);
      const pillar = new THREE.Mesh(pillarGeo, stoneMainMat);
      pillar.position.y = 0.45;
      pillar.castShadow = true;
      const core = new THREE.Mesh(lanternCoreGeo, cornerGlowMat);
      core.position.y = 1.04;
      const cap = new THREE.Mesh(lanternCapGeo, stoneDarkMat);
      cap.position.y = 1.32;
      cap.rotation.y = Math.PI / 4;
      cap.castShadow = true;
      post.add(pillar, core, cap);
      group.add(post);
      shadowCasters.push(pillar, cap);
    }
  }

  // 4. Glowing pulsing rune-circle highlight pools per HighlightKind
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
    // Deduplicate squares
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
      const scale = cfg.style === 'check'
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

import * as THREE from 'three';
import type {
  BoardScene,
  Color,
  CreateBoardScene,
  GameState,
  HighlightKind,
  Piece,
  PieceRig,
  SceneQuality,
  Square,
} from '../contracts';
import { createArena } from './arena';
import { createBoard } from './board';
import { createCameraRig } from './camera';
import { createFaceAtlas } from './faces';
import { createToonGradientMap, coordsToSquare, squareToWorldVec } from './palette';
import { createPieceFactory, type InternalPieceRig } from './pieces';
import { createPostPipeline } from './post';

interface ActiveMoveAnim {
  rig: InternalPieceRig;
  fromPos: THREE.Vector3;
  toPos: THREE.Vector3;
  arc: number;
  duration: number;
  elapsed: number;
  resolve: () => void;
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export const createBoardScene: CreateBoardScene = (initialQuality: SceneQuality): BoardScene => {
  let quality: SceneQuality = { ...initialQuality };
  let timeScale = 1.0;
  let elapsed = 0;
  let lastFrameMs = 0;
  let disposed = false;
  let mountedContainer: HTMLElement | null = null;
  let resizeObs: ResizeObserver | null = null;
  let rafId = 0;

  // 1. Renderer
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = quality.tier === 'high';
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.tier === 'high' ? 2 : 1.5));
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.touchAction = 'none';

  // 2. Scene & Twilight Anime Lighting
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x1a1330, 0.0115);

  const hemiLight = new THREE.HemisphereLight(0xffdced, 0x2f2054, 1.38);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1e4, 2.25);
  keyLight.position.set(7.5, 13.5, 8.0);
  keyLight.castShadow = quality.tier === 'high';
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 32;
  keyLight.shadow.camera.left = -6.8;
  keyLight.shadow.camera.right = 6.8;
  keyLight.shadow.camera.top = 6.8;
  keyLight.shadow.camera.bottom = -6.8;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  // Soft anime rim directional light from behind the board
  const rimLight = new THREE.DirectionalLight(0x88d6ff, 1.05);
  rimLight.position.set(-6.5, 7.5, -10.5);
  scene.add(rimLight);

  // Warm shrine lantern ambient fill light (active on high tier)
  const accentLight = new THREE.PointLight(0xff9ecd, quality.tier === 'high' ? 1.6 : 0, 22, 1.6);
  accentLight.position.set(0, 3.6, -5.2);
  scene.add(accentLight);

  // 3. Camera, Post, Shared Assets, Arena, Board, Rigs, FX Layer
  const cameraRig = createCameraRig(quality.reducedMotion);
  const camera = cameraRig.camera;

  const post = createPostPipeline(renderer, scene, camera, quality);
  const gradientMap = createToonGradientMap();
  const faceAtlas = createFaceAtlas();
  const pieceFactory = createPieceFactory(gradientMap, faceAtlas);

  const arena = createArena(quality);
  scene.add(arena.group);

  const board = createBoard(gradientMap);
  board.setShadows(quality.tier === 'high');
  scene.add(board.group);

  const rigsGroup = new THREE.Group();
  rigsGroup.name = 'ChessPieces';
  scene.add(rigsGroup);

  const fxLayer = new THREE.Group();
  fxLayer.name = 'FxLayer';
  scene.add(fxLayer);

  const rigs = new Map<Square, InternalPieceRig>();
  const moveAnims: ActiveMoveAnim[] = [];

  // Callbacks
  const clickListeners = new Set<(sq: Square) => void>();
  const hoverListeners = new Set<(sq: Square | null) => void>();
  const frameListeners = new Set<(dt: number, t: number) => void>();

  // Raycasting state
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let lastHovered: Square | null = null;
  let pointerDownX = 0;
  let pointerDownY = 0;
  let hasPointerDown = false;

  // ───────────────────────── Helpers ─────────────────────────

  function squareToWorld(sq: Square): THREE.Vector3 {
    return squareToWorldVec(sq, new THREE.Vector3());
  }

  function cancelMoveAnimsFor(rig: InternalPieceRig): void {
    for (let i = moveAnims.length - 1; i >= 0; i--) {
      if (moveAnims[i].rig === rig) {
        const anim = moveAnims.splice(i, 1)[0];
        rig.animGroup.scale.set(1, 1, 1);
        anim.resolve();
      }
    }
  }

  function createRig(piece: Piece, sq: Square): PieceRig {
    // Replace any existing rig on `sq`
    if (rigs.has(sq)) {
      removeRig(sq);
    }
    const rig = pieceFactory.create(piece, sq, quality.tier === 'high');
    rig.root.position.copy(squareToWorld(sq));
    rigsGroup.add(rig.root);
    rigs.set(sq, rig);
    return rig;
  }

  function removeRig(sq: Square): void {
    const existing = rigs.get(sq);
    if (!existing) return;
    rigs.delete(sq);
    cancelMoveAnimsFor(existing);
    existing.dispose();
  }

  function getRig(sq: Square): PieceRig | undefined {
    return rigs.get(sq);
  }

  function moveRigInstant(from: Square, to: Square): void {
    const rig = rigs.get(from);
    if (!rig) return;
    cancelMoveAnimsFor(rig);
    if (from !== to) {
      if (rigs.has(to)) removeRig(to);
      rigs.delete(from);
      rigs.set(to, rig);
      rig.square = to;
    }
    rig.root.position.copy(squareToWorld(to));
    rig.animGroup.scale.set(1, 1, 1);
  }

  function animateRigTo(
    from: Square,
    to: Square,
    opts?: { duration?: number; arc?: number },
  ): Promise<void> {
    const rig = rigs.get(from);
    if (!rig) return Promise.resolve();
    cancelMoveAnimsFor(rig);

    const fromPos = rig.root.position.clone();
    const toPos = squareToWorld(to);

    if (from !== to) {
      if (rigs.has(to)) removeRig(to);
      rigs.delete(from);
      rigs.set(to, rig);
      rig.square = to;
    }

    const baseDuration = opts?.duration ?? 0.42;
    const duration = quality.reducedMotion ? Math.min(0.18, baseDuration * 0.45) : Math.max(0.05, baseDuration);
    const arc = (opts?.arc ?? 0.45) * (quality.reducedMotion ? 0.25 : 1.0);

    if (duration <= 0.01) {
      rig.root.position.copy(toPos);
      rig.animGroup.scale.set(1, 1, 1);
      return Promise.resolve();
    }

    return new Promise<void>((resolve) => {
      moveAnims.push({
        rig,
        fromPos,
        toPos,
        arc,
        duration,
        elapsed: 0,
        resolve,
      });
    });
  }

  function syncToState(state: GameState): void {
    // Cancel all in-flight move animations and dispose old rigs
    while (moveAnims.length > 0) {
      const a = moveAnims.pop()!;
      a.resolve();
    }
    for (const rig of rigs.values()) {
      rig.dispose();
    }
    rigs.clear();

    // board[rankIndex 0..7 from rank 8 down][file 0..7 from a]
    for (let rankIdx = 0; rankIdx < 8; rankIdx++) {
      const rank = 7 - rankIdx;
      const row = state.board[rankIdx];
      if (!row) continue;
      for (let file = 0; file < 8; file++) {
        const piece = row[file];
        if (!piece) continue;
        const sq = coordsToSquare(file, rank);
        createRig(piece, sq);
      }
    }
  }

  // ───────────────────────── Raycasting ─────────────────────────

  function resolveSquareAtClient(clientX: number, clientY: number): Square | null {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    // 1. Check piece rigs first (forgiving tall character hitboxes map to rig.square)
    const pieceHits = raycaster.intersectObjects(rigsGroup.children, true);
    for (const hit of pieceHits) {
      if (hit.object.userData.isOutline) continue;
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        const rig = cur.userData.rig as InternalPieceRig | undefined;
        if (rig) return rig.square;
        cur = cur.parent;
      }
    }

    // 2. Fall back to the 64 board squares
    const boardHits = raycaster.intersectObjects(board.pickTargets, false);
    if (boardHits.length > 0) {
      const sq = boardHits[0].object.userData.square as Square | undefined;
      if (sq) return sq;
    }

    return null;
  }

  function handlePointerDown(e: PointerEvent): void {
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
    hasPointerDown = true;
  }

  function handlePointerMove(e: PointerEvent): void {
    const sq = resolveSquareAtClient(e.clientX, e.clientY);
    if (sq !== lastHovered) {
      lastHovered = sq;
      renderer.domElement.style.cursor = sq ? 'pointer' : 'default';
      for (const cb of hoverListeners) cb(sq);
    }
  }

  function handlePointerLeave(): void {
    if (lastHovered !== null) {
      lastHovered = null;
      renderer.domElement.style.cursor = 'default';
      for (const cb of hoverListeners) cb(null);
    }
  }

  function handleClick(e: MouseEvent): void {
    if (hasPointerDown) {
      const dx = e.clientX - pointerDownX;
      const dy = e.clientY - pointerDownY;
      hasPointerDown = false;
      if (dx * dx + dy * dy > 64) return; // ignore drag gestures
    }
    const sq = resolveSquareAtClient(e.clientX, e.clientY);
    if (sq) {
      for (const cb of clickListeners) cb(sq);
    }
  }

  // ───────────────────────── Resize & Loop ─────────────────────────

  function updateSize(): void {
    if (!mountedContainer || disposed) return;
    const w = Math.max(1, mountedContainer.clientWidth || window.innerWidth);
    const h = Math.max(1, mountedContainer.clientHeight || window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.tier === 'high' ? 2 : 1.5));
    renderer.setSize(w, h, false);
    cameraRig.setAspect(w, h);
    post.resize(w, h);
  }

  function tick(nowMs: number): void {
    if (disposed) return;
    rafId = requestAnimationFrame(tick);

    const rawDt = lastFrameMs > 0 ? Math.min(0.1, (nowMs - lastFrameMs) / 1000) : 1 / 60;
    lastFrameMs = nowMs;
    const dt = rawDt * timeScale;
    elapsed += dt;

    // Update active piece move animations (arc jump + squash/stretch landing)
    const sqAmp = quality.reducedMotion ? 0.25 : 1.0;
    for (let i = moveAnims.length - 1; i >= 0; i--) {
      const a = moveAnims[i];
      a.elapsed += dt;
      const p = Math.min(1, a.elapsed / a.duration);

      if (p < 0.12) {
        // Anticipation crouch before takeoff
        const k = p / 0.12;
        const sy = 1 - 0.14 * Math.sin(k * Math.PI) * sqAmp;
        const sxz = 1 / Math.sqrt(sy);
        a.rig.animGroup.scale.set(sxz, sy, sxz);
        a.rig.root.position.copy(a.fromPos);
      } else if (p < 0.84) {
        // Parabolic arc jump
        const u = (p - 0.12) / 0.72;
        const hEase = easeInOutCubic(u);
        a.rig.root.position.lerpVectors(a.fromPos, a.toPos, hEase);
        a.rig.root.position.y += 4 * u * (1 - u) * a.arc;
        // Mid-air vertical stretch near takeoff/landing slope
        const stretch = 1 + Math.sin(u * Math.PI) * 0.12 * sqAmp;
        const sxz = 1 / Math.sqrt(stretch);
        a.rig.animGroup.scale.set(sxz, stretch, sxz);
      } else {
        // Landing squash + spring rebound
        const u = (p - 0.84) / 0.16;
        a.rig.root.position.copy(a.toPos);
        const sq = Math.sin(u * Math.PI) * 0.24 * sqAmp;
        const sy = 1 - sq;
        const sxz = 1 / Math.sqrt(Math.max(0.5, sy));
        a.rig.animGroup.scale.set(sxz, sy, sxz);
      }

      if (p >= 1) {
        a.rig.root.position.copy(a.toPos);
        a.rig.animGroup.scale.set(1, 1, 1);
        moveAnims.splice(i, 1);
        a.resolve();
      }
    }

    // Update world, highlights, rigs, camera
    arena.update(dt, elapsed, quality);
    board.update(elapsed, quality.reducedMotion);
    for (const rig of rigs.values()) {
      rig.update(dt, elapsed, quality.reducedMotion);
    }
    cameraRig.update(dt, elapsed);

    // Notify FX / external frame callbacks before render
    for (const fn of frameListeners) {
      fn(dt, elapsed);
    }

    post.render();
  }

  function mount(container: HTMLElement): void {
    if (disposed) return;
    mountedContainer = container;
    container.replaceChildren(renderer.domElement);

    updateSize();
    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(updateSize);
      resizeObs.observe(container);
    }
    window.addEventListener('resize', updateSize);

    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointermove', handlePointerMove);
    dom.addEventListener('pointerleave', handlePointerLeave);
    dom.addEventListener('click', handleClick);

    if (!rafId) {
      lastFrameMs = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function setQuality(next: SceneQuality): void {
    quality = { ...next };
    const high = quality.tier === 'high';
    renderer.shadowMap.enabled = high;
    keyLight.castShadow = high;
    accentLight.intensity = high ? 1.6 : 0;
    board.setShadows(high);
    for (const rig of rigs.values()) rig.setShadows(high);
    arena.setQuality(quality);
    cameraRig.setReducedMotion(quality.reducedMotion);
    post.setQuality(quality);
    if (mountedContainer) updateSize();
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    resizeObs?.disconnect();
    resizeObs = null;
    window.removeEventListener('resize', updateSize);

    const dom = renderer.domElement;
    dom.removeEventListener('pointerdown', handlePointerDown);
    dom.removeEventListener('pointermove', handlePointerMove);
    dom.removeEventListener('pointerleave', handlePointerLeave);
    dom.removeEventListener('click', handleClick);
    dom.remove();

    while (moveAnims.length > 0) {
      moveAnims.pop()!.resolve();
    }
    for (const rig of rigs.values()) rig.dispose();
    rigs.clear();

    clickListeners.clear();
    hoverListeners.clear();
    frameListeners.clear();

    cameraRig.dispose();
    post.dispose();
    board.dispose();
    arena.dispose();
    pieceFactory.dispose();
    faceAtlas.dispose();
    gradientMap.dispose();
    renderer.dispose();
  }

  return {
    renderer,
    scene,
    camera,
    fxLayer,
    mount,
    syncToState,
    squareToWorld,
    getRig,
    createRig,
    removeRig,
    moveRigInstant,
    animateRigTo,
    setHighlights: (kind: HighlightKind, squares: Square[]) => board.setHighlights(kind, squares),
    clearHighlights: (kind?: HighlightKind) => board.clearHighlights(kind),
    onSquareClick(cb: (sq: Square) => void) {
      clickListeners.add(cb);
      return () => {
        clickListeners.delete(cb);
      };
    },
    onSquareHover(cb: (sq: Square | null) => void) {
      hoverListeners.add(cb);
      return () => {
        hoverListeners.delete(cb);
      };
    },
    addFrameCallback(fn: (dt: number, t: number) => void) {
      frameListeners.add(fn);
      return () => {
        frameListeners.delete(fn);
      };
    },
    camera_focus: (target, opts) => cameraRig.focus(target, opts),
    camera_reset: (opts) => cameraRig.reset(opts),
    camera_shake: (intensity, duration) => cameraRig.shake(intensity, duration),
    setPerspective: (side: Color, animate = true) => cameraRig.setPerspective(side, animate),
    setTimeScale(scale: number) {
      timeScale = Math.max(0, Number.isFinite(scale) ? scale : 1);
    },
    setPost: (params) => post.setPost(params),
    setQuality,
    dispose,
  };
};

/**
 * Drives the real Director (playMove / skip / end reconciliation) with a fake BoardScene
 * and spy collaborators, per Codex's T9 re-review.
 */
import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Director } from '../../src/fx/director';
import { FxClock } from '../../src/fx/clock';
import { createGameEngine } from '../../src/game';
import type { BoardScene, GameState, Piece, PiecePose, PieceRig, Square } from '../../src/contracts';

const toWorld = (sq: Square) => new THREE.Vector3('abcdefgh'.indexOf(sq[0]) - 3.5, 0, 4.5 - Number(sq[1]));

type FakeRig = PieceRig & { poses: PiecePose[] };
function rig(p: Piece, sq: Square): FakeRig {
  const root = new THREE.Group();
  root.position.copy(toWorld(sq));
  const poses: PiecePose[] = [];
  return {
    root, type: p.type, color: p.color, square: sq, poses, weaponTip: null,
    setPose: (x) => { poses.push(x); return Promise.resolve(); },
    faceTowards: (t) => { root.rotation.y = Math.atan2(t.x - root.position.x, t.z - root.position.z); },
    setAura: () => {}, setDissolve: () => {}, dispose: () => {},
  };
}

function harness(fen: string) {
  const engine = createGameEngine(fen);
  const rigs = new Map<Square, FakeRig>();
  const frameFns = new Set<(dt: number, t: number) => void>();
  let syncs = 0;
  const sync = (st: GameState) => {
    syncs++;
    rigs.clear();
    st.board.forEach((row, r) => row.forEach((p, f) => { if (p) { const sq = `${'abcdefgh'[f]}${8 - r}`; rigs.set(sq, rig(p, sq)); } }));
  };
  const effects: string[] = [];
  const fx = (name: string) => (..._: unknown[]) => { effects.push(name); return Promise.resolve(); };
  const scene = {
    renderer: {} as any, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(45), fxLayer: new THREE.Group(),
    mount() {}, syncToState: sync, squareToWorld: toWorld,
    getRig: (sq: Square) => rigs.get(sq),
    createRig: (p: Piece, sq: Square) => { const r = rig(p, sq); rigs.set(sq, r); return r; },
    removeRig: (sq: Square) => void rigs.delete(sq),
    moveRigInstant: (a: Square, b: Square) => { const r = rigs.get(a)!; rigs.delete(a); r.root.position.copy(toWorld(b)); rigs.set(b, r); },
    animateRigTo: async (a: Square, b: Square) => { const r = rigs.get(a); if (!r) return; rigs.delete(a); r.root.position.copy(toWorld(b)); rigs.set(b, r); },
    setHighlights() {}, clearHighlights() {},
    onSquareClick: () => () => {}, onSquareHover: () => () => {},
    addFrameCallback: (fn: (dt: number, t: number) => void) => { frameFns.add(fn); return () => frameFns.delete(fn); },
    camera_focus: async () => {}, camera_reset: async () => {}, camera_shake: fx('camera_shake'),
    setPerspective: async () => {}, setTimeScale() {}, setPost() {}, setQuality() {}, dispose() {},
  } as unknown as BoardScene;
  const ui: any = new Proxy({ root: {}, muted: false, reduced: false, clear() {} }, {
    get: (t, k: string) => (k in t ? (t as any)[k] : (..._: unknown[]) => {
      if (t.muted) return Promise.resolve();
      effects.push('ui.' + k);
      return k === 'banner' ? new Promise(() => {}) : Promise.resolve(); // banner never ends unless muted
    }),
  });
  const particles: any = { emit: () => effects.push('particles'), update() {}, clear() {}, setDensity() {}, setViewportHeight() {}, dispose() {} };
  const shapes: any = new Proxy({}, { get: (_, k: string) => (..._a: unknown[]) => {
    effects.push('shapes.' + k);
    return k === 'stakeRing' || k === 'pillar' ? { fade: async () => {}, grow: Promise.resolve() } : Promise.resolve();
  } });
  const sfx: any = { play: (n: string) => effects.push('sfx.' + n), setEnabled() {}, dispose() {} };
  const clock = new FxClock();
  const director = new Director(scene, { clientHeight: 600 } as any, { ui, particles, shapes, sfx, clock });
  sync(engine.getState());
  syncs = 0;
  let t = 0;
  const frames = async (ms: number) => {
    for (let i = 0; i < ms / 16; i++) {
      t += 16;
      clock.update(t);
      for (const f of frameFns) f(0.016, t / 1000);
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  return { engine, rigs, director, effects, frames, clock, syncs: () => syncs };
}

const within = <T,>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(what + ' did not resolve')), ms))]);

describe('Director skip integration', () => {
  it('skip during the face-off of a capture that mates: no further impacts or banner, rebuilt tableau', async () => {
    const h = harness('r5k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
    const events = h.engine.move('a1', 'a8')!;
    expect(events.map((e) => e.kind)).toEqual(['move', 'capture', 'checkmate']);
    const run = h.director.playMove(events);
    await h.frames(150); // inside the 0.4s face-off
    h.director.skip();
    const mark = h.effects.length;
    await within(run, 1500, 'playMove');
    const after = h.effects.slice(mark);
    expect(after.filter((e) => /impactFrame|ui\.banner|shapes\.slash|sfx\.(clash|impact|mate|kiai)|camera_shake/.test(e))).toEqual([]);
    expect(h.syncs()).toBeGreaterThan(0); // director reconciliation rebuilt the board
    expect(h.rigs.get('g8')!.poses.at(-1)).toBe('death');
    expect(h.rigs.get('f7')!.poses.at(-1)).toBe('cower');
    expect(h.rigs.get('a8')!.color).toBe('w');
    expect(h.rigs.get('a8')!.poses.at(-1)).toBe('victory');
  });

  it("skip during the defender's first swing (Qxa8#): no counter-swing battle cry, clash or blade lock", async () => {
    const h = harness('r5k1/5ppp/8/8/8/8/8/Q5K1 w - - 0 1');
    const run = h.director.playMove(h.engine.move('a1', 'a8')!);
    for (let i = 0; i < 400 && !h.effects.includes('sfx.kiai'); i++) await h.frames(16);
    expect(h.effects).toContain('sfx.kiai'); // the defender has begun its swing
    h.director.skip();
    const mark = h.effects.length;
    await within(run, 1500, 'playMove');
    expect(h.effects.slice(mark).filter((e) => /sfx\.(kiai|clash|slash|impact|mate)|impactFrame|ui\.banner|shapes\.slash|camera_shake|particles/.test(e))).toEqual([]);
    expect(h.rigs.get('g8')!.poses.at(-1)).toBe('death');
    expect(h.rigs.get('a8')!.type).toBe('q');
  });

  it('skip on the first en passant ghost (axb6#): silent completion, pawn on b6, b5 empty, king dead', async () => {
    const h = harness('k7/2K5/8/Pp6/8/8/8/R7 w - b6 0 2');
    const events = h.engine.move('a5', 'b6')!;
    expect(events.map((e) => e.kind)).toEqual(['move', 'enPassant', 'checkmate']);
    const run = h.director.playMove(events);
    for (let i = 0; i < 100 && !h.effects.includes('shapes.ghost'); i++) await h.frames(16);
    expect(h.effects).toContain('shapes.ghost');
    h.director.skip();
    const mark = h.effects.length;
    await within(run, 1500, 'playMove');
    expect(h.effects.slice(mark)).toEqual([]);
    expect(h.rigs.get('b6')?.type).toBe('p');
    expect(h.rigs.get('b6')?.color).toBe('w');
    expect(h.rigs.has('b5')).toBe(false);
    expect(h.rigs.get('a8')!.poses.at(-1)).toBe('death');
  });

  it('skip during the checkmate strike wind-up stops impact effects', async () => {
    const h = harness('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
    const run = h.director.playMove(h.engine.move('a1', 'a8')!);
    // advance until the mate strike begins (draw-sword), then skip immediately
    for (let i = 0; i < 400 && !h.effects.includes('sfx.draw-sword'); i++) await h.frames(16);
    expect(h.effects).toContain('sfx.draw-sword');
    h.director.skip();
    const mark = h.effects.length;
    await within(run, 1500, 'playMove');
    expect(h.effects.slice(mark).filter((e) => /impactFrame|ui\.banner|shapes\.(slash|shockwave)|sfx\.mate|camera_shake/.test(e))).toEqual([]);
    expect(h.rigs.get('g8')!.poses.at(-1)).toBe('death');
  });

  it('sideways rook move that gives check: both rigs end at their pre-cinematic facing', async () => {
    const h = harness('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
    const rookYaw = h.rigs.get('a1')!.root.rotation.y;
    const kingYaw = h.rigs.get('e8')!.root.rotation.y;
    const events = h.engine.move('a1', 'a8')!;
    expect(events.map((e) => e.kind)).toContain('check');
    const run = h.director.playMove(events);
    for (let i = 0; i < 600; i++) {
      await h.frames(16);
      if (await Promise.race([run.then(() => true), Promise.resolve(false)])) break;
    }
    await within(run, 1500, 'playMove');
    expect(h.rigs.get('a8')!.root.rotation.y).toBeCloseTo(rookYaw, 5);
    expect(h.rigs.get('e8')!.root.rotation.y).toBeCloseTo(kingYaw, 5);
  });
});

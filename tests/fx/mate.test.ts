import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Chess } from 'chess.js';
import { FxClock } from '../../src/fx/clock';
import {
  Duels, applyMateTableau, boardFrame, findCheckers, netSquares, pickChecker, retreatTarget, type FxKit,
} from '../../src/fx/duel';
import { createGameEngine } from '../../src/game';
import type { GameEvent, PiecePose, PieceRig, Square } from '../../src/contracts';

const after = (fen: string, from: string, to: string) => {
  const c = new Chess(fen);
  c.move({ from, to });
  return c.fen();
};
// 1 world unit per square, a1 at (-3.5, 0, 3.5)
const toWorld = (sq: Square) => new THREE.Vector3('abcdefgh'.indexOf(sq[0]) - 3.5, 0, 4.5 - Number(sq[1]));
const frame = boardFrame({ squareToWorld: toWorld });

describe('checkmate staging (Codex T9 positions)', () => {
  it('discovered mate: the uncovered rook, not the moved bishop, is the mater', () => {
    const fen = after('k7/2K5/8/8/8/8/B7/R7 w - - 0 1', 'a2', 'b3');
    expect(new Chess(fen).isCheckmate()).toBe(true);
    const checkers = findCheckers(fen, 'a8', 'w');
    expect(checkers).toEqual(['a1']);
    expect(pickChecker(checkers, 'b3')).toBe('a1');
  });

  it('prefers the moved piece when it does give check', () => {
    expect(pickChecker(['e3', 'a5'], 'e3')).toBe('e3');
  });

  it('central mate is flagged interior so an obstruction is staged; net includes the sealing rook', () => {
    const fen = after('8/8/8/R7/4k3/1Q6/4K3/8 w - - 0 1', 'b3', 'e3');
    expect(new Chess(fen).isCheckmate()).toBe(true);
    const mater = pickChecker(findCheckers(fen, 'e4', 'w'), 'e3')!;
    expect(mater).toBe('e3');
    const { interior, target } = retreatTarget(toWorld('e4'), toWorld(mater), frame);
    expect(interior).toBe(true);
    expect(Math.abs(target.x)).toBeLessThan(frame.half);
    expect(netSquares(fen, 'e4', 'w')).toContain('a5');
  });

  it('back-rank mate is not interior: the king backs into the edge', () => {
    const fen = after('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1', 'a8');
    const { interior, target } = retreatTarget(toWorld('g8'), toWorld('a8'), frame);
    expect(new Chess(fen).isCheckmate()).toBe(true);
    expect(interior).toBe(false);
    expect(Math.abs(target.x)).toBeLessThanOrEqual(frame.half - frame.square * 0.25 + 1e-9);
  });
});

// ───────────── fakes for driving Duels without WebGL / DOM ─────────────

function fakeRig(type: PieceRig['type'], color: PieceRig['color'], square: Square): PieceRig & { poses: PiecePose[] } {
  const root = new THREE.Group();
  root.position.copy(toWorld(square));
  const poses: PiecePose[] = [];
  return {
    root, type, color, square, poses, weaponTip: null,
    setPose: (p) => { poses.push(p); return Promise.resolve(); },
    faceTowards: (t) => { root.rotation.y = Math.atan2(t.x - root.position.x, t.z - root.position.z); },
    setAura: () => {}, setDissolve: () => {}, dispose: () => {},
  };
}

function setup(fen: string) {
  const engine = createGameEngine(fen);
  const rigs = new Map<Square, ReturnType<typeof fakeRig>>();
  const sync = () => {
    rigs.clear();
    engine.getState().board.forEach((row, r) => row.forEach((p, f) => {
      if (p) { const sq = `${'abcdefgh'[f]}${8 - r}`; rigs.set(sq, fakeRig(p.type, p.color, sq)); }
    }));
  };
  sync();
  const never = () => new Promise<void>(() => {});
  const calls: string[] = [];
  const stakeFade = vi.fn(async () => {});
  const clock = new FxClock();
  const scene: any = {
    getRig: (sq: Square) => rigs.get(sq),
    squareToWorld: toWorld,
    removeRig: (sq: Square) => rigs.delete(sq),
    moveRigInstant: (a: Square, b: Square) => { const r = rigs.get(a)!; rigs.delete(a); r.square = b; r.root.position.copy(toWorld(b)); rigs.set(b, r); },
    animateRigTo: async () => {}, camera_focus: async () => {}, camera_reset: async () => {}, camera_shake: () => {},
    setPost: () => {}, setTimeScale: () => {},
  };
  const ui: any = new Proxy({}, { get: (_, k: string) => (...a: unknown[]) => { calls.push(k); return k === 'banner' || k === 'shout' ? never() : Promise.resolve(); } });
  const shapes: any = {
    slash: async () => {}, shockwave: async () => {}, ghost: async () => {}, arrow: async () => {}, seal: async () => {},
    stakeRing: () => { calls.push('stakeRing'); return { fade: stakeFade }; },
  };
  const kit: FxKit = {
    scene, clock, sfx: { play: () => {} } as any, particles: { emit: () => {} } as any, shapes, ui,
    reduced: () => false, dur: (s) => s, setSlowMo: (x) => (clock.timeScale = x), screen: () => ({ x: 0.5, y: 0.5 }),
  };
  return { engine, rigs, clock, calls, stakeFade, duels: new Duels(kit) };
}

async function frames(clock: FxClock, ms: number, from = { t: 0 }) {
  for (let i = 0; i < ms / 16; i++) {
    from.t += 16;
    clock.update(from.t);
    await new Promise((r) => setTimeout(r, 0));
  }
}

describe('skip behaviour', () => {
  it('skipping an interior mate stops before the banner and removes the stake ring', async () => {
    const { engine, rigs, clock, calls, stakeFade, duels } = setup('8/8/8/R7/4k3/1Q6/4K3/8 w - - 0 1');
    const ev = engine.move('b3', 'e3')!;
    // the move phase has already landed the queen when the mate cinematic starts
    const q = rigs.get('b3')!; rigs.delete('b3'); q.root.position.copy(toWorld('e3')); rigs.set('e3', q);
    const mate = ev.find((e): e is Extract<GameEvent, { kind: 'checkmate' }> => e.kind === 'checkmate')!;
    const t = { t: 0 };
    const run = duels.checkmate(mate);
    await frames(clock, 1500, t); // past the retreat: stakes are up
    expect(calls).toContain('stakeRing');
    clock.skip();
    await Promise.race([run, new Promise((_, rej) => setTimeout(() => rej(new Error('checkmate hung after skip')), 1000))]);
    expect(calls).not.toContain('banner');
    expect(stakeFade).toHaveBeenCalled();
  });

  it('skip mid-capture resolves promptly (the director rebuilds; see director.test.ts) and the shared tableau poses every piece', async () => {
    const { engine, rigs, clock, duels } = setup('6k1/5ppp/8/8/8/8/8/r5K1 w - - 0 1');
    engine.reset('r5k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1');
    const ev = engine.move('a1', 'a8')!; // Rxa8#: a capture that mates
    const st = ev[ev.length - 1].state;
    expect(st.status).toBe('checkmate');
    // rigs for the pre-move position
    rigs.clear();
    ['a8', 'g8', 'f7', 'g7', 'h7'].forEach((s, i) => rigs.set(s, fakeRig(i === 1 ? 'k' : i === 0 ? 'r' : 'p', 'b', s)));
    rigs.set('a1', fakeRig('r', 'w', 'a1'));
    rigs.set('g1', fakeRig('k', 'w', 'g1'));
    const move = ev[0].kind === 'move' ? ev[0].move : null!;
    const t = { t: 0 };
    const run = duels.capture(move);
    await frames(clock, 300, t);
    clock.skip();
    await Promise.race([run, new Promise((_, rej) => setTimeout(() => rej(new Error('capture hung after skip')), 1000))]);
    clock.resetSkip();
    // Duels stops at the skip and leaves reconciliation to the director; emulate the rebuild.
    rigs.clear();
    st.board.forEach((row, r) => row.forEach((p, f) => { if (p) { const sq = `${'abcdefgh'[f]}${8 - r}`; rigs.set(sq, fakeRig(p.type, p.color, sq)); } }));
    applyMateTableau({ getRig: (s) => rigs.get(s) }, st, 'g8');
    expect(rigs.get('g8')!.poses.at(-1)).toBe('death');
    expect(rigs.get('f7')!.poses.at(-1)).toBe('cower');
    expect(rigs.get('a8')!.poses.at(-1)).toBe('victory');
  });
});

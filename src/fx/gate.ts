/**
 * Skip gates. While `skipping()` is true, every presentation side effect (sound, particles,
 * 3D effect meshes, camera moves/shakes, rig travel) becomes a silent no-op that resolves
 * immediately. Cinematic code can then unwind naturally after a skip without each call site
 * re-checking, and the director's end-of-move reconciliation applies the final state.
 */
import type { BoardScene, Square } from '../contracts';
import type { Particles } from './particles';
import type { Shapes } from './shapes';
import type { SfxSynth } from './audio';

type Gate = () => boolean;
const done = () => Promise.resolve();

/** Scene view used by FX code. Rendering/state methods pass through untouched. */
export function gateScene(scene: BoardScene, skipping: Gate): BoardScene {
  const gated: Partial<Record<keyof BoardScene, unknown>> = {
    camera_shake: (i: number, d: number) => { if (!skipping()) scene.camera_shake(i, d); },
    camera_focus: (...a: Parameters<BoardScene['camera_focus']>) => (skipping() ? done() : scene.camera_focus(...a)),
    camera_reset: (...a: Parameters<BoardScene['camera_reset']>) => (skipping() ? done() : scene.camera_reset(...a)),
    // Travel collapses to an instant re-key so square bookkeeping stays exact.
    animateRigTo: (from: Square, to: Square, opts?: { duration?: number; arc?: number }) => {
      if (!skipping()) return scene.animateRigTo(from, to, opts);
      if (scene.getRig(from)) scene.moveRigInstant(from, to);
      return done();
    },
  };
  return new Proxy(scene, {
    get(target, key, receiver) {
      if (typeof key === 'string' && key in gated) return gated[key as keyof BoardScene];
      const v = Reflect.get(target, key, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

export function gateParticles(p: Particles, skipping: Gate): Particles {
  return new Proxy(p, {
    get(target, key, receiver) {
      if (key === 'emit') return (o: Parameters<Particles['emit']>[0]) => { if (!skipping()) target.emit(o); };
      const v = Reflect.get(target, key, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

export function gateSfx(s: SfxSynth, skipping: Gate): SfxSynth {
  return new Proxy(s, {
    get(target, key, receiver) {
      if (key === 'play') return (x: Parameters<SfxSynth['play']>[0]) => { if (!skipping()) target.play(x); };
      const v = Reflect.get(target, key, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

/** One-shot effects resolve at once; handle-returning effects get inert handles. */
export function gateShapes(sh: Shapes, skipping: Gate): Shapes {
  const inert = {
    pillar: () => ({ grow: done(), fade: done }),
    stakeRing: () => ({ fade: done }),
  } as const;
  return new Proxy(sh, {
    get(target, key, receiver) {
      const v = Reflect.get(target, key, receiver);
      if (typeof v !== 'function') return v;
      return (...a: unknown[]) => {
        if (skipping()) return key in inert ? inert[key as keyof typeof inert]() : done();
        return (v as (...x: unknown[]) => unknown).apply(target, a);
      };
    },
  });
}

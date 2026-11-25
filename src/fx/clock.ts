/**
 * FxClock — tiny tween/wait scheduler for cinematics.
 * - Driven by BoardScene frame callbacks, but measures its own real dt so it is
 *   independent of how the scene scales its delta.
 * - `timeScale` gives slow-mo; `skip()` instantly completes everything in flight
 *   and makes every later tween/wait resolve immediately until `resetSkip()`.
 */
export type Ease = (t: number) => number;

export const ease = {
  linear: (t: number) => t,
  outCubic: (t: number) => 1 - Math.pow(1 - t, 3),
  inCubic: (t: number) => t * t * t,
  inOutCubic: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t: number) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outBounce: (t: number) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
  outElastic: (t: number) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
} satisfies Record<string, Ease>;

interface Tween {
  elapsed: number;
  duration: number;
  ease: Ease;
  onUpdate: (p: number) => void;
  resolve: () => void;
}

export class FxClock {
  timeScale = 1;
  private tweens = new Set<Tween>();
  private last = -1;
  private skipping = false;
  private skipListeners = new Set<() => void>();

  /** Call once per frame. */
  update(now = performance.now()): void {
    if (this.last < 0) this.last = now;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)) * this.timeScale;
    this.last = now;
    for (const tw of [...this.tweens]) {
      tw.elapsed += dt;
      const raw = tw.elapsed / tw.duration;
      const p = raw >= 1 - 1e-6 ? 1 : raw;
      tw.onUpdate(tw.ease(p));
      if (p >= 1) {
        this.tweens.delete(tw);
        tw.resolve();
      }
    }
  }

  get isSkipping(): boolean {
    return this.skipping;
  }

  /** Tween 0→1 over `seconds` (scaled time). */
  tween(seconds: number, onUpdate: (p: number) => void, e: Ease = ease.outCubic): Promise<void> {
    if (this.skipping || seconds <= 0) {
      onUpdate(1);
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.tweens.add({ elapsed: 0, duration: seconds, ease: e, onUpdate, resolve });
    });
  }

  wait(seconds: number): Promise<void> {
    return this.tween(seconds, () => {});
  }

  /** Races an external promise (scene animation) against skip. */
  guard<T>(p: Promise<T>): Promise<T | void> {
    if (this.skipping) return Promise.resolve();
    return new Promise((resolve) => {
      const off = () => {
        this.skipListeners.delete(off);
        resolve();
      };
      this.skipListeners.add(off);
      p.then(
        (v) => {
          this.skipListeners.delete(off);
          resolve(v);
        },
        () => {
          this.skipListeners.delete(off);
          resolve();
        },
      );
    });
  }

  skip(): void {
    this.skipping = true;
    for (const tw of [...this.tweens]) {
      tw.onUpdate(1);
      tw.resolve();
    }
    this.tweens.clear();
    for (const l of [...this.skipListeners]) l();
  }

  resetSkip(): void {
    this.skipping = false;
  }

  get active(): number {
    return this.tweens.size;
  }
}
